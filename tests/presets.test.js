import test from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS, getPreset, listPresets, formatMoney } from '../src/presets.js';

test('presets: Kora Rituals spec (INR, 1,850 orders, 34% response, 24+ samples)', () => {
  const k = PRESETS.kora;
  assert.equal(k.currency, 'INR');
  assert.equal(k.monthlyNewOrders, 1850);
  assert.equal(k.responseRate, 0.34);
  assert.ok(k.samples.length >= 24);
  assert.equal(k.synthetic, true);
  assert.match(k.label, /SYNTHETIC/);
});

test('presets: Tidebreak Outdoor spec (AUD, 920 orders, 41% response, 24+ samples)', () => {
  const t = PRESETS.tidebreak;
  assert.equal(t.currency, 'AUD');
  assert.equal(t.monthlyNewOrders, 920);
  assert.equal(t.responseRate, 0.41);
  assert.ok(t.samples.length >= 24);
  assert.match(t.label, /Fictional/);
});

test('presets: survey counts add up to responses and responses match response rate', () => {
  for (const p of Object.values(PRESETS)) {
    const sum = p.channels.reduce((s, c) => s + c.surveyCount, 0);
    assert.equal(sum, p.surveyResponses, p.name);
    assert.ok(Math.abs(sum / p.monthlyNewOrders - p.responseRate) < 0.005, p.name);
  }
});

test('presets: getPreset returns a deep clone; unknown id throws', () => {
  const a = getPreset('kora');
  a.channels[0].spend = 1;
  assert.notEqual(PRESETS.kora.channels[0].spend, 1);
  assert.throws(() => getPreset('nope'));
  assert.equal(listPresets().length, 2);
});

test('presets: money formatting uses INR and AUD symbols', () => {
  assert.match(formatMoney(1380000, 'INR'), /₹/);
  assert.match(formatMoney(1380000, 'INR'), /13,80,000/);
  assert.match(formatMoney(57300, 'AUD'), /\$/);
});
