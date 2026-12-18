import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseCsv, toCsv, csvEscape, parseChannelCsv, parseSurveyCsv, mergeSurveyCounts,
  exportCalibratedCsv, exportChannelCsv, executiveReadout, canonicalChannel,
} from '../src/csv.js';
import { reconcile } from '../src/reconciler.js';
import { PRESETS, formatMoney } from '../src/presets.js';
import { classify } from '../src/classifier.js';

test('csv: parses quoted commas, escaped quotes, embedded newlines and CRLF', () => {
  const rows = parseCsv('a,b\r\n"x,y","he said ""hi""\nnext"\r\n');
  assert.deepEqual(rows, [['a', 'b'], ['x,y', 'he said "hi"\nnext']]);
});

test('csv: strips BOM and ignores trailing blank lines', () => {
  assert.deepEqual(parseCsv('\uFEFFa,b\n1,2\n\n'), [['a', 'b'], ['1', '2']]);
});

test('csv: round-trips tricky values', () => {
  const records = [{ channel: 'PR, Press', note: 'say "hello"' }, { channel: 'Line\nbreak', note: ' padded ' }];
  const text = toCsv(records, ['channel', 'note']);
  assert.deepEqual(parseCsv(text), [['channel', 'note'], ['PR, Press', 'say "hello"'], ['Line\nbreak', ' padded ']]);
});

test('csv: escapes formula-like text but keeps negative numbers numeric', () => {
  assert.equal(csvEscape('=SUM(A1)'), "'=SUM(A1)");
  assert.equal(csvEscape(-5), '-5');
});

test('csv: channel table import with currency symbols and Indian grouping', () => {
  const text = 'Channel,Spend,Last Click Orders,Survey Count\nPaid Social,"₹6,20,000",790,118\nPodcast,140000,22,71\n';
  const { channels, errors } = parseChannelCsv(text);
  assert.deepEqual(errors, []);
  assert.equal(channels[0].spend, 620000);
  assert.equal(channels[0].clickOrders, 790);
  assert.equal(channels[1].surveyCount, 71);
});

test('csv: channel import reports missing channel column and maps aliases', () => {
  assert.ok(parseChannelCsv('foo,bar\n1,2\n').errors.length > 0);
  assert.equal(canonicalChannel('meta'), 'Paid Social');
  assert.equal(canonicalChannel('creator / youtube'), 'Creator / YouTube');
  const tab = parseChannelCsv('channel\tspend\tsurvey_count\nReddit\t0\t12\n');
  assert.equal(tab.channels[0].channel, 'Community / Reddit');
});

test('csv: survey log import classifies free text and normalises segments', () => {
  const text = 'response_id,answer,customer_type\n1,"bro shared reel on whatsapp",first order\n2,"heard on Shamani podcast",New\n3,"my mate told me",returning\n4,"",new\n';
  const { responses, counts, warnings } = parseSurveyCsv(text);
  assert.equal(responses.length, 3);
  assert.equal(counts['Dark Social / Messaging'], 1);
  assert.equal(counts.Podcast, 1);
  assert.equal(counts['Word of Mouth'], 1);
  assert.equal(responses[0].segment, 'New');
  assert.equal(responses[2].segment, 'Returning');
  assert.ok(warnings.length >= 1);
});

test('csv: merge survey counts adds survey-only channels', () => {
  const merged = mergeSurveyCounts([{ channel: 'Search', spend: 1, clickOrders: 1, surveyCount: 0 }], { Search: 5, Podcast: 3 });
  assert.equal(merged.find((c) => c.channel === 'Search').surveyCount, 5);
  assert.equal(merged.find((c) => c.channel === 'Podcast').surveyCount, 3);
});

test('csv: calibrated export contains verdicts and can be re-parsed', () => {
  const p = PRESETS.kora;
  const tagged = p.samples.map((s) => ({ ...s, channel: classify(s.text).channel }));
  const res = reconcile({ ...p, surveyResponses: tagged });
  const csv = exportCalibratedCsv(res);
  const rows = parseCsv(csv);
  assert.equal(rows.length, res.rows.length + 1);
  assert.ok(rows[0].includes('halo_multiplier'));
  assert.ok(rows[0].includes('verdict'));
  assert.ok(csv.includes('Reallocate'));
  assert.ok(exportChannelCsv(p.channels).startsWith('channel,spend,click_orders'));
});

test('readout: plain-English summary mentions brand, dark social and verdict sections', () => {
  const p = PRESETS.tidebreak;
  const res = reconcile({ ...p });
  const txt = executiveReadout(res, { brand: p.name, synthetic: true, money: (v) => formatMoney(v, 'AUD') });
  assert.match(txt, /Tidebreak Outdoor/);
  assert.match(txt, /synthetic demo data/);
  assert.match(txt, /Dark-social/);
  assert.match(txt, /\*Scale\*/);
  assert.match(txt, /\*Reallocate\*/);
  assert.match(txt, /A\$/);
});
