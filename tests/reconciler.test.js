import test from 'node:test';
import assert from 'node:assert/strict';
import { wilsonInterval, segmentWeights, weightedChannelShares, reconcile, decideVerdict, VERDICTS } from '../src/reconciler.js';
import { PRESETS } from '../src/presets.js';
import { classify } from '../src/classifier.js';

const near = (a, b, eps = 1e-3) => assert.ok(Math.abs(a - b) <= eps, `${a} ≉ ${b}`);

test('wilson: matches known value for 50/100', () => {
  const w = wilsonInterval(50, 100);
  near(w.low, 0.4038, 1e-3);
  near(w.high, 0.5962, 1e-3);
});

test('wilson: bounds stay within [0, 1] at extremes and for n = 0', () => {
  const zero = wilsonInterval(0, 20);
  assert.equal(zero.low, 0);
  assert.ok(zero.high > 0 && zero.high < 1);
  const all = wilsonInterval(20, 20);
  assert.equal(all.high, 1);
  assert.ok(all.low > 0 && all.low < 1);
  const none = wilsonInterval(0, 0);
  assert.equal(none.low, 0);
  assert.equal(none.high, 1);
});

test('wilson: interval narrows as sample grows', () => {
  const small = wilsonInterval(10, 30);
  const big = wilsonInterval(100, 300);
  assert.ok(big.high - big.low < small.high - small.low);
});

test('reconciler: survey shares scale to total new orders', () => {
  const k = PRESETS.kora;
  const res = reconcile({ ...k, applySegmentWeighting: false });
  const total = res.rows.reduce((s, r) => s + r.surveyAdjustedOrders, 0);
  near(total, 1850, 0.1);
  const podcast = res.rows.find((r) => r.channel === 'Podcast');
  near(podcast.surveyAdjustedOrders, (71 / 629) * 1850, 0.05);
  // Equivalent to scaling by response rate: 71 / 0.34
  near(podcast.surveyAdjustedOrders, 71 / (629 / 1850), 0.05);
});

test('reconciler: falls back to response-rate scaling when total orders missing', () => {
  const res = reconcile({ channels: [{ channel: 'Podcast', spend: 100, clickOrders: 5, surveyCount: 34 }], responseRate: 0.34 });
  near(res.rows[0].surveyAdjustedOrders, 100, 0.01);
});

test('reconciler: CI low <= estimate <= CI high for every row', () => {
  for (const p of Object.values(PRESETS)) {
    const res = reconcile({ ...p });
    for (const r of res.rows) {
      assert.ok(r.ciLowOrders <= r.surveyAdjustedOrders + 1e-6, `${p.name} ${r.channel}`);
      assert.ok(r.ciHighOrders >= r.surveyAdjustedOrders - 1e-6, `${p.name} ${r.channel}`);
    }
  }
});

test('reconciler: halo multiplier = surveyAdjustedOrders / clickOrders', () => {
  const res = reconcile({ ...PRESETS.tidebreak, applySegmentWeighting: false });
  const pod = res.rows.find((r) => r.channel === 'Podcast');
  near(pod.haloMultiplier, pod.surveyAdjustedOrders / pod.clickOrders, 0.01);
  assert.ok(pod.haloMultiplier > 5);
});

test('reconciler: zero-click channels get null halo and an infinity label without NaN', () => {
  const res = reconcile({ ...PRESETS.kora });
  const wom = res.rows.find((r) => r.channel === 'Word of Mouth');
  assert.equal(wom.haloMultiplier, null);
  assert.match(wom.haloLabel, /no click credit/);
  assert.equal(wom.clickCac, null);
  for (const r of res.rows) for (const v of Object.values(r)) assert.ok(!(typeof v === 'number' && Number.isNaN(v)));
});

test('reconciler: segment weights = population share / respondent share', () => {
  const w = segmentWeights([{ segment: 'New', orders: 100, responses: 50 }, { segment: 'Returning', orders: 100, responses: 25 }]);
  near(w[0].weight, 0.5 / (50 / 75));
  near(w[1].weight, 0.5 / (25 / 75));
  near(w[0].responseRate, 0.5);
});

test('reconciler: weighted channel shares shift toward under-responding segments', () => {
  const shares = weightedChannelShares([
    { segment: 'New', orders: 100, responses: 20, counts: { Podcast: 10 } },
    { segment: 'Returning', orders: 100, responses: 80, counts: { Search: 10 } },
  ]);
  // New buyers respond less, so Podcast (all from New) is up-weighted: 10*2.5 vs 10*0.625
  near(shares.Podcast, 25 / 31.25);
  assert.ok(shares.Podcast > 0.5);
});

test('reconciler: response-level segment weighting adjusts shares using tagged samples', () => {
  const k = PRESETS.kora;
  const tagged = k.samples.map((s) => ({ ...s, channel: classify(s.text).channel }));
  const plain = reconcile({ ...k, applySegmentWeighting: false });
  const weighted = reconcile({ ...k, surveyResponses: tagged });
  assert.equal(plain.summary.segmentWeighted, false);
  assert.equal(weighted.summary.segmentWeighted, true);
  assert.ok(weighted.summary.notes.some((n) => /segment non-response/.test(n)));
  const total = weighted.rows.reduce((s, r) => s + r.surveyAdjustedOrders, 0);
  near(total, 1850, 0.1);
});

test('reconciler: CAC and ROAS views', () => {
  const res = reconcile({ ...PRESETS.kora, applySegmentWeighting: false });
  const ps = res.rows.find((r) => r.channel === 'Paid Social');
  near(ps.clickCac, 620000 / 790, 0.01);
  near(ps.trueCac, 620000 / ps.surveyAdjustedOrders, 0.05);
  assert.ok(ps.trueCac > ps.clickCac, 'over-credited channel has higher true CAC');
  near(ps.clickRoas, 1145500 / 620000, 0.001);
  near(ps.trueIncrementalRoas, (ps.surveyAdjustedOrders * 1450 * 0.62) / 620000, 0.001);
  const spend = PRESETS.kora.channels.reduce((s, c) => s + c.spend, 0);
  near(res.summary.blendedCac, spend / 1850, 0.01);
});

test('reconciler: capture vs creation shares', () => {
  const res = reconcile({ ...PRESETS.tidebreak });
  const s = res.summary;
  assert.ok(s.captureShareClick > s.captureShareSurvey, 'clicks over-credit capture channels');
  assert.ok(s.creationShareSurvey > s.creationShareClick);
  near(s.creationShareSurvey + s.captureShareSurvey, 1, 1e-3);
  assert.ok(s.darkSocialUndercredit > 1);
});

test('reconciler: verdicts on presets are sensible', () => {
  const res = reconcile({ ...PRESETS.kora });
  const v = Object.fromEntries(res.rows.map((r) => [r.channel, r.verdict]));
  assert.equal(v['Paid Social'], 'Reallocate');
  assert.equal(v.Search, 'Reallocate');
  assert.equal(v.Podcast, 'Scale');
  assert.equal(v.Unclassified, 'Audit');
  for (const r of res.rows) {
    assert.ok(VERDICTS.includes(r.verdict));
    assert.ok(r.explanation.length > 20);
  }
});

test('reconciler: tiny survey samples trigger Audit', () => {
  const out = decideVerdict({ channel: 'PR / Press', surveyCount: 4, clickOrders: 9, spend: 1500, haloMultiplier: 2, surveyAdjustedOrders: 18 });
  assert.equal(out.verdict, 'Audit');
});

test('reconciler: empty input does not throw', () => {
  const res = reconcile({});
  assert.deepEqual(res.rows, []);
  assert.equal(res.summary.surveyResponses, 0);
});
