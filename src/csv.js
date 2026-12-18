/**
 * HeardFrom — RFC-4180-safe CSV parser/exporter for channel tables and survey
 * response logs, plus a plain-English executive / Slack readout generator.
 */

import { classify, ALL_LABELS, UNCLASSIFIED } from './classifier.js';

/**
 * Parse CSV text into an array of rows (arrays of strings).
 * Handles quoted fields, escaped quotes (""), commas and newlines inside quotes,
 * CRLF/LF line endings and a leading UTF-8 BOM.
 */
export function parseCsv(text, delimiter = ',') {
  const src = String(text ?? '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i += 2; continue; }
        inQuotes = false; i++; continue;
      }
      field += ch; i++; continue;
    }
    if (ch === '"' && field === '') { inQuotes = true; i++; continue; }
    if (ch === delimiter) { row.push(field); field = ''; i++; continue; }
    if (ch === '\r') { if (src[i + 1] === '\n') i++; row.push(field); rows.push(row); row = []; field = ''; i++; continue; }
    if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; i++; continue; }
    field += ch; i++;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => !(r.length === 1 && r[0].trim() === ''));
}

/** Parse CSV into objects keyed by normalised header names. */
export function parseCsvObjects(text, delimiter) {
  const rows = parseCsv(text, delimiter ?? detectDelimiter(text));
  if (!rows.length) return { headers: [], records: [] };
  const headers = rows[0].map(normalizeHeader);
  const records = rows.slice(1).map((r) => {
    const o = {};
    headers.forEach((h, idx) => { o[h] = (r[idx] ?? '').trim(); });
    return o;
  });
  return { headers, records };
}

export function normalizeHeader(h) {
  return String(h ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_').replace(/[^a-z0-9_]/g, '');
}

function detectDelimiter(text) {
  const first = String(text ?? '').split(/\r?\n/)[0] || '';
  const counts = [[',', 0], ['\t', 0], [';', 0]].map(([d]) => [d, first.split(d).length - 1]);
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 0 ? counts[0][0] : ',';
}

/** Escape one CSV field per RFC 4180. */
export function csvEscape(value, delimiter = ',') {
  if (value === null || value === undefined) return '';
  let s = typeof value === 'number' ? (Number.isFinite(value) ? String(value) : '') : String(value);
  // Guard against spreadsheet formula injection.
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  if (s.includes('"') || s.includes(delimiter) || s.includes('\n') || s.includes('\r') || /^\s|\s$/.test(s)) {
    s = `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/** Serialise an array of objects (or arrays) to CSV. */
export function toCsv(records, columns, delimiter = ',') {
  const list = Array.isArray(records) ? records : [];
  const cols = columns || (list.length && !Array.isArray(list[0]) ? Object.keys(list[0]) : null);
  const lines = [];
  if (cols) {
    lines.push(cols.map((c) => csvEscape(typeof c === 'object' ? c.label ?? c.key : c, delimiter)).join(delimiter));
    for (const r of list) {
      lines.push(cols.map((c) => {
        const key = typeof c === 'object' ? c.key : c;
        const v = Array.isArray(r) ? r[cols.indexOf(c)] : r?.[key];
        return csvEscape(typeof c === 'object' && c.format ? c.format(v, r) : v, delimiter);
      }).join(delimiter));
    }
  } else {
    for (const r of list) lines.push((Array.isArray(r) ? r : [r]).map((v) => csvEscape(v, delimiter)).join(delimiter));
  }
  return lines.join('\r\n') + (lines.length ? '\r\n' : '');
}

const ALIASES = {
  channel: ['channel', 'canonical_channel', 'source', 'default_channel_group', 'medium'],
  spend: ['spend', 'cost', 'ad_spend', 'amount_spent', 'spend_inr', 'spend_aud'],
  clickOrders: ['click_orders', 'clicks_orders', 'last_click_orders', 'conversions', 'orders', 'purchases', 'attributed_orders'],
  clickRevenue: ['click_revenue', 'revenue', 'conversion_value', 'purchase_revenue'],
  surveyCount: ['survey_count', 'survey_counts', 'survey_responses', 'hdyhau_count', 'responses', 'survey'],
  text: ['answer', 'response', 'text', 'free_text', 'hdyhau', 'how_did_you_hear_about_us', 'how_did_you_hear', 'survey_answer', 'comment'],
  segment: ['segment', 'customer_type', 'buyer_type', 'new_or_returning'],
  aovTier: ['aov_tier', 'tier', 'order_value_tier'],
  orderValue: ['order_value', 'aov', 'value', 'total'],
  id: ['id', 'response_id', 'order_id'],
};

function pick(record, field) {
  for (const a of ALIASES[field]) if (record[a] !== undefined && record[a] !== '') return record[a];
  return undefined;
}

export function parseNumber(v) {
  if (v === undefined || v === null || v === '') return 0;
  const s = String(v).replace(/[₹$,\s]|A\$|Rs\.?|INR|AUD/gi, '');
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

/** Canonicalise a channel name to one of the known labels (case/spacing tolerant). */
export function canonicalChannel(name) {
  const s = String(name ?? '').trim().toLowerCase();
  if (!s) return UNCLASSIFIED;
  const exact = ALL_LABELS.find((c) => c.toLowerCase() === s);
  if (exact) return exact;
  const loose = ALL_LABELS.find((c) => c.toLowerCase().replace(/[^a-z]/g, '') === s.replace(/[^a-z]/g, ''));
  if (loose) return loose;
  const map = {
    podcast: 'Podcast', podcasts: 'Podcast', youtube: 'Creator / YouTube', creator: 'Creator / YouTube', influencer: 'Creator / YouTube',
    'paid social': 'Paid Social', meta: 'Paid Social', facebook: 'Paid Social', instagram: 'Paid Social', social: 'Paid Social',
    whatsapp: 'Dark Social / Messaging', messaging: 'Dark Social / Messaging', 'dark social': 'Dark Social / Messaging',
    referral: 'Word of Mouth', 'word of mouth': 'Word of Mouth', wom: 'Word of Mouth', friend: 'Word of Mouth',
    reddit: 'Community / Reddit', community: 'Community / Reddit', forum: 'Community / Reddit',
    search: 'Search', google: 'Search', 'organic search': 'Search', 'paid search': 'Search', seo: 'Search',
    retail: 'Retail / Offline', offline: 'Retail / Offline', store: 'Retail / Offline',
    pr: 'PR / Press', press: 'PR / Press', news: 'PR / Press',
  };
  if (map[s]) return map[s];
  return null; // unknown label: caller may classify it
}

/**
 * Parse a channel click/spend table CSV.
 * Required: channel. Optional: spend, click orders, click revenue, survey count.
 */
export function parseChannelCsv(text) {
  const { headers, records } = parseCsvObjects(text);
  const errors = [];
  const warnings = [];
  if (!headers.length) return { channels: [], errors: ['CSV is empty.'], warnings };
  if (!ALIASES.channel.some((a) => headers.includes(a))) errors.push('Missing a "channel" column.');
  if (!ALIASES.surveyCount.some((a) => headers.includes(a))) warnings.push('No survey count column found; survey counts default to 0.');
  if (!ALIASES.clickOrders.some((a) => headers.includes(a))) warnings.push('No click orders column found; click orders default to 0.');
  const merged = new Map();
  records.forEach((r, idx) => {
    const rawName = pick(r, 'channel');
    if (!rawName) { warnings.push(`Row ${idx + 2}: empty channel skipped.`); return; }
    let channel = canonicalChannel(rawName);
    if (!channel) {
      const c = classify(rawName);
      channel = c.channel;
      warnings.push(`Row ${idx + 2}: "${rawName}" mapped to ${channel}.`);
    }
    const prev = merged.get(channel) || { channel, spend: 0, clickOrders: 0, clickRevenue: null, surveyCount: 0 };
    prev.spend += parseNumber(pick(r, 'spend'));
    prev.clickOrders += parseNumber(pick(r, 'clickOrders'));
    const rev = pick(r, 'clickRevenue');
    if (rev !== undefined) prev.clickRevenue = (prev.clickRevenue ?? 0) + parseNumber(rev);
    prev.surveyCount += parseNumber(pick(r, 'surveyCount'));
    merged.set(channel, prev);
  });
  const channels = [...merged.values()];
  if (!channels.length && !errors.length) errors.push('No channel rows found.');
  return { channels, errors, warnings };
}

/**
 * Parse a survey response log CSV and classify each answer.
 */
export function parseSurveyCsv(text) {
  const { headers, records } = parseCsvObjects(text);
  const errors = [];
  const warnings = [];
  if (!headers.length) return { responses: [], counts: {}, errors: ['CSV is empty.'], warnings };
  const hasText = ALIASES.text.some((a) => headers.includes(a));
  const hasChannel = headers.includes('channel') || headers.includes('canonical_channel');
  if (!hasText && !hasChannel) errors.push('Missing an answer column (e.g. "answer" or "response").');
  const responses = [];
  records.forEach((r, idx) => {
    const textVal = pick(r, 'text');
    const chVal = r.channel ?? r.canonical_channel;
    if ((textVal === undefined || textVal === '') && !chVal) { warnings.push(`Row ${idx + 2}: empty answer skipped.`); return; }
    const result = textVal !== undefined && textVal !== '' ? classify(textVal) : null;
    let channel = chVal ? canonicalChannel(chVal) : null;
    if (!channel) channel = result ? result.channel : UNCLASSIFIED;
    let segment = pick(r, 'segment');
    if (segment) {
      const s = segment.toLowerCase();
      segment = /return|repeat|existing/.test(s) ? 'Returning' : /new|first/.test(s) ? 'New' : segment;
    }
    responses.push({
      id: pick(r, 'id') ?? String(idx + 1),
      text: textVal ?? '',
      channel,
      confidence: result ? result.confidence : null,
      multiTouch: result ? result.multiTouch : false,
      discoveryChannel: result ? result.discoveryChannel : channel,
      lastTouchChannel: result ? result.lastTouchChannel : channel,
      segment: segment || undefined,
      aovTier: pick(r, 'aovTier') || undefined,
      orderValue: pick(r, 'orderValue') !== undefined ? parseNumber(pick(r, 'orderValue')) : undefined,
    });
  });
  const counts = Object.fromEntries(ALL_LABELS.map((c) => [c, 0]));
  responses.forEach((r) => { counts[r.channel] = (counts[r.channel] || 0) + 1; });
  return { responses, counts, errors, warnings };
}

/** Merge survey counts into channel rows (adding channels that only appear in the survey). */
export function mergeSurveyCounts(channels, counts) {
  const out = channels.map((c) => ({ ...c }));
  for (const [ch, n] of Object.entries(counts || {})) {
    if (!n) continue;
    const row = out.find((c) => c.channel === ch);
    if (row) row.surveyCount = n;
    else out.push({ channel: ch, spend: 0, clickOrders: 0, clickRevenue: null, surveyCount: n });
  }
  return out;
}

export const CALIBRATED_COLUMNS = [
  { key: 'channel', label: 'channel' },
  { key: 'spend', label: 'spend' },
  { key: 'clickOrders', label: 'click_orders' },
  { key: 'surveyCount', label: 'survey_count' },
  { key: 'surveyShare', label: 'survey_share' },
  { key: 'surveyAdjustedOrders', label: 'survey_adjusted_orders' },
  { key: 'ciLowOrders', label: 'ci95_low_orders' },
  { key: 'ciHighOrders', label: 'ci95_high_orders' },
  { key: 'haloMultiplier', label: 'halo_multiplier', format: (v, r) => (v === null || v === undefined ? (r.surveyAdjustedOrders > 0 ? 'inf' : '') : v) },
  { key: 'clickCac', label: 'click_cac' },
  { key: 'trueCac', label: 'true_cac' },
  { key: 'clickRoas', label: 'click_roas' },
  { key: 'trueRoas', label: 'true_roas' },
  { key: 'trueIncrementalRoas', label: 'true_incremental_roas' },
  { key: 'role', label: 'role' },
  { key: 'verdict', label: 'verdict' },
  { key: 'explanation', label: 'explanation' },
];

export function exportCalibratedCsv(reconciled) {
  return toCsv(reconciled?.rows || [], CALIBRATED_COLUMNS);
}

export function exportChannelCsv(channels) {
  return toCsv(channels || [], [
    { key: 'channel', label: 'channel' }, { key: 'spend', label: 'spend' },
    { key: 'click_orders', label: 'click_orders', format: (_, r) => r.clickOrders },
    { key: 'click_revenue', label: 'click_revenue', format: (_, r) => r.clickRevenue },
    { key: 'survey_count', label: 'survey_count', format: (_, r) => r.surveyCount },
  ]);
}

/**
 * Plain-English stakeholder readout (Slack / exec friendly).
 */
export function executiveReadout(reconciled, meta = {}) {
  const { rows, summary } = reconciled;
  const money = meta.money || ((v) => (v === null || v === undefined || !Number.isFinite(v) ? 'n/a' : Math.round(v).toLocaleString('en-US')));
  const pct = (x) => `${Math.round((x || 0) * 100)}%`;
  const brand = meta.brand || 'This brand';
  const period = meta.period || 'last month';
  const byVerdict = (v) => rows.filter((r) => r.verdict === v && r.channel !== UNCLASSIFIED);
  const lines = [];
  lines.push(`*HeardFrom calibration readout — ${brand} (${period})*${meta.synthetic ? '  _[synthetic demo data]_' : ''}`);
  lines.push('');
  lines.push(`We reconciled ${summary.surveyResponses.toLocaleString('en-US')} post-purchase survey answers (${pct(summary.responseRate)} response rate) with click attribution across ${summary.totalOrders.toLocaleString('en-US')} new-customer orders.`);
  lines.push(`Dark-social channels (podcasts, creators, messaging, word of mouth, communities) drove about ${pct(summary.darkSocialSurveyShare)} of surveyed discovery but only ${pct(summary.darkSocialClickShare)} of click-attributed orders${summary.darkSocialUndercredit ? ` — roughly ${summary.darkSocialUndercredit}× under-credited` : ''}.`);
  lines.push(`Demand creation vs capture: surveys say ${pct(summary.creationShareSurvey)} creation / ${pct(summary.captureShareSurvey)} capture, while clicks say ${pct(summary.creationShareClick)} / ${pct(summary.captureShareClick)}.`);
  if (summary.blendedCac) lines.push(`Blended CAC across all new orders: ${money(summary.blendedCac)}.`);
  lines.push('');
  const section = (title, list, fmtRow) => {
    if (!list.length) return;
    lines.push(`*${title}*`);
    list.forEach((r) => lines.push(`• ${fmtRow(r)}`));
    lines.push('');
  };
  section('Scale', byVerdict('Scale'), (r) => `${r.channel}: halo ${r.haloLabel}, ~${Math.round(r.surveyAdjustedOrders)} survey-adjusted orders${r.trueCac ? `, true CAC ${money(r.trueCac)}` : ''}${r.clickCac ? ` (click CAC ${money(r.clickCac)})` : ''}.`);
  section('Reallocate', byVerdict('Reallocate'), (r) => `${r.channel}: clicks show ${Math.round(r.clickOrders)} orders, surveys ~${Math.round(r.surveyAdjustedOrders)} (halo ${r.haloLabel})${r.clickCac && r.trueCac ? `; CAC ${money(r.clickCac)} by clicks vs ${money(r.trueCac)} true` : ''}.`);
  section('Hold', byVerdict('Hold'), (r) => `${r.channel}: halo ${r.haloLabel}. ${r.explanation.split('. ').slice(-1)[0]}`);
  section('Audit', rows.filter((r) => r.verdict === 'Audit'), (r) => `${r.channel}: ${r.explanation}`);
  if (summary.notes?.length) {
    lines.push('*Data notes*');
    summary.notes.forEach((n) => lines.push(`• ${n}`));
    lines.push('');
  }
  lines.push('_Survey-calibrated figures are directional, not causal. Validate big shifts with geo holdouts or spend tests._');
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}
