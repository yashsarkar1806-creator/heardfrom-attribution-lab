import { PRESETS, getPreset, formatMoney } from './presets.js';
import { reconcile, simulateBudget, suggestReallocation } from './reconciler.js';
import { classify, classifyBatch, mergeModelResult, ZERO_SHOT_LABELS, ALL_LABELS, UNCLASSIFIED } from './classifier.js';
import { auditSurvey, generateSnippet, PLACEMENTS } from './survey-audit.js';
import {
  parseChannelCsv, parseSurveyCsv, mergeSurveyCounts, exportCalibratedCsv, exportChannelCsv, toCsv, executiveReadout,
} from './csv.js';
import { track, mountDebugDrawer, copyText, downloadText, toast } from './analytics.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtInt = (v) => (Number.isFinite(v) ? Math.round(v).toLocaleString('en-US') : '—');
const fmtNum = (v, d = 1) => (Number.isFinite(v) ? v.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: 0 }) : '—');
const pct = (v, d = 0) => (Number.isFinite(v) ? `${(v * 100).toFixed(d)}%` : '—');

mountDebugDrawer();
track('page_view', { page_type: 'demo' });

/* ================= state ================= */
const state = {
  presetId: 'kora',
  preset: null,
  channels: [],
  orders: 0,
  rr: 0,
  aov: 0,
  margin: 0,
  target: 0,
  weighting: true,
  tagged: [],
  customResponses: null,
  budget: {},
  beta: 0.6,
  lock: true,
  shift: 0.2,
  result: null,
};

function money(v, d) {
  return formatMoney(v, state.preset.currency, d !== undefined ? { digits: d } : {});
}

function loadPreset(id) {
  const p = getPreset(id);
  state.presetId = id;
  state.preset = p;
  state.channels = p.channels.map((c) => ({ ...c }));
  state.orders = p.monthlyNewOrders;
  state.rr = p.responseRate;
  state.aov = p.aov;
  state.margin = p.contributionMargin;
  state.target = p.targetCac;
  state.tagged = p.samples.map((s) => ({ ...s, channel: classify(s.text).channel }));
  state.customResponses = null;
  state.budget = {};
  $('#preset-select').value = id;
  syncControls();
  fillAuditFromPreset();
  renderAll();
  track('preset_loaded', { preset: id, currency: p.currency });
}

function syncControls() {
  $('#inp-orders').value = state.orders;
  $('#inp-rr').value = Math.round(state.rr * 100);
  $('#inp-aov').value = state.aov;
  $('#inp-margin').value = Math.round(state.margin * 100);
  $('#inp-target').value = state.target;
  $('#inp-weight').checked = state.weighting;
}

/* ================= tabs ================= */
const tabs = $$('[role=tab]');
function activateTab(tab, focus = false) {
  tabs.forEach((t) => {
    const on = t === tab;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
    document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
  });
  if (focus) tab.focus();
  const key = tab.id.replace('tab-', '');
  if (location.hash.replace('#', '') !== key) history.replaceState(null, '', `#${key}`);
  track('tab_view', { tab: key });
}
tabs.forEach((t, i) => {
  t.addEventListener('click', () => activateTab(t));
  t.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const n = (i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length;
      activateTab(tabs[n], true);
    }
  });
});

/* ================= reconciliation ================= */
function compute() {
  const responses = state.customResponses || state.tagged;
  state.result = reconcile({
    channels: state.channels,
    monthlyNewOrders: state.orders,
    responseRate: state.rr,
    aov: state.aov,
    contributionMargin: state.margin,
    targetCac: state.target,
    segments: state.preset.segments,
    aovTiers: state.preset.aovTiers,
    surveyResponses: responses,
    applySegmentWeighting: state.weighting,
    money: (v) => money(v),
  });
  return state.result;
}

function renderChannelTable() {
  const cur = state.preset.currencySymbol;
  const head = `<thead><tr><th>Channel</th><th>Spend (${cur})</th><th>Click orders</th><th>Click revenue (${cur})</th><th>Survey count</th></tr></thead>`;
  const body = state.channels.map((c, i) => `<tr>
      <td>${esc(c.channel)}</td>
      <td><input type="number" min="0" step="1" data-i="${i}" data-k="spend" value="${c.spend}" aria-label="${esc(c.channel)} spend"></td>
      <td><input type="number" min="0" step="1" data-i="${i}" data-k="clickOrders" value="${c.clickOrders}" aria-label="${esc(c.channel)} click orders"></td>
      <td><input type="number" min="0" step="1" data-i="${i}" data-k="clickRevenue" value="${c.clickRevenue ?? ''}" placeholder="n/a" aria-label="${esc(c.channel)} click revenue"></td>
      <td><input type="number" min="0" step="1" data-i="${i}" data-k="surveyCount" value="${c.surveyCount}" aria-label="${esc(c.channel)} survey count"></td>
    </tr>`).join('');
  $('#channel-table').innerHTML = head + `<tbody>${body}</tbody>`;
}

$('#channel-table').addEventListener('input', (e) => {
  const el = e.target;
  if (!el.dataset.k) return;
  const row = state.channels[Number(el.dataset.i)];
  if (el.dataset.k === 'clickRevenue' && el.value === '') row.clickRevenue = null;
  else row[el.dataset.k] = Math.max(0, Number(el.value) || 0);
  renderAll(false);
});
$('#channel-table').addEventListener('change', (e) => {
  if (e.target.dataset.k) track('channel_table_edit', { field: e.target.dataset.k, channel: state.channels[Number(e.target.dataset.i)].channel });
});

function badge(v) {
  return `<span class="badge ${v.toLowerCase()}">${esc(v)}</span>`;
}

function comparisonChart(rows) {
  const data = rows;
  const rowH = 40; const labelW = 160; const rightW = 150; const W = 900;
  const H = data.length * rowH + 16;
  const plotW = W - labelW - rightW;
  const max = Math.max(1, ...data.map((r) => Math.max(r.clickOrders, r.ciHighOrders, r.surveyAdjustedOrders)));
  const x = (v) => labelW + (v / max) * plotW;
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Horizontal bar comparison of last-click orders and survey-adjusted orders per channel">`;
  for (let g = 0; g <= 4; g++) {
    const gx = labelW + (plotW * g) / 4;
    s += `<line x1="${gx}" x2="${gx}" y1="6" y2="${H - 6}" stroke="#e6e1d6"></line><text x="${gx}" y="${H - 1}" font-size="9" fill="#8a8f97" text-anchor="middle"></text>`;
  }
  data.forEach((r, i) => {
    const y = 10 + i * rowH;
    s += `<text x="${labelW - 10}" y="${y + 19}" font-size="12.5" text-anchor="end" fill="#14181F">${esc(r.channel)}</text>`;
    s += `<rect x="${labelW}" y="${y + 2}" width="${Math.max(0, x(r.clickOrders) - labelW)}" height="13" rx="2" fill="#14181F" opacity=".82"><title>${esc(r.channel)} last-click: ${fmtInt(r.clickOrders)}</title></rect>`;
    s += `<rect x="${labelW}" y="${y + 18}" width="${Math.max(0, x(r.surveyAdjustedOrders) - labelW)}" height="13" rx="2" fill="#0F766E"><title>${esc(r.channel)} survey-adjusted: ${fmtInt(r.surveyAdjustedOrders)}</title></rect>`;
    const lo = x(r.ciLowOrders); const hi = x(r.ciHighOrders); const cy = y + 24.5;
    s += `<line x1="${lo}" x2="${hi}" y1="${cy}" y2="${cy}" stroke="#9fd3cd" stroke-width="3"></line><line x1="${lo}" x2="${lo}" y1="${cy - 4}" y2="${cy + 4}" stroke="#5fb3aa" stroke-width="2"></line><line x1="${hi}" x2="${hi}" y1="${cy - 4}" y2="${cy + 4}" stroke="#5fb3aa" stroke-width="2"></line>`;
    const haloColor = r.haloMultiplier === null ? '#0F766E' : r.haloMultiplier >= 1.5 ? '#0F766E' : r.haloMultiplier <= 0.7 ? '#B45309' : '#5b6068';
    s += `<text x="${W - rightW + 12}" y="${y + 14}" font-size="12" font-weight="700" fill="${haloColor}">Halo ${esc(r.haloLabel)}</text>`;
    const vc = { Scale: '#0F766E', Hold: '#5b6068', Reallocate: '#B45309', Audit: '#7c3aed' }[r.verdict];
    s += `<text x="${W - rightW + 12}" y="${y + 30}" font-size="11" fill="${vc}">${esc(r.verdict)} · ${esc(r.role)}</text>`;
  });
  s += '</svg>';
  return s;
}

function renderRecon() {
  const res = compute();
  const s = res.summary;
  $('#preset-meta').textContent = `${state.preset.label} · ${fmtInt(state.preset.monthlyNewOrders)} new orders/month · ${pct(state.preset.responseRate)} survey response`;
  $('#rr-val').textContent = pct(state.rr);
  $('#margin-val').textContent = pct(state.margin);
  $('#recon-stats').innerHTML = [
    ['Survey responses', fmtInt(s.surveyResponses), `${pct(s.responseRate)} response rate`],
    ['Blended CAC', money(s.blendedCac), 'total spend ÷ new orders'],
    ['Dark social · surveys', pct(s.darkSocialSurveyShare), 'share of discovery'],
    ['Dark social · clicks', pct(s.darkSocialClickShare), 'share of click orders'],
    ['Dark social under-credited', s.darkSocialUndercredit ? `${s.darkSocialUndercredit.toFixed(1)}×` : '—', 'survey share ÷ click share'],
    ['Creation share (survey / click)', `${pct(s.creationShareSurvey)} / ${pct(s.creationShareClick)}`, 'demand creation channels'],
  ].map(([k, v, sub]) => `<div class="stat"><div class="v">${esc(v)}</div><div class="k">${esc(k)}</div><div class="small muted">${esc(sub)}</div></div>`).join('');

  $('#recon-chart').innerHTML = comparisonChart(res.rows);

  const head = `<thead><tr><th>Channel</th><th>Survey share</th><th>95% CI (share)</th><th>Survey-adj. orders</th><th>95% CI (orders)</th><th>Click orders</th><th>Halo</th><th>Click CAC</th><th>True CAC</th><th>Click ROAS</th><th>True ROAS</th><th>True incr. ROAS</th><th>Verdict</th></tr></thead>`;
  $('#results-table').innerHTML = head + `<tbody>${res.rows.map((r) => `<tr>
    <td>${esc(r.channel)}</td>
    <td>${pct(r.surveyShare, 1)}</td>
    <td>${pct(r.surveyShareLow, 1)} – ${pct(r.surveyShareHigh, 1)}</td>
    <td>${fmtNum(r.surveyAdjustedOrders)}</td>
    <td>${fmtNum(r.ciLowOrders)} – ${fmtNum(r.ciHighOrders)}</td>
    <td>${fmtInt(r.clickOrders)}</td>
    <td>${esc(r.haloLabel)}</td>
    <td>${r.clickCac === null ? '—' : money(r.clickCac)}</td>
    <td>${r.trueCac === null ? '—' : money(r.trueCac)}</td>
    <td>${r.clickRoas === null ? '—' : `${r.clickRoas.toFixed(2)}×`}</td>
    <td>${r.trueRoas === null ? '—' : `${r.trueRoas.toFixed(2)}×`}</td>
    <td>${r.trueIncrementalRoas === null ? '—' : `${r.trueIncrementalRoas.toFixed(2)}×`}</td>
    <td>${badge(r.verdict)}</td></tr>`).join('')}</tbody>`;

  $('#recon-notes').innerHTML = [
    s.segmentWeighted ? `Segment weighting applied to ${state.customResponses ? state.customResponses.length : state.tagged.length} tagged responses.` : 'Segment weighting not applied.',
    ...s.notes,
    'True incremental ROAS here = survey-adjusted revenue × contribution margin ÷ spend. It is survey-calibrated, not a causal incrementality measurement.',
  ].map((n) => `<p style="margin:2px 0">• ${esc(n)}</p>`).join('');

  const segTable = (rows, key, title) => `<thead><tr><th>${title}</th><th>Orders</th><th>Responses</th><th>Response rate</th><th>Weight</th></tr></thead><tbody>${rows.map((g) => `<tr><td>${esc(g[key])}</td><td>${fmtInt(g.orders)}</td><td>${fmtInt(g.responses)}</td><td>${pct(g.responseRate, 1)}</td><td>${g.weight.toFixed(2)}</td></tr>`).join('')}</tbody>`;
  $('#segment-table').innerHTML = segTable(s.segmentWeights, 'segment', 'Buyer segment');
  $('#tier-table').innerHTML = segTable(s.aovTierWeights, 'tier', 'AOV tier');

  $('#verdict-cards').innerHTML = res.rows.filter((r) => r.verdict !== 'Hold').map((r) => `<div class="card"><div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><h3 style="margin:0">${esc(r.channel)}</h3>${badge(r.verdict)}</div><p class="small" style="margin:8px 0 0">${esc(r.explanation)}</p></div>`).join('');
}

/* controls */
$('#preset-select').addEventListener('change', (e) => loadPreset(e.target.value));
$('#reset-preset').addEventListener('click', () => { loadPreset(state.presetId); toast('Preset reset'); });
$('#inp-orders').addEventListener('input', (e) => { state.orders = Math.max(0, Number(e.target.value) || 0); renderAll(false); });
$('#inp-rr').addEventListener('input', (e) => { state.rr = Number(e.target.value) / 100; renderAll(false); });
$('#inp-aov').addEventListener('input', (e) => { state.aov = Math.max(0, Number(e.target.value) || 0); renderAll(false); });
$('#inp-margin').addEventListener('input', (e) => { state.margin = Number(e.target.value) / 100; renderAll(false); });
$('#inp-target').addEventListener('input', (e) => { state.target = Math.max(0, Number(e.target.value) || 0); renderAll(false); });
$('#inp-weight').addEventListener('change', (e) => { state.weighting = e.target.checked; renderAll(false); track('segment_weighting_toggle', { enabled: state.weighting }); });

/* ================= classifier ================= */
const hf = { enabled: false, pipe: null, loading: null };
const TRANSFORMERS_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2';
const HF_MODEL = 'Xenova/mobilebert-uncased-mnli';

async function loadModel() {
  if (hf.pipe) return hf.pipe;
  if (!hf.loading) {
    $('#hf-status').textContent = 'Downloading model (about 27 MB, first time only)…';
    hf.loading = import(/* @vite-ignore */ TRANSFORMERS_URL).then(async ({ pipeline, env }) => {
      if (env) env.allowLocalModels = false;
      const p = await pipeline('zero-shot-classification', HF_MODEL, {
        progress_callback: (pr) => {
          if (pr.status === 'progress' && pr.total) $('#hf-status').textContent = `Downloading ${pr.file}: ${Math.round(pr.progress)}%`;
        },
      });
      hf.pipe = p;
      $('#hf-status').innerHTML = '<span class="status-ok">Model ready. Running on your device.</span>';
      track('hf_model_loaded', { model: HF_MODEL });
      return p;
    }).catch((err) => {
      hf.loading = null;
      $('#hf-status').innerHTML = `<span class="status-bad">Could not load the model (${esc(err.message || err)}). The offline rule-based engine is still used.</span>`;
      track('hf_model_error', { message: String(err.message || err) });
      throw err;
    });
  }
  return hf.loading;
}

async function runModel(texts) {
  const pipe = await loadModel();
  const labels = Object.keys(ZERO_SHOT_LABELS);
  const out = await pipe(texts, labels, { hypothesis_template: 'The customer heard about this brand from {}.' });
  const list = Array.isArray(out) ? out : [out];
  return list.map((o) => ({ channel: ZERO_SHOT_LABELS[o.labels[0]] || UNCLASSIFIED, score: o.scores[0] }));
}

function renderClassifierTable(rows) {
  const head = '<thead><tr><th>Answer</th><th>Channel</th><th>Confidence</th><th>Multi-touch</th><th>Discovery → last click</th><th>Source</th><th>Why</th></tr></thead>';
  $('#clf-table').innerHTML = head + `<tbody>${rows.map((r) => `<tr>
    <td style="white-space:normal;min-width:220px">${esc(r.text)}</td>
    <td><strong>${esc(r.channel)}</strong></td>
    <td>${r.confidence ? pct(r.confidence) : '—'}</td>
    <td>${r.multiTouch ? 'Yes' : 'No'}</td>
    <td>${esc(r.discoveryChannel)} → ${esc(r.lastTouchChannel)}</td>
    <td>${esc(r.source || 'rules')}</td>
    <td style="white-space:normal;min-width:200px" class="small">${esc(r.reason)}</td></tr>`).join('')}</tbody>`;
  const counts = {};
  rows.forEach((r) => { counts[r.channel] = (counts[r.channel] || 0) + 1; });
  const entries = ALL_LABELS.map((c) => [c, counts[c] || 0]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...entries.map(([, n]) => n));
  const multi = rows.filter((r) => r.multiTouch).length;
  $('#clf-summary').innerHTML = `<p class="small muted">${rows.length} answers · ${multi} multi-touch · ${rows.filter((r) => r.channel === UNCLASSIFIED).length} unclassified</p>` +
    entries.map(([c, n]) => `<div style="display:grid;grid-template-columns:170px 1fr 32px;gap:8px;align-items:center;font-size:.86rem;margin:4px 0"><span>${esc(c)}</span><span style="background:#e6f3f1;border-radius:4px;height:12px;display:block"><span style="display:block;height:12px;border-radius:4px;background:#0F766E;width:${(n / max) * 100}%"></span></span><span>${n}</span></div>`).join('');
}

async function runClassifier() {
  const lines = $('#clf-input').value.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) { renderClassifierTable([]); return; }
  let rows = lines.map((t) => ({ ...classify(t), source: 'rules' }));
  if (hf.enabled) {
    try {
      const model = await runModel(lines);
      rows = rows.map((r, i) => mergeModelResult(r, model[i]));
    } catch { /* status already shown */ }
  }
  renderClassifierTable(rows);
  track('classify_run', { count: rows.length, model: hf.enabled, unclassified: rows.filter((r) => r.channel === UNCLASSIFIED).length });
}

$('#clf-run').addEventListener('click', runClassifier);
$('#clf-input').addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) runClassifier(); });
$('#clf-samples').addEventListener('click', () => { $('#clf-input').value = state.preset.samples.map((s) => s.text).join('\n'); runClassifier(); });
$('#clf-clear').addEventListener('click', () => { $('#clf-input').value = ''; renderClassifierTable([]); });
$('#hf-toggle').addEventListener('change', async (e) => {
  hf.enabled = e.target.checked;
  track('hf_model_toggle', { enabled: hf.enabled });
  if (hf.enabled) { try { await loadModel(); } catch { /* ignore */ } }
  else $('#hf-status').textContent = hf.pipe ? 'Model loaded but disabled. Using offline rules.' : 'Model not loaded.';
  runClassifier();
});

/* ================= budget ================= */
function budgetChannels() {
  return state.result.rows.map((r) => ({ channel: r.channel, spend: r.spend, baseOrders: r.surveyAdjustedOrders }));
}

function renderBudgetSliders() {
  const chans = budgetChannels();
  $('#budget-sliders').innerHTML = chans.map((c) => {
    const verdict = state.result.rows.find((r) => r.channel === c.channel).verdict;
    const max = Math.max(c.spend * 3, state.result.summary.totalSpend * 0.15, 1);
    const val = state.budget[c.channel] ?? c.spend;
    return `<div class="slider-row">
      <div><strong>${esc(c.channel)}</strong> ${badge(verdict)}<div class="small muted">Now ${money(c.spend)}</div></div>
      <input type="range" min="0" max="${Math.round(max)}" step="${max > 100000 ? 1000 : max > 5000 ? 50 : 10}" value="${Math.round(val)}" data-ch="${esc(c.channel)}" aria-label="${esc(c.channel)} proposed spend">
      <div style="text-align:right"><span data-val="${esc(c.channel)}">${money(val)}</span></div>
    </div>`;
  }).join('');
}

$('#budget-sliders').addEventListener('input', (e) => {
  const ch = e.target.dataset.ch;
  if (!ch) return;
  state.budget[ch] = Number(e.target.value);
  renderBudget(false);
});
$('#budget-sliders').addEventListener('change', (e) => { if (e.target.dataset.ch) track('budget_slider_change', { channel: e.target.dataset.ch }); });

function renderBudget(rebuildSliders = true) {
  if (rebuildSliders) renderBudgetSliders();
  const sim = simulateBudget(budgetChannels(), state.budget, { aov: state.aov, contributionMargin: state.margin, beta: state.beta, lockTotalBudget: state.lock });
  if (state.lock) {
    sim.rows.forEach((r) => {
      const el = document.querySelector(`[data-val="${CSS.escape(r.channel)}"]`);
      if (el) el.textContent = money(r.newSpend);
    });
  }
  const delta = sim.contributionProfitDelta;
  $('#budget-stats').innerHTML = [
    ['Projected spend', money(sim.projectedSpend), sim.budgetConserved ? 'total budget conserved' : `vs ${money(sim.baseSpend)} now`],
    ['Incremental orders', `${sim.incrementalOrders >= 0 ? '+' : ''}${fmtNum(sim.incrementalOrders)}`, `${fmtNum(sim.baseOrders)} → ${fmtNum(sim.projectedOrders)}`],
    ['Blended CAC', money(sim.projectedBlendedCac), `now ${money(sim.baseBlendedCac)}`],
    ['Contribution profit Δ', `${delta >= 0 ? '+' : ''}${money(delta)}`, `${money(sim.baseContributionProfit)} → ${money(sim.projectedContributionProfit)}`],
  ].map(([k, v, sub], i) => `<div class="stat"><div class="v" style="${i === 3 ? `color:${delta >= 0 ? 'var(--emerald)' : 'var(--amber)'}` : ''}">${esc(v)}</div><div class="k">${esc(k)}</div><div class="small muted">${esc(sub)}</div></div>`).join('');

  // chart
  const rows = sim.rows;
  const rowH = 34; const labelW = 170; const W = 900; const H = rows.length * rowH + 10;
  const max = Math.max(1, ...rows.map((r) => Math.max(r.baseOrders, r.projectedOrders)));
  const plotW = W - labelW - 120;
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Baseline versus projected orders by channel">`;
  rows.forEach((r, i) => {
    const y = 6 + i * rowH;
    s += `<text x="${labelW - 10}" y="${y + 18}" font-size="12" text-anchor="end">${esc(r.channel)}</text>`;
    s += `<rect x="${labelW}" y="${y + 2}" width="${(r.baseOrders / max) * plotW}" height="11" rx="2" fill="#14181F" opacity=".75"></rect>`;
    s += `<rect x="${labelW}" y="${y + 15}" width="${(r.projectedOrders / max) * plotW}" height="11" rx="2" fill="${r.incrementalOrders >= 0 ? '#0F766E' : '#B45309'}"></rect>`;
    s += `<text x="${W - 110}" y="${y + 18}" font-size="11.5" fill="${r.incrementalOrders >= 0 ? '#0F766E' : '#B45309'}">${r.incrementalOrders >= 0 ? '+' : ''}${fmtNum(r.incrementalOrders)}</text>`;
  });
  s += '</svg><div class="legend"><span><i style="background:#14181F"></i>Baseline survey-adjusted orders</span><span><i style="background:#0F766E"></i>Projected orders</span></div>';
  $('#budget-chart').innerHTML = s;

  $('#budget-table').innerHTML = `<thead><tr><th>Channel</th><th>Current spend</th><th>Proposed spend</th><th>Δ spend</th><th>Baseline orders</th><th>Projected orders</th><th>Incremental</th></tr></thead><tbody>${rows.map((r) => `<tr>
    <td>${esc(r.channel)}</td><td>${money(r.baseSpend)}</td><td>${money(r.newSpend)}</td><td>${r.spendDelta >= 0 ? '+' : ''}${money(r.spendDelta)}</td>
    <td>${fmtNum(r.baseOrders)}</td><td>${fmtNum(r.projectedOrders)}</td><td>${r.incrementalOrders >= 0 ? '+' : ''}${fmtNum(r.incrementalOrders)}</td></tr>`).join('')}</tbody>`;
}

$('#bud-beta').addEventListener('input', (e) => { state.beta = Number(e.target.value); $('#beta-val').textContent = state.beta.toFixed(2); renderBudget(false); });
$('#bud-shift').addEventListener('input', (e) => { state.shift = Number(e.target.value) / 100; $('#shift-val').textContent = `${e.target.value}%`; });
$('#bud-lock').addEventListener('change', (e) => { state.lock = e.target.checked; renderBudget(); track('budget_lock_toggle', { locked: state.lock }); });
$('#bud-suggest').addEventListener('click', () => {
  state.budget = suggestReallocation(state.result.rows, state.shift);
  renderBudget();
  track('budget_suggestion_applied', { shift: state.shift });
});
$('#bud-reset').addEventListener('click', () => { state.budget = {}; renderBudget(); });

/* ================= audit ================= */
const audit = {};
function fillAuditFromPreset() {
  const d = state.preset.surveyDesign;
  $('#au-rr').value = Math.round(d.responseRate * 100);
  $('#au-other').value = Math.round(d.otherShare * 100);
  $('#au-rand').checked = d.randomisedOrder;
  $('#au-new').checked = d.newCustomerOnly;
  $('#au-dark').checked = d.includesDarkSocialOptions;
  $('#au-open').checked = d.openTextOption;
  $('#au-required').checked = d.required;
  $('#au-placement').value = d.placement;
  renderAudit();
  renderSnippet();
}

function renderAudit() {
  const a = auditSurvey({
    responseRate: Number($('#au-rr').value) / 100,
    otherShare: Number($('#au-other').value) / 100,
    randomisedOrder: $('#au-rand').checked,
    newCustomerOnly: $('#au-new').checked,
    includesDarkSocialOptions: $('#au-dark').checked,
    openTextOption: $('#au-open').checked,
    required: $('#au-required').checked,
    placement: $('#au-placement').value,
  });
  audit.last = a;
  $('#au-score').textContent = a.score;
  $('#au-score').style.color = a.score >= 70 ? 'var(--emerald)' : a.score >= 40 ? 'var(--amber)' : '#b91c1c';
  $('#au-grade').textContent = `Grade ${a.grade}`;
  const icon = { good: '✔', warn: '▲', bad: '✖' };
  $('#au-checks').innerHTML = `<thead><tr><th>Check</th><th>Points</th><th>Detail</th></tr></thead><tbody>${a.checks.map((c) => `<tr><td>${icon[c.status] || ''} ${esc(c.label)}</td><td>${c.earned} / ${c.weight}</td><td style="white-space:normal;text-align:left;min-width:220px" class="small">${esc(c.detail)}</td></tr>`).join('')}</tbody>`;
  $('#au-fixes').innerHTML = a.fixes.length ? a.fixes.map((f) => `<li><strong>${esc(f.label)}</strong> (+${f.gain} pts): ${esc(f.fix)}</li>`).join('') : '<li>No fixes needed. Keep monitoring monthly.</li>';
}

function renderSnippet() {
  $('#sn-code').textContent = generateSnippet({ brand: state.preset.name, platform: $('#sn-platform').value, randomise: $('#sn-rand').checked });
}

function initAudit() {
  $('#au-placement').innerHTML = Object.entries(PLACEMENTS).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join('');
  ['au-rr', 'au-other', 'au-rand', 'au-new', 'au-dark', 'au-open', 'au-required', 'au-placement'].forEach((id) => {
    $(`#${id}`).addEventListener('input', renderAudit);
    $(`#${id}`).addEventListener('change', () => track('survey_audit_change', { field: id, score: audit.last?.score }));
  });
  $('#sn-platform').addEventListener('change', renderSnippet);
  $('#sn-rand').addEventListener('change', renderSnippet);
  $('#sn-copy').addEventListener('click', () => { copyText($('#sn-code').textContent, 'Snippet copied'); track('snippet_copy', { platform: $('#sn-platform').value }); });
}

/* ================= CSV ================= */
function readFile(input, target) {
  input.addEventListener('change', () => {
    const f = input.files && input.files[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => { target.value = String(reader.result || ''); toast(`Loaded ${f.name}`); };
    reader.readAsText(f);
  });
}

function setStatus(el, msgs, ok) {
  el.innerHTML = msgs.map((m) => `<span class="${ok ? 'status-ok' : 'status-bad'}">${esc(m)}</span>`).join('<br>');
}

function initCsv() {
  readFile($('#csv-channel-file'), $('#csv-channel-text'));
  readFile($('#csv-survey-file'), $('#csv-survey-text'));
  $('#csv-channel-sample').addEventListener('click', () => { $('#csv-channel-text').value = exportChannelCsv(state.preset.channels); });
  $('#csv-survey-sample').addEventListener('click', () => {
    $('#csv-survey-text').value = toCsv(state.preset.samples, [
      { key: 'id', label: 'response_id' }, { key: 'text', label: 'answer' }, { key: 'segment', label: 'segment' },
      { key: 'aovTier', label: 'aov_tier' }, { key: 'orderValue', label: 'order_value' },
    ]);
  });
  $('#csv-channel-apply').addEventListener('click', () => {
    const { channels, errors, warnings } = parseChannelCsv($('#csv-channel-text').value);
    if (errors.length) { setStatus($('#csv-channel-status'), errors, false); return; }
    state.channels = channels;
    state.budget = {};
    renderChannelTable();
    renderAll(false);
    setStatus($('#csv-channel-status'), [`Imported ${channels.length} channels.`, ...warnings], true);
    track('csv_import', { type: 'channels', rows: channels.length });
  });
  $('#csv-survey-apply').addEventListener('click', () => {
    const { responses, counts, errors, warnings } = parseSurveyCsv($('#csv-survey-text').value);
    if (errors.length) { setStatus($('#csv-survey-status'), errors, false); return; }
    state.tagged = responses;
    state.customResponses = responses;
    // Use the imported log for survey counts when it looks like a full log (>= current survey total / 2 is not assumed; always replace).
    state.channels = mergeSurveyCounts(state.channels.map((c) => ({ ...c, surveyCount: 0 })), counts).map((c) => ({ ...c }));
    state.budget = {};
    renderChannelTable();
    renderAll(false);
    $('#clf-input').value = responses.map((r) => r.text).join('\n');
    renderClassifierTable(responses.map((r) => ({ ...classify(r.text), source: 'rules' })));
    setStatus($('#csv-survey-status'), [`Imported and classified ${responses.length} responses; channel survey counts replaced with these counts.`, ...warnings], true);
    track('csv_import', { type: 'survey', rows: responses.length });
  });
  $('#csv-download').addEventListener('click', () => {
    downloadText(`heardfrom-${state.presetId}-calibrated.csv`, exportCalibratedCsv(state.result));
    track('csv_export', { preset: state.presetId });
  });
  $('#readout-copy').addEventListener('click', () => { copyText($('#readout').textContent, 'Readout copied'); track('readout_copy', { preset: state.presetId }); });
}

function renderReadout() {
  $('#readout').textContent = executiveReadout(state.result, { brand: state.preset.name, synthetic: true, money: (v) => money(v) });
}

/* ================= render ================= */
function renderAll(rebuildChannelTable = true) {
  if (rebuildChannelTable) renderChannelTable();
  renderRecon();
  renderBudget();
  renderReadout();
}

initAudit();
initCsv();
const params = new URLSearchParams(location.search);
loadPreset(params.get('preset') === 'tidebreak' ? 'tidebreak' : 'kora');
$('#clf-input').value = ['bro shared reel on whatsapp', 'heard on Shamani podcast', 'saw ig ad then googled', 'my mate told me about it at the pub', 'reddit r/AusSkincare thread', 'friend gifted me one'].join('\n');
runClassifier();
const hash = location.hash.replace('#', '');
const initialTab = tabs.find((t) => t.id === `tab-${hash}`);
activateTab(initialTab || tabs[0]);
