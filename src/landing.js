import { PRESETS, formatMoney } from './presets.js';
import { reconcile } from './reconciler.js';
import { classify } from './classifier.js';
import { track, mountDebugDrawer, captureUtm } from './analytics.js';
import { scoreLead, headlineVariant } from './leadscore.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const utm = captureUtm();
mountDebugDrawer();
track('page_view', { page_type: 'landing', ...utm });

/* ---------------- A/B headline ---------------- */
const VARIANTS = {
  a: {
    h: 'Your customers remember where they found you. Your pixels don\'t.',
    s: 'HeardFrom reconciles post-purchase “How did you hear about us?” answers with GA4, Meta and Google Ads click reports, so podcasts, creators, WhatsApp forwards, Reddit threads and word of mouth finally get credit.',
  },
  b: {
    h: 'Stop scaling retargeting. Start funding what customers actually heard.',
    s: 'Calibrate last-click attribution with self-reported discovery. See each channel\'s Dark-Social Halo Multiplier, true CAC and a clear Scale, Hold or Reallocate verdict, in rupees or dollars.',
  },
};

function setVariant(v, source = 'load') {
  const variant = v === 'b' ? 'b' : 'a';
  $('#hero-headline').textContent = VARIANTS[variant].h;
  $('#hero-sub').textContent = VARIANTS[variant].s;
  $$('[data-variant]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.variant === variant)));
  document.documentElement.dataset.variant = variant;
  track('headline_variant_view', { variant, source, ...utm });
}
setVariant(headlineVariant(location.search), 'url');
$$('[data-variant]').forEach((b) => b.addEventListener('click', () => {
  setVariant(b.dataset.variant, 'switcher');
  const url = new URL(location.href);
  url.searchParams.set('v', b.dataset.variant);
  history.replaceState(null, '', url);
}));

$$('[data-track]').forEach((a) => a.addEventListener('click', () => track('cta_click', { cta: a.dataset.track, variant: document.documentElement.dataset.variant })));

/* ---------------- Mini halo widget ---------------- */
const widget = { preset: 'kora', rr: PRESETS.kora.responseRate };

function darkChannelsFor(preset, rr) {
  // Response-rate changes do not alter shares when scaling to total orders, but they
  // change how many responses you have, which widens or narrows confidence.
  const responses = Math.round(preset.monthlyNewOrders * rr);
  const base = preset.surveyResponses;
  const channels = preset.channels.map((c) => ({ ...c, surveyCount: Math.round((c.surveyCount / base) * responses) }));
  return reconcile({ ...preset, channels, responseRate: rr, applySegmentWeighting: false });
}

function miniBars(res) {
  const rows = res.rows.filter((r) => r.channel !== 'Unclassified');
  const max = Math.max(...rows.map((r) => Math.max(r.clickOrders, r.surveyAdjustedOrders)), 1);
  const W = 420; const rowH = 26; const labelW = 150; const H = rows.length * rowH + 8;
  const bw = W - labelW - 50;
  let svg = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Last-click orders versus survey-adjusted orders by channel" style="border:0">`;
  rows.forEach((r, i) => {
    const y = i * rowH + 4;
    const cw = (r.clickOrders / max) * bw;
    const sw = (r.surveyAdjustedOrders / max) * bw;
    svg += `<text x="0" y="${y + 14}" font-size="10.5" fill="#14181F">${esc(r.channel.replace(' / ', '/'))}</text>`;
    svg += `<rect x="${labelW}" y="${y + 2}" width="${cw}" height="8" rx="2" fill="#14181F" opacity=".78"></rect>`;
    svg += `<rect x="${labelW}" y="${y + 12}" width="${sw}" height="8" rx="2" fill="#0F766E"></rect>`;
    if (r.haloMultiplier !== null && r.haloMultiplier >= 1.5) svg += `<text x="${labelW + Math.max(cw, sw) + 4}" y="${y + 15}" font-size="9.5" fill="#B45309">${r.haloMultiplier.toFixed(1)}×</text>`;
  });
  svg += '</svg><div class="legend"><span><i style="background:#14181F"></i>Last-click orders</span><span><i style="background:#0F766E"></i>Survey-adjusted orders</span></div>';
  return svg;
}

function renderWidget(source = 'render') {
  const preset = PRESETS[widget.preset];
  const res = darkChannelsFor(preset, widget.rr);
  $('#widget-preset-label').textContent = preset.label;
  $('#widget-chart').innerHTML = miniBars(res);
  $('#widget-rr-val').textContent = `${Math.round(widget.rr * 100)}%`;
  const s = res.summary;
  $('#widget-dark-survey').textContent = `${Math.round(s.darkSocialSurveyShare * 100)}%`;
  $('#widget-dark-click').textContent = `${Math.round(s.darkSocialClickShare * 100)}%`;
  $('#widget-undercredit').textContent = s.darkSocialUndercredit ? `${s.darkSocialUndercredit.toFixed(1)}×` : '—';
  const resp = Math.round(preset.monthlyNewOrders * widget.rr);
  const pods = res.rows.filter((r) => ['Podcast', 'Creator / YouTube', 'Dark Social / Messaging', 'Word of Mouth', 'Community / Reddit'].includes(r.channel));
  const width = pods.reduce((a, r) => a + (r.ciHighOrders - r.ciLowOrders), 0) / Math.max(1, pods.reduce((a, r) => a + r.surveyAdjustedOrders, 0));
  $('#widget-note').textContent = `≈${resp.toLocaleString(preset.locale)} responses from ${preset.monthlyNewOrders.toLocaleString(preset.locale)} new orders. Dark-social order estimates have a 95% CI about ±${Math.round((width / 2) * 100)}% wide on average; fewer responses means more uncertainty.`;
  if (source !== 'render') track('halo_preview_change', { preset: preset.id, response_rate: widget.rr, source });
}

$$('[data-preset]').forEach((b) => b.addEventListener('click', () => {
  widget.preset = b.dataset.preset;
  widget.rr = PRESETS[widget.preset].responseRate;
  $('#widget-rr').value = Math.round(widget.rr * 100);
  $$('[data-preset]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  renderWidget('preset');
}));
$('#widget-rr').addEventListener('input', (e) => { widget.rr = Number(e.target.value) / 100; renderWidget(); });
$('#widget-rr').addEventListener('change', () => renderWidget('response_rate'));
renderWidget();

/* sample pills */
const samples = ['bro shared reel on whatsapp', 'heard on Shamani podcast', 'saw ig ad then googled', 'my mate told me about it at the pub', 'reddit r/AusSkincare thread', 'friend gifted me one'];
$('#sample-pills').innerHTML = samples.map((t) => `<li>“${esc(t)}” → <strong>${esc(classify(t).channel)}</strong></li>`).join('');

/* ---------------- Pricing ---------------- */
const PLANS = [
  { id: 'starter', name: 'Starter', INR: 4999, AUD: 89, blurb: 'For brands adding their first post-purchase survey.', features: ['1 store, monthly calibration', 'Free-text classifier', 'Halo multiplier report', 'Checkout survey snippet'] },
  { id: 'growth', name: 'Growth', INR: 14999, AUD: 249, featured: true, blurb: 'For growth teams reallocating budget every month.', features: ['Everything in Starter', 'Segment non-response weighting', 'Budget reallocation simulator', 'Slack / exec readouts', 'Survey bias audit'] },
  { id: 'scale', name: 'Scale', INR: 39999, AUD: 649, blurb: 'For multi-store or agency portfolios.', features: ['Everything in Growth', 'Up to 5 stores', 'Holdout test planning support', 'Custom channel taxonomy', 'Priority onboarding'] },
];
let currency = 'INR';

function renderPricing() {
  $('#pricing-grid').innerHTML = PLANS.map((p) => `
    <div class="card plan${p.featured ? ' featured' : ''}">
      ${p.featured ? '<span class="badge scale" style="align-self:flex-start">Most popular</span>' : ''}
      <h3 style="margin-top:8px">${p.name}</h3>
      <p class="muted small">${p.blurb}</p>
      <div class="price">${formatMoney(p[currency], currency)}<small> / month</small></div>
      <ul>${p.features.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
      <a class="btn ${p.featured ? '' : 'secondary'}" href="#pilot" data-plan="${p.id}">Request pilot</a>
    </div>`).join('');
  $$('#pricing-grid [data-plan]').forEach((a) => a.addEventListener('click', () => track('pricing_plan_click', { plan: a.dataset.plan, currency })));
}

function setCurrency(c, source) {
  currency = c === 'AUD' ? 'AUD' : 'INR';
  $$('[data-currency]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.currency === currency)));
  renderPricing();
  renderSpendOptions();
  if (source) track('pricing_currency_toggle', { currency });
}
$$('[data-currency]').forEach((b) => b.addEventListener('click', () => setCurrency(b.dataset.currency, 'toggle')));

function renderSpendOptions() {
  const sel = $('#f-spend');
  const prev = sel.value;
  const opts = currency === 'INR'
    ? [['<2L', 'Under ₹2 lakh'], ['2L-10L', '₹2 – 10 lakh'], ['10L+', '₹10 lakh+']]
    : [['<5k', 'Under A$5k'], ['5k-25k', 'A$5k – 25k'], ['25k+', 'A$25k+']];
  sel.innerHTML = opts.map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
  if ([...sel.options].some((o) => o.value === prev)) sel.value = prev;
}
$('#f-market').addEventListener('change', (e) => {
  if (e.target.value === 'australia') setCurrency('AUD', 'market');
  if (e.target.value === 'india') setCurrency('INR', 'market');
});
setCurrency(new URLSearchParams(location.search).get('currency')?.toUpperCase() === 'AUD' ? 'AUD' : 'INR');

/* ---------------- Pilot form ---------------- */
$('#pilot-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  const lead = {
    name: f.name.value.trim(),
    email: f.email.value.trim(),
    market: f.market.value,
    role: f.role.value,
    orders: f.orders.value,
    spend: f.spend.value,
    hasSurvey: f.hasSurvey.value,
    darkChannels: $$('input[name=dark]:checked', f).map((c) => c.value),
  };
  const out = $('#pilot-result');
  out.hidden = false;
  if (!lead.name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(lead.email)) {
    out.innerHTML = '<strong class="status-bad">Please add your name and a valid email.</strong>';
    track('pilot_form_error', { reason: 'validation' });
    return;
  }
  const r = scoreLead(lead);
  out.innerHTML = `<strong>Thanks, ${esc(lead.name.split(' ')[0])}.</strong> Lead score: <strong>${r.score}/100</strong> · <span class="badge ${r.tier === 'Hot' ? 'scale' : r.tier === 'Warm' ? 'reallocate' : 'hold'}">${r.tier}</span>
    <p class="small" style="margin:8px 0 4px">${esc(r.nextStep)}</p>
    ${r.reasons.length ? `<ul class="small muted" style="margin:0;padding-left:18px">${r.reasons.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    <p class="hint" style="margin:8px 0 0">Demo only: nothing was sent or stored. UTM: ${esc(Object.keys(utm).length ? JSON.stringify(utm) : 'none')}</p>`;
  track('generate_lead', { lead_score: r.score, lead_tier: r.tier, market: lead.market, role: lead.role, currency, variant: document.documentElement.dataset.variant, ...utm });
});
