import test from 'node:test';
import assert from 'node:assert/strict';
import { responseCurve, simulateBudget, suggestReallocation, reconcile } from '../src/reconciler.js';
import { PRESETS } from '../src/presets.js';

const near = (a, b, eps = 1e-3) => assert.ok(Math.abs(a - b) <= eps, `${a} ≉ ${b}`);

const channels = [
  { channel: 'Paid Social', spend: 1000, baseOrders: 100 },
  { channel: 'Podcast', spend: 500, baseOrders: 80 },
  { channel: 'Word of Mouth', spend: 0, baseOrders: 50 },
];

test('budget: response curve shows diminishing returns (beta < 1)', () => {
  near(responseCurve(100, 1000, 1000, 0.6), 100);
  const doubled = responseCurve(100, 2000, 1000, 0.6);
  near(doubled, 100 * 2 ** 0.6);
  assert.ok(doubled < 200);
  const quad = responseCurve(100, 3000, 1000, 0.6);
  assert.ok(quad - doubled < doubled - 100, 'equal spend increments add fewer orders');
  assert.equal(responseCurve(100, 0, 1000, 0.6), 0);
});

test('budget: organic channels keep baseline and gain at most a capped lift', () => {
  assert.equal(responseCurve(50, 0, 0, 0.6, 100), 50);
  const lifted = responseCurve(50, 1e9, 0, 0.6, 100);
  assert.ok(lifted > 50 && lifted <= 50 * 1.25 + 1e-6);
});

test('budget: unchanged spend reproduces baseline', () => {
  const sim = simulateBudget(channels, {}, { aov: 10, contributionMargin: 0.5 });
  near(sim.incrementalOrders, 0);
  near(sim.contributionProfitDelta, 0);
  assert.equal(sim.budgetConserved, true);
});

test('budget: lock total budget conserves spend', () => {
  const sim = simulateBudget(channels, { 'Paid Social': 100, Podcast: 300 }, { aov: 10, contributionMargin: 0.5, lockTotalBudget: true });
  near(sim.projectedSpend, 1500, 0.01);
  assert.equal(sim.budgetConserved, true);
  const unlocked = simulateBudget(channels, { 'Paid Social': 100, Podcast: 300 }, { aov: 10, contributionMargin: 0.5 });
  near(unlocked.projectedSpend, 400, 0.01);
  assert.equal(unlocked.budgetConserved, false);
});

test('budget: profit math = orders × AOV × margin − spend', () => {
  const sim = simulateBudget(channels, { 'Paid Social': 500, Podcast: 1000 }, { aov: 20, contributionMargin: 0.5 });
  near(sim.baseContributionProfit, 230 * 20 * 0.5 - 1500, 0.01);
  near(sim.projectedContributionProfit, sim.projectedOrders * 20 * 0.5 - sim.projectedSpend, 0.05);
  near(sim.contributionProfitDelta, sim.projectedContributionProfit - sim.baseContributionProfit, 0.01);
  near(sim.projectedBlendedCac, sim.projectedSpend / sim.projectedOrders, 0.01);
});

test('budget: negative spend inputs are floored at zero', () => {
  const sim = simulateBudget(channels, { Podcast: -100 }, { aov: 10 });
  assert.equal(sim.rows.find((r) => r.channel === 'Podcast').newSpend, 0);
});

test('budget: suggested reallocation moves spend from Reallocate to Scale and keeps total', () => {
  const res = reconcile({ ...PRESETS.tidebreak });
  const sug = suggestReallocation(res.rows, 0.2);
  const total = Object.values(sug).reduce((s, v) => s + v, 0);
  near(total, res.summary.totalSpend, 0.1);
  assert.ok(sug['Paid Social'] < 21000);
  assert.ok(sug['Creator / YouTube'] > 9000);
  const chans = res.rows.map((r) => ({ channel: r.channel, spend: r.spend, baseOrders: r.surveyAdjustedOrders }));
  const sim = simulateBudget(chans, sug, { aov: 185, contributionMargin: 0.55, lockTotalBudget: true });
  assert.ok(sim.incrementalOrders > 0);
  assert.ok(sim.contributionProfitDelta > 0);
});
