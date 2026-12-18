/**
 * HeardFrom — survey-to-click reconciliation engine.
 *
 * Combines last-click channel reports with self-reported post-purchase survey
 * answers, corrects for partial response and segment non-response, and turns
 * the comparison into halo multipliers, CAC / ROAS views and verdicts.
 * Also includes a budget reallocation simulator with diminishing-returns curves.
 */

import { UNCLASSIFIED } from './classifier.js';

export const Z95 = 1.959963984540054;

const num = (v, d = 0) => {
  const n = typeof v === 'string' ? Number(v.replace(/[^0-9.eE+-]/g, '')) : Number(v);
  return Number.isFinite(n) ? n : d;
};
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round = (v, d = 4) => (Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : v);

/**
 * Wilson score interval for a binomial proportion.
 * @param {number} successes
 * @param {number} n
 * @param {number} z
 * @returns {{p:number, low:number, high:number, center:number}}
 */
export function wilsonInterval(successes, n, z = Z95) {
  const N = num(n);
  const k = clamp(num(successes), 0, Math.max(0, N));
  if (N <= 0) return { p: 0, low: 0, high: 1, center: 0.5 };
  const p = k / N;
  const z2 = z * z;
  const denom = 1 + z2 / N;
  const center = (p + z2 / (2 * N)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / N + z2 / (4 * N * N))) / denom;
  return { p, low: clamp(center - half, 0, 1), high: clamp(center + half, 0, 1), center };
}

/**
 * Post-stratification weights for non-response: weight = population share / respondent share.
 * @param {Array<{orders:number, responses:number}>} segments
 * @returns {Array} segments with share, responseRate and weight
 */
export function segmentWeights(segments = []) {
  const list = Array.isArray(segments) ? segments : [];
  const totalOrders = list.reduce((s, g) => s + Math.max(0, num(g.orders)), 0);
  const totalResp = list.reduce((s, g) => s + Math.max(0, num(g.responses)), 0);
  return list.map((g) => {
    const orders = Math.max(0, num(g.orders));
    const responses = Math.max(0, num(g.responses));
    const popShare = totalOrders > 0 ? orders / totalOrders : 0;
    const respShare = totalResp > 0 ? responses / totalResp : 0;
    const weight = respShare > 0 ? popShare / respShare : 1;
    return {
      ...g,
      orders,
      responses,
      populationShare: round(popShare),
      respondentShare: round(respShare),
      responseRate: orders > 0 ? round(responses / orders) : 0,
      weight: round(clamp(weight, 0.25, 4)),
    };
  });
}

/**
 * Combine segment-level survey counts into weighted channel shares.
 * @param {Array<{orders:number, responses:number, counts:Object<string, number>}>} segments
 * @returns {Object<string, number>} weighted shares by channel
 */
export function weightedChannelShares(segments = []) {
  const weighted = segmentWeights(segments);
  const totals = {};
  let grand = 0;
  for (const g of weighted) {
    for (const [ch, c] of Object.entries(g.counts || {})) {
      const v = Math.max(0, num(c)) * g.weight;
      totals[ch] = (totals[ch] || 0) + v;
      grand += v;
    }
  }
  if (grand <= 0) return {};
  return Object.fromEntries(Object.entries(totals).map(([ch, v]) => [ch, v / grand]));
}

export const VERDICTS = Object.freeze(['Scale', 'Hold', 'Reallocate', 'Audit']);

/**
 * Decide a verdict for one channel.
 * @returns {{verdict:string, explanation:string}}
 */
export function decideVerdict(row, ctx = {}) {
  const fmt = ctx.money || ((v) => (Number.isFinite(v) ? v.toFixed(0) : '—'));
  const name = row.channel;
  if (name === UNCLASSIFIED) {
    return { verdict: 'Audit', explanation: `These answers or clicks could not be mapped to a channel. Review the survey options and UTM hygiene before acting on them.` };
  }
  if (row.surveyCount > 0 && row.surveyCount < 10) {
    return { verdict: 'Audit', explanation: `has only ${row.surveyCount} survey answers, too few for a reliable read. Collect more responses or pool months before changing spend.` };
  }
  if (row.surveyCount === 0 && row.clickOrders === 0) {
    return { verdict: 'Audit', explanation: `has no click orders and no survey answers, so there is nothing to reconcile yet.` };
  }
  const halo = row.haloMultiplier;
  const target = ctx.targetCac;
  const trueCac = row.trueCac;
  if (row.spend <= 0) {
    if (row.surveyAdjustedOrders > 0) {
      if (row.surveyShare >= 0.05) {
        return { verdict: 'Scale', explanation: `is named by ${(row.surveyShare * 100).toFixed(0)}% of surveyed customers (about ${Math.round(row.surveyAdjustedOrders)} orders) with no paid spend and almost no click credit. Treat it as an organic growth lever: invest in referral, community and shareable post-purchase moments, and track it monthly.` };
      }
      return { verdict: 'Hold', explanation: `drives about ${Math.round(row.surveyAdjustedOrders)} orders with no paid spend. Protect it with referral, community or shareable experiences rather than budget.` };
    }
    return { verdict: 'Audit', explanation: `has no spend and no measured orders.` };
  }
  if (row.clickOrders === 0 && row.surveyAdjustedOrders > 0) {
    if (target && Number.isFinite(trueCac) && trueCac > target * 1.5) {
      return { verdict: 'Hold', explanation: `has no click tracking, but surveys credit it with about ${Math.round(row.surveyAdjustedOrders)} orders at a true CAC of ${fmt(trueCac)}, above the ${fmt(target)} target. Keep it steady and check costs before investing more.` };
    }
    return { verdict: 'Scale', explanation: `gets no click credit at all, yet surveys credit it with about ${Math.round(row.surveyAdjustedOrders)} orders${Number.isFinite(trueCac) ? ` at a true CAC of ${fmt(trueCac)}` : ''}. It is invisible to click attribution, so invest in it and measure it through the survey.` };
  }
  if (halo !== null && halo >= 1.5) {
    if (!target || (Number.isFinite(trueCac) && trueCac <= target * 1.5)) {
      return { verdict: 'Scale', explanation: `produces ${halo.toFixed(1)}× more orders in calibrated surveys than clicks show, at a true CAC of ${fmt(trueCac)}. Click reports under-credit it, so test more spend here.` };
    }
    return { verdict: 'Hold', explanation: `is under-credited by clicks (${halo.toFixed(1)}× halo) but its true CAC of ${fmt(trueCac)} is more than 1.5× the ${fmt(target)} target. Keep spend steady and improve creative or offer.` };
  }
  if (halo !== null && halo <= 0.7) {
    return { verdict: 'Reallocate', explanation: `gets credit for ${Math.round(row.clickOrders)} click orders but only about ${Math.round(row.surveyAdjustedOrders)} customers say they discovered you there (halo ${halo.toFixed(2)}×). It likely captures demand created elsewhere, so shift budget gradually and watch total orders.` };
  }
  if (Number.isFinite(trueCac) && target && trueCac > target * 1.5) {
    return { verdict: 'Reallocate', explanation: `has a true CAC of ${fmt(trueCac)}, well above the ${fmt(target)} target, with no hidden halo. Trim spend or fix efficiency.` };
  }
  return { verdict: 'Hold', explanation: `shows broadly consistent click and survey credit (halo ${halo === null ? 'n/a' : halo.toFixed(2) + '×'}). Keep spend steady and keep measuring.` };
}

/**
 * Reconcile click attribution with survey responses.
 *
 * @param {Object} input
 * @param {Array<{channel:string, spend:number, clickOrders:number, clickRevenue?:number, surveyCount:number}>} input.channels
 * @param {number} input.monthlyNewOrders  total new-customer orders in the period
 * @param {number} input.responseRate      survey responses / orders asked (0-1)
 * @param {number} [input.aov]
 * @param {number} [input.contributionMargin] 0-1
 * @param {number} [input.targetCac]
 * @param {Array}  [input.segments]  [{segment, orders, responses}]
 * @param {Array}  [input.aovTiers]  [{tier, orders, responses}]
 * @param {Object} [input.segmentCounts] optional {channel: {segmentName: count}}
 * @param {boolean}[input.applySegmentWeighting=true]
 * @param {(v:number)=>string} [input.money]
 */
export function reconcile(input = {}) {
  const channels = Array.isArray(input.channels) ? input.channels : [];
  const totalOrders = Math.max(0, num(input.monthlyNewOrders));
  let responseRate = num(input.responseRate, 0);
  if (responseRate > 1) responseRate /= 100;
  responseRate = clamp(responseRate, 0, 1);
  const aov = Math.max(0, num(input.aov));
  const margin = clamp(num(input.contributionMargin, 1), 0, 1);
  const targetCac = num(input.targetCac, 0) || null;
  const applyWeighting = input.applySegmentWeighting !== false;

  const surveyTotal = channels.reduce((s, c) => s + Math.max(0, num(c.surveyCount)), 0);
  const clickTotal = channels.reduce((s, c) => s + Math.max(0, num(c.clickOrders)), 0);
  const spendTotal = channels.reduce((s, c) => s + Math.max(0, num(c.spend)), 0);

  // Segment non-response weighting (new vs returning buyers, AOV tier).
  const segW = segmentWeights(input.segments || []);
  const tierW = segmentWeights(input.aovTiers || []);
  const notes = [];
  const weightFor = (table, keyName) => {
    const m = {};
    for (const g of table) m[g[keyName] ?? g.segment ?? g.tier ?? g.name] = g.weight;
    return m;
  };
  const segMap = weightFor(segW, 'segment');
  const tierMap = weightFor(tierW, 'tier');
  const responses = Array.isArray(input.surveyResponses) ? input.surveyResponses : null;
  const perResponseWeight = (r) => {
    let w = 1;
    if (r.segment !== undefined && segMap[r.segment] !== undefined) w *= segMap[r.segment];
    if (r.aovTier !== undefined && tierMap[r.aovTier] !== undefined) w *= tierMap[r.aovTier];
    return w;
  };
  let weightedCounts = null;
  if (applyWeighting && responses && responses.length && (segW.length || tierW.length)) {
    // Estimate each channel's weighting effect from the tagged responses (weighted vs
    // unweighted share), then apply that relative adjustment to the full survey counts.
    // This keeps the complete survey counts authoritative even when only a sample is tagged.
    const wSum = {};
    const uSum = {};
    let wTotal = 0;
    let uTotal = 0;
    for (const r of responses) {
      const ch = r.channel || UNCLASSIFIED;
      const w = perResponseWeight(r);
      wSum[ch] = (wSum[ch] || 0) + w;
      uSum[ch] = (uSum[ch] || 0) + 1;
      wTotal += w;
      uTotal += 1;
    }
    const adj = {};
    let adjTotal = 0;
    for (const c of channels) {
      const ch = String(c.channel ?? '').trim() || UNCLASSIFIED;
      const count = Math.max(0, num(c.surveyCount));
      let factor = 1;
      if (uSum[ch] && wTotal > 0 && uTotal > 0) factor = (wSum[ch] / wTotal) / (uSum[ch] / uTotal);
      adj[ch] = count * factor;
      adjTotal += adj[ch];
    }
    if (adjTotal > 0) {
      weightedCounts = Object.fromEntries(Object.entries(adj).map(([ch, v]) => [ch, v / adjTotal]));
      notes.push(`Channel shares adjusted for segment non-response (new vs returning, AOV tier) using ${responses.length} tagged responses.`);
    }
  } else if (applyWeighting && input.segmentCounts && segW.length) {
    weightedCounts = weightedChannelShares(buildSegmentCounts(segW, input.segmentCounts));
    notes.push('Channel shares reweighted using segment-level survey counts.');
  }
  if (applyWeighting && !weightedCounts) {
    for (const [label, table] of [['Segment', segW], ['AOV tier', tierW]]) {
      const rates = table.map((g) => g.responseRate).filter((r) => r > 0);
      if (rates.length >= 2) {
        const spread = Math.max(...rates) / Math.min(...rates);
        if (spread > 1.25) notes.push(`${label} response rates differ by ${spread.toFixed(2)}×, so non-response bias is possible. Add segment tags to survey responses to reweight channel shares.`);
      }
    }
  }
  let weightedShares = weightedCounts;

  const scaleBase = totalOrders > 0 ? totalOrders : (responseRate > 0 ? surveyTotal / responseRate : surveyTotal);

  const rows = channels.map((c) => {
    const channel = String(c.channel ?? '').trim() || UNCLASSIFIED;
    const spend = Math.max(0, num(c.spend));
    const clickOrders = Math.max(0, num(c.clickOrders));
    const surveyCount = Math.max(0, num(c.surveyCount));
    const hasClickRevenue = c.clickRevenue !== undefined && c.clickRevenue !== null && c.clickRevenue !== '';
    // Channels with no click tracking at all (e.g. word of mouth) have unknown click revenue, not zero.
    const clickRevenue = hasClickRevenue ? Math.max(0, num(c.clickRevenue)) : (clickOrders > 0 ? clickOrders * aov : null);
    const rawShare = surveyTotal > 0 ? surveyCount / surveyTotal : 0;
    const share = weightedShares && weightedShares[channel] !== undefined ? weightedShares[channel] : rawShare;
    const ci = wilsonInterval(surveyCount, surveyTotal);
    // Scale survey shares to all new orders (non-respondents assumed similar after weighting).
    const surveyAdjustedOrders = share * scaleBase;
    const ciLowOrders = (weightedShares ? share * (ci.low / Math.max(ci.p, 1e-9)) : ci.low) * scaleBase;
    const ciHighOrders = (weightedShares ? share * (ci.high / Math.max(ci.p, 1e-9)) : ci.high) * scaleBase;
    const clickShare = clickTotal > 0 ? clickOrders / clickTotal : 0;
    const haloMultiplier = clickOrders > 0 ? surveyAdjustedOrders / clickOrders : null;
    const clickCac = clickOrders > 0 && spend > 0 ? spend / clickOrders : null;
    const trueCac = surveyAdjustedOrders > 0 && spend > 0 ? spend / surveyAdjustedOrders : null;
    const clickRoas = spend > 0 && clickRevenue !== null ? clickRevenue / spend : null;
    const trueRevenue = surveyAdjustedOrders * aov;
    const trueRoas = spend > 0 ? trueRevenue / spend : null;
    const trueIncrementalRoas = spend > 0 ? (trueRevenue * margin) / spend : null;
    const row = {
      channel,
      spend,
      clickOrders,
      clickRevenue,
      surveyCount,
      rawSurveyShare: round(rawShare),
      surveyShare: round(share),
      surveyShareLow: round(ci.low),
      surveyShareHigh: round(ci.high),
      clickShare: round(clickShare),
      surveyAdjustedOrders: round(surveyAdjustedOrders, 2),
      ciLowOrders: round(Math.min(ciLowOrders, surveyAdjustedOrders), 2),
      ciHighOrders: round(Math.max(ciHighOrders, surveyAdjustedOrders), 2),
      haloMultiplier: haloMultiplier === null ? null : round(haloMultiplier, 3),
      haloLabel: haloMultiplier === null ? (surveyAdjustedOrders > 0 ? '∞ (no click credit)' : '—') : `${haloMultiplier.toFixed(2)}×`,
      clickCac: clickCac === null ? null : round(clickCac, 2),
      trueCac: trueCac === null ? null : round(trueCac, 2),
      clickRoas: clickRoas === null ? null : round(clickRoas, 3),
      trueRoas: trueRoas === null ? null : round(trueRoas, 3),
      trueIncrementalRoas: trueIncrementalRoas === null ? null : round(trueIncrementalRoas, 3),
      role: null,
    };
    return row;
  });

  const attributedSurveyOrders = rows.filter((r) => r.channel !== UNCLASSIFIED).reduce((s, r) => s + r.surveyAdjustedOrders, 0);
  for (const r of rows) {
    const { verdict, explanation } = decideVerdict(r, { targetCac, money: input.money });
    r.verdict = verdict;
    r.explanation = explanation;
    if (r.haloMultiplier === null) r.role = r.surveyAdjustedOrders > 0 ? 'Hidden creator' : 'Unknown';
    else if (r.haloMultiplier >= 1.5) r.role = 'Demand creator';
    else if (r.haloMultiplier <= 0.7) r.role = 'Demand capturer';
    else r.role = 'Balanced';
  }

  // Creation vs capture share, from the survey (true) and from clicks.
  const creation = ['Podcast', 'Creator / YouTube', 'Dark Social / Messaging', 'Word of Mouth', 'Community / Reddit', 'PR / Press', 'Retail / Offline'];
  const capture = ['Search', 'Paid Social'];
  const sumBy = (list, key, set) => list.filter((r) => set.includes(r.channel)).reduce((s, r) => s + r[key], 0);
  const known = rows.filter((r) => r.channel !== UNCLASSIFIED);
  const surveyKnown = known.reduce((s, r) => s + r.surveyAdjustedOrders, 0);
  const clickKnown = known.reduce((s, r) => s + r.clickOrders, 0);
  const darkSocial = ['Podcast', 'Dark Social / Messaging', 'Word of Mouth', 'Community / Reddit', 'Creator / YouTube'];
  const darkSurvey = sumBy(known, 'surveyAdjustedOrders', darkSocial);
  const darkClick = sumBy(known, 'clickOrders', darkSocial);

  const blendedCac = totalOrders > 0 ? spendTotal / totalOrders : null;
  const clickCacOverall = clickTotal > 0 ? spendTotal / clickTotal : null;

  const summary = {
    totalOrders,
    responseRate,
    surveyResponses: surveyTotal,
    clickOrders: clickTotal,
    totalSpend: spendTotal,
    attributedSurveyOrders: round(attributedSurveyOrders, 2),
    blendedCac: blendedCac === null ? null : round(blendedCac, 2),
    clickCacOverall: clickCacOverall === null ? null : round(clickCacOverall, 2),
    darkSocialSurveyShare: surveyKnown > 0 ? round(darkSurvey / surveyKnown) : 0,
    darkSocialClickShare: clickKnown > 0 ? round(darkClick / clickKnown) : 0,
    creationShareSurvey: surveyKnown > 0 ? round(sumBy(known, 'surveyAdjustedOrders', creation) / surveyKnown) : 0,
    captureShareSurvey: surveyKnown > 0 ? round(sumBy(known, 'surveyAdjustedOrders', capture) / surveyKnown) : 0,
    creationShareClick: clickKnown > 0 ? round(sumBy(known, 'clickOrders', creation) / clickKnown) : 0,
    captureShareClick: clickKnown > 0 ? round(sumBy(known, 'clickOrders', capture) / clickKnown) : 0,
    responseRateCI: wilsonInterval(Math.round(responseRate * totalOrders), totalOrders),
    segmentWeights: segW,
    aovTierWeights: tierW,
    segmentWeighted: Boolean(weightedShares), weightedShares: weightedShares || null,
    notes,
    verdictCounts: Object.fromEntries(VERDICTS.map((v) => [v, rows.filter((r) => r.verdict === v).length])),
  };
  summary.darkSocialUndercredit = summary.darkSocialClickShare > 0
    ? round(summary.darkSocialSurveyShare / summary.darkSocialClickShare, 2)
    : null;

  return { rows, summary };
}

function buildSegmentCounts(segW, segmentCounts) {
  return segW.map((g) => {
    const key = g.segment ?? g.tier ?? g.name;
    const counts = {};
    for (const [ch, bySeg] of Object.entries(segmentCounts || {})) {
      counts[ch] = num(bySeg?.[key]);
    }
    return { ...g, counts };
  });
}

/* ------------------------------------------------------------------ */
/* Budget reallocation simulator                                       */
/* ------------------------------------------------------------------ */

/**
 * Response curve: orders = base * (spend / baseSpend) ^ beta, with 0 < beta < 1 (diminishing returns).
 */
export const ORGANIC_LIFT_CAP = 0.25;

export function responseCurve(baseOrders, spend, baseSpend, beta = 0.6, organicRef = 0) {
  const b = clamp(num(beta, 0.6), 0.05, 1);
  const base = Math.max(0, num(baseOrders));
  const s = Math.max(0, num(spend));
  const s0 = Math.max(0, num(baseSpend));
  // Channels with no baseline spend are organic: extra spend buys at most `organicLiftCap`
  // of their baseline orders, approaching that cap with diminishing returns.
  if (s0 <= 0) {
    if (s <= 0 || organicRef <= 0) return base;
    return base * (1 + ORGANIC_LIFT_CAP * (1 - Math.exp(-s / organicRef)));
  }
  if (s <= 0) return 0;
  return base * (s / s0) ** b;
}

/**
 * Simulate a budget reallocation.
 * @param {Array<{channel:string, spend:number, baseOrders:number, beta?:number}>} channels
 *   baseOrders = calibrated (survey-adjusted) orders at current spend.
 * @param {Object<string, number>} newSpend  proposed spend by channel
 * @param {Object} opts {aov, contributionMargin, beta, lockTotalBudget}
 */
export function simulateBudget(channels = [], newSpend = {}, opts = {}) {
  const aov = Math.max(0, num(opts.aov));
  const margin = clamp(num(opts.contributionMargin, 1), 0, 1);
  const defaultBeta = opts.beta ?? 0.6;
  const paid = channels.filter((c) => num(c.spend) > 0);
  const organicRef = paid.length ? paid.reduce((s, c) => s + num(c.spend), 0) / paid.length * 0.5 : 0;
  const baseTotal = channels.reduce((s, c) => s + Math.max(0, num(c.spend)), 0);

  let proposed = channels.map((c) => {
    const sp = newSpend[c.channel];
    return sp === undefined || sp === null || sp === '' ? Math.max(0, num(c.spend)) : Math.max(0, num(sp));
  });
  let proposedTotal = proposed.reduce((s, v) => s + v, 0);
  if (opts.lockTotalBudget && proposedTotal > 0 && baseTotal > 0) {
    proposed = proposed.map((v) => (v * baseTotal) / proposedTotal);
    proposedTotal = baseTotal;
  }

  const rows = channels.map((c, i) => {
    const spend = Math.max(0, num(c.spend));
    const baseOrders = Math.max(0, num(c.baseOrders));
    const beta = c.beta ?? defaultBeta;
    const next = proposed[i];
    const projectedOrders = responseCurve(baseOrders, next, spend, beta, organicRef);
    return {
      channel: c.channel,
      baseSpend: spend,
      newSpend: round(next, 2),
      spendDelta: round(next - spend, 2),
      baseOrders: round(baseOrders, 2),
      projectedOrders: round(projectedOrders, 2),
      incrementalOrders: round(projectedOrders - baseOrders, 2),
      beta,
    };
  });

  const baseOrders = rows.reduce((s, r) => s + r.baseOrders, 0);
  const projectedOrders = rows.reduce((s, r) => s + r.projectedOrders, 0);
  const baseProfit = baseOrders * aov * margin - baseTotal;
  const projectedProfit = projectedOrders * aov * margin - proposedTotal;
  return {
    rows,
    baseSpend: round(baseTotal, 2),
    projectedSpend: round(proposedTotal, 2),
    budgetConserved: Math.abs(proposedTotal - baseTotal) < 0.01,
    baseOrders: round(baseOrders, 2),
    projectedOrders: round(projectedOrders, 2),
    incrementalOrders: round(projectedOrders - baseOrders, 2),
    baseBlendedCac: baseOrders > 0 ? round(baseTotal / baseOrders, 2) : null,
    projectedBlendedCac: projectedOrders > 0 ? round(proposedTotal / projectedOrders, 2) : null,
    baseContributionProfit: round(baseProfit, 2),
    projectedContributionProfit: round(projectedProfit, 2),
    contributionProfitDelta: round(projectedProfit - baseProfit, 2),
  };
}

/**
 * Suggest a reallocation guided by reconciliation verdicts (moves a share of
 * "Reallocate" spend toward "Scale" channels in proportion to their true orders).
 */
export function suggestReallocation(reconciledRows = [], shiftShare = 0.2) {
  const share = clamp(num(shiftShare, 0.2), 0, 0.8);
  const donors = reconciledRows.filter((r) => r.verdict === 'Reallocate' && r.spend > 0);
  const takers = reconciledRows.filter((r) => r.verdict === 'Scale');
  const pool = donors.reduce((s, r) => s + r.spend * share, 0);
  const takerWeight = takers.reduce((s, r) => s + Math.max(0, r.surveyAdjustedOrders), 0);
  const out = {};
  for (const r of reconciledRows) out[r.channel] = r.spend;
  if (pool <= 0 || takerWeight <= 0) return out;
  for (const r of donors) out[r.channel] = round(r.spend * (1 - share), 2);
  for (const r of takers) {
    // Scale channels with no current spend get a starter allocation.
    out[r.channel] = round(r.spend + (pool * Math.max(0, r.surveyAdjustedOrders)) / takerWeight, 2);
  }
  return out;
}
