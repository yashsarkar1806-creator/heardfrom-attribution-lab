import test from 'node:test';
import assert from 'node:assert/strict';
import { classify, classifyBatch, normalizeText, mergeModelResult, CHANNELS, UNCLASSIFIED } from '../src/classifier.js';
import { PRESETS } from '../src/presets.js';

test('classifier: Hinglish WhatsApp reel share -> Dark Social / Messaging', () => {
  const r = classify('bro shared reel on whatsapp');
  assert.equal(r.channel, 'Dark Social / Messaging');
  assert.ok(r.confidence >= 0.7);
});

test('classifier: Indian podcast host -> Podcast', () => {
  assert.equal(classify('heard on Shamani podcast').channel, 'Podcast');
  assert.equal(classify('Ranveer podcast mein suna tha').channel, 'Podcast');
});

test('classifier: Hinglish word of mouth', () => {
  assert.equal(classify('didi ne bataya, uski skin glow kar rahi thi').channel, 'Word of Mouth');
  assert.equal(classify('mummy ke friend ne suggest kiya').channel, 'Word of Mouth');
});

test('classifier: Australian colloquialisms', () => {
  assert.equal(classify('my mate told me about it at the pub').channel, 'Word of Mouth');
  assert.equal(classify('saw it at Bunnings').channel, 'Retail / Offline');
  assert.equal(classify('Hamish & Andy mentioned a giveaway').channel, 'Podcast');
  assert.equal(classify('missus sent me the link on messenger').channel, 'Dark Social / Messaging');
});

test('classifier: Reddit and subreddit forms', () => {
  assert.equal(classify('reddit r/AusSkincare thread').channel, 'Community / Reddit');
  assert.equal(classify('r/IndianSkincareAddicts pe recommendation dekhi').channel, 'Community / Reddit');
  assert.equal(classify('facebook group for new mums').channel, 'Community / Reddit');
});

test('classifier: gift -> Word of Mouth', () => {
  assert.equal(classify('friend gifted me one').channel, 'Word of Mouth');
});

test('classifier: multi-touch "saw ig ad then googled" splits discovery vs last click', () => {
  const r = classify('saw ig ad then googled');
  assert.equal(r.multiTouch, true);
  assert.equal(r.discoveryChannel, 'Paid Social');
  assert.equal(r.lastTouchChannel, 'Search');
  assert.equal(r.channel, 'Paid Social');
});

test('classifier: Hinglish connector "phir" detects multi-touch', () => {
  const r = classify('podcast suna tha phir google kiya');
  assert.equal(r.multiTouch, true);
  assert.equal(r.discoveryChannel, 'Podcast');
  assert.equal(r.lastTouchChannel, 'Search');
});

test('classifier: reddit then searched', () => {
  const r = classify('reddit then searched for discount code');
  assert.equal(r.multiTouch, true);
  assert.equal(r.discoveryChannel, 'Community / Reddit');
  assert.equal(r.lastTouchChannel, 'Search');
});

test('classifier: single-touch answers are not multi-touch', () => {
  const r = classify('googled best sunscreen india');
  assert.equal(r.channel, 'Search');
  assert.equal(r.multiTouch, false);
  assert.equal(r.discoveryChannel, 'Search');
  assert.equal(r.lastTouchChannel, 'Search');
});

test('classifier: non-informative answers are Unclassified', () => {
  for (const t of ['', '   ', 'dont remember', "don't know", 'no idea mate', 'n/a', 'pata nahi', null, undefined]) {
    assert.equal(classify(t).channel, UNCLASSIFIED, `expected Unclassified for ${JSON.stringify(t)}`);
  }
  assert.equal(classify('seen it somewhere online').channel, UNCLASSIFIED);
});

test('classifier: remaining channels (YouTube, PR, paid social)', () => {
  assert.equal(classify('yt video - haircare routine').channel, 'Creator / YouTube');
  assert.equal(classify('read about it in Vogue India').channel, 'PR / Press');
  assert.equal(classify('Instagram pe ad aaya tha, coupon code ke saath').channel, 'Paid Social');
});

test('classifier: confidence is always between 0 and 1 and channel is a known label', () => {
  for (const p of Object.values(PRESETS)) {
    for (const s of p.samples) {
      const r = classify(s.text);
      assert.ok(r.confidence >= 0 && r.confidence <= 1);
      assert.ok([...CHANNELS, UNCLASSIFIED].includes(r.channel));
    }
  }
});

test('classifier: normalizeText handles case, punctuation and r/ subreddits', () => {
  assert.equal(normalizeText('  Reddit R/AusSkincare, THREAD!! '), 'reddit r/ausskincare thread');
  assert.equal(normalizeText("Don't know"), 'dont know');
});

test('classifier: batch counts and shares', () => {
  const b = classifyBatch(['heard on podcast', 'bro whatsapp', 'dont remember', '']);
  assert.equal(b.total, 3);
  assert.equal(b.counts.Podcast, 1);
  assert.equal(b.counts['Dark Social / Messaging'], 1);
  assert.equal(b.unclassifiedShare, 1 / 3);
  const lines = classifyBatch('my mate told me\nyoutube review');
  assert.equal(lines.total, 2);
});

test('classifier: model merge only overrides unsure rule results', () => {
  const sure = classify('heard on Shamani podcast');
  assert.equal(mergeModelResult(sure, { channel: 'Search', score: 0.9 }).channel, 'Podcast');
  const unsure = classify('seen it somewhere online');
  const merged = mergeModelResult(unsure, { channel: 'Creator / YouTube', score: 0.7 });
  assert.equal(merged.channel, 'Creator / YouTube');
  assert.equal(merged.source, 'model');
  assert.equal(mergeModelResult(unsure, { channel: 'Creator / YouTube', score: 0.2 }).channel, UNCLASSIFIED);
});
