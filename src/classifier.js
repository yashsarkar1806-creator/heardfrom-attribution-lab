/**
 * HeardFrom — messy free-text HDYHAU classifier.
 *
 * Rule-based, deterministic and fully offline. Maps raw post-purchase
 * "How did you hear about us?" answers (English, Hinglish, Australian
 * colloquialisms) to canonical channels, with a confidence score and
 * multi-touch detection (discovery channel vs last-click capture channel).
 */

export const CHANNELS = Object.freeze([
  'Podcast',
  'Creator / YouTube',
  'Paid Social',
  'Dark Social / Messaging',
  'Word of Mouth',
  'Community / Reddit',
  'Search',
  'Retail / Offline',
  'PR / Press',
]);

export const UNCLASSIFIED = 'Unclassified';
export const ALL_LABELS = Object.freeze([...CHANNELS, UNCLASSIFIED]);

/** Channels that mostly capture demand that already exists (last click). */
export const CAPTURE_CHANNELS = Object.freeze(['Search', 'Paid Social']);
/** Channels that mostly create demand and are invisible to click tracking. */
export const CREATION_CHANNELS = Object.freeze([
  'Podcast', 'Creator / YouTube', 'Dark Social / Messaging', 'Word of Mouth',
  'Community / Reddit', 'PR / Press', 'Retail / Offline',
]);

const W = (terms) => terms; // readability helper

// Weighted phrases. Longer / more specific phrases carry more weight.
const LEXICON = {
  'Podcast': W([
    ['podcast', 3], ['podcasts', 3], ['pod cast', 3], ['podcasts pe', 3], ['episode', 1.5],
    ['spotify', 1.2], ['listened to', 1.2], ['listen to', 1], ['suna', 0.8], ['sunta', 0.8],
    ['sunti', 0.8], ['sunke', 0.8], ['host mentioned', 1.5], ['ad read', 1.2], ['show', 0.6],
    ['shamani', 2.2], ['ranveer', 1.8], ['beerbiceps', 2.2], ['figuring out', 1.8],
    ['the daily aus', 1.8], ['hamish', 1.8], ['hamish and andy', 2.2], ['hamish & andy', 2.2],
    ['mamamia', 1.6], ['chat 10', 1.2], ['dr karl', 1.2], ['finn vs history', 1.5],
    ['audioboom', 1], ['apple podcasts', 3],
  ]),
  'Creator / YouTube': W([
    ['youtube', 3], ['youtuber', 3], ['you tube', 3], ['yt', 2.4], ['yt video', 3],
    ['youtube review', 3.2], ['youtube video', 3.2], ['creator', 2], ['influencer', 2],
    ['vlog', 2.2], ['vlogger', 2.2], ['unboxing', 1.8], ['review video', 2], ['haul', 1.4],
    ['content creator', 2.4], ['youtubers', 3], ['collab video', 1.5], ['channel', 0.8],
    ['gear review', 1.8], ['camp gear review', 2], ['reviewer', 1.6],
  ]),
  'Paid Social': W([
    ['ig ad', 3.2], ['insta ad', 3.2], ['instagram ad', 3.2], ['insta ads', 3.2], ['fb ad', 3.2],
    ['facebook ad', 3.2], ['meta ad', 3.2], ['meta ads', 3.2], ['ad on instagram', 3.2],
    ['ad on insta', 3.2], ['ad on fb', 3.2], ['ad on facebook', 3.2], ['instagram ads', 3.2],
    ['facebook ads', 3.2], ['tiktok ad', 3.2], ['sponsored post', 2.8], ['sponsored', 2.2],
    ['promoted post', 2.6], ['paid ad', 2.4], ['paid ads', 2.4], ['advertisement', 1.8],
    ['advert', 1.6], ['retargeting', 2.2], ['retargeted', 2.2], ['ad', 1.4], ['ads', 1.4],
    ['instagram', 1.2], ['insta', 1.2], ['ig', 1.2], ['facebook', 1.2], ['fb', 1.2],
    ['tiktok', 1.2], ['reel', 0.7], ['reels', 0.7], ['pinterest', 1.2],
  ]),
  'Dark Social / Messaging': W([
    ['whatsapp', 3.4], ['whats app', 3.4], ['watsapp', 3.2], ['whatsap', 3.2], ['wa group', 3],
    ['telegram', 3], ['imessage', 3], ['i message', 3], ['messenger', 2.6], ['dm', 2.2],
    ['dmed', 2.4], ['dms', 2], ['direct message', 2.6], ['forwarded', 2.6], ['forward', 2.2],
    ['fwd', 2.2], ['group chat', 3], ['family group', 3], ['group', 1], ['chat', 0.8],
    ['shared link', 2.4], ['link shared', 2.4], ['sent me', 1.4], ['sent me a link', 2.6],
    ['bheja', 1.6], ['bheji', 1.6], ['bhej diya', 2], ['share kiya', 2], ['shared', 1],
    ['slack', 2.2], ['discord', 2], ['texted', 2], ['sms', 1.6],
  ]),
  'Word of Mouth': W([
    ['friend', 2.6], ['friends', 2.6], ['mate', 2.4], ['mates', 2.4], ['my mate', 2.8],
    ['dost', 2.6], ['yaar', 1.6], ['bhai', 1.4], ['behen', 1.6], ['sister', 2.4],
    ['brother', 2.4], ['mum', 2.2], ['mom', 2.2], ['dad', 2.2], ['cousin', 2.4],
    ['wife', 2.2], ['husband', 2.2], ['partner', 1.8], ['colleague', 2.4], ['coworker', 2.4],
    ['co worker', 2.4], ['office', 1], ['neighbour', 2.2], ['neighbor', 2.2],
    ['recommended', 2], ['recommend', 1.8], ['recommendation', 2], ['told me', 2.2],
    ['bataya', 2.2], ['btaya', 2.2], ['bola', 1.2], ['suggested', 1.6], ['gifted', 2.4],
    ['gift', 1.6], ['word of mouth', 3.2], ['wom', 2.4], ['referred', 2], ['referral', 2],
    ['family', 1.6], ['flatmate', 2.4], ['club', 1.8], ['someone had one', 1.6], ['lent me', 1.8], ['roommate', 2.4], ['housemate', 2.4],
    ['gym buddy', 2.4], ['dermat', 1.4], ['dermatologist', 1.6], ['hairdresser', 1.8],
  ]),
  'Community / Reddit': W([
    ['reddit', 3.4], ['subreddit', 3.4], ['thread', 1.4], ['forum', 2.2], ['forums', 2.2],
    ['whirlpool', 2.4], ['quora', 2], ['community', 1.2], ['facebook group', 2.4],
    ['fb group', 2.4], ['indianskincareaddicts', 3.4], ['aussie', 0.3], ['bushwalkers', 1.6],
  ]),
  'Search': W([
    ['google', 2.8], ['googled', 3], ['googling', 3], ['google search', 3.2], ['search', 2.4],
    ['searched', 2.6], ['searching', 2.4], ['bing', 2.4], ['looked it up', 2.4],
    ['looked up', 2.2], ['browser', 1], ['internet search', 3], ['online search', 3],
    ['amazon', 1.8], ['flipkart', 1.8], ['nykaa search', 1.5],
  ]),
  'Retail / Offline': W([
    ['store', 2.4], ['shop', 1.8], ['in store', 2.8], ['instore', 2.8], ['retail', 2.4],
    ['mall', 2.2], ['shelf', 2], ['chemist', 2.4], ['pharmacy', 2.4], ['nykaa store', 2.8],
    ['sephora', 2.4], ['shoppers stop', 2.4], ['dukaan', 2.4], ['dukan', 2.4],
    ['bunnings', 2.8], ['anaconda', 2.6], ['kathmandu', 2.4], ['bcf', 2.2], ['snowys', 2],
    ['expo', 2.2], ['market stall', 2.6], ['popup', 2], ['pop up', 2],
    ['event', 1.4], ['exhibition', 2], ['saw it in', 1.6], ['walked past', 2],
  ]),
  'PR / Press': W([
    ['news', 2], ['newspaper', 2.6], ['article', 2.4], ['magazine', 2.6], ['press', 2.4],
    ['blog', 1.8], ['featured', 1.6], ['feature', 1.2], ['vogue', 2.2], ['elle', 2],
    ['gq', 1.6], ['cosmopolitan', 2], ['broadsheet', 1.8], ['the guardian', 2.2],
    ['abc', 1], ['review in', 1.6], ['times of india', 2.4], ['hindustan times', 2.4],
    ['femina', 2], ['newsletter', 1.6], ['buzzfeed', 1.8], ['media', 1],
  ]),
};

const NULL_ANSWERS = new Set([
  '', 'na', 'n a', 'none', 'nil', 'no', 'nope', 'idk', 'dont know', 'do not know', "don't know",
  'dont remember', 'do not remember', 'not sure', 'no idea', 'cant remember', 'cannot remember',
  'pata nahi', 'pta nahi', 'yaad nahi', 'other', 'others', '-', '.', '?', 'x', 'dunno',
]);

/** Normalise free text: lowercase, strip punctuation (keeps r/ and &), collapse spaces. */
export function normalizeText(text) {
  if (text === null || text === undefined) return '';
  let s = String(text).toLowerCase();
  s = s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  s = s.replace(/[’'`]/g, '');
  s = s.replace(/r\/(?=[a-z0-9_])/g, ' r/');
  s = s.replace(/[^a-z0-9/&+ ]+/g, ' ');
  s = s.replace(/(^|[^a-z0-9])\/+/g, '$1').replace(/\/+(?![a-z0-9])/g, '');
  s = s.replace(/\s+/g, ' ').trim();
  return s;
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const COMPILED = Object.entries(LEXICON).map(([channel, terms]) => ({
  channel,
  terms: terms
    .filter(([, w]) => w > 0)
    .map(([phrase, weight]) => ({
      phrase,
      weight,
      re: new RegExp(`(^| )${escapeRe(phrase)}(?= |$)`, 'g'),
    }))
    .sort((a, b) => b.phrase.length - a.phrase.length),
}));

// Temporal connectors that separate touches in a journey.
const CONNECTOR_RE = /\b(then|and then|later|after that|afterwards|after|followed by|before|phir|fir|uske baad|ke baad|and finally|finally)\b/g;

function scoreSegment(segment) {
  const padded = ` ${segment} `;
  const scores = {};
  const hits = {};
  const claimed = []; // spans already matched by longer phrases
  for (const { channel, terms } of COMPILED) {
    for (const { phrase, weight, re } of terms) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(padded)) !== null) {
        const start = m.index + m[1].length;
        const end = start + phrase.length;
        const overlap = claimed.some(([s, e]) => start < e && end > s);
        if (overlap) continue;
        claimed.push([start, end]);
        scores[channel] = (scores[channel] || 0) + weight;
        (hits[channel] ||= []).push({ phrase, start });
        if (m[0].length === 0) re.lastIndex++;
      }
    }
  }
  // "r/<sub>" is a strong reddit signal
  const subMatches = [...padded.matchAll(/ r\/[a-z0-9_]+/g)];
  if (subMatches.length) {
    scores['Community / Reddit'] = (scores['Community / Reddit'] || 0) + 3.4 * subMatches.length;
    (hits['Community / Reddit'] ||= []).push({ phrase: subMatches[0][0].trim(), start: subMatches[0].index });
  }
  // A "reel shared on whatsapp" is dark social delivery; the reel is context, not paid social.
  if (scores['Dark Social / Messaging'] && hits['Paid Social']) {
    const onlyWeakSocial = hits['Paid Social'].every((h) => ['reel', 'reels', 'instagram', 'insta', 'ig', 'facebook', 'fb'].includes(h.phrase));
    if (onlyWeakSocial) {
      scores['Dark Social / Messaging'] += scores['Paid Social'] * 0.5;
      delete scores['Paid Social'];
    }
  }
  // "facebook group" is a community, not paid social.
  if (/\b(facebook|fb) group\b/.test(padded)) {
    delete scores['Paid Social'];
  }
  if (/\b(facebook|fb) group\b/.test(padded) && scores['Dark Social / Messaging']) {
    scores['Community / Reddit'] = (scores['Community / Reddit'] || 0) + scores['Dark Social / Messaging'];
    delete scores['Dark Social / Messaging'];
  }
  return { scores, hits };
}

function rankScores(scores) {
  const entries = Object.entries(scores).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return entries;
}

function confidenceFrom(entries) {
  if (!entries.length) return 0;
  const total = entries.reduce((s, [, v]) => s + v, 0);
  const [top] = entries;
  const share = top[1] / total;
  const strength = Math.min(1, top[1] / 3);
  const c = 0.35 + 0.4 * share + 0.22 * strength;
  return Math.round(Math.min(0.98, Math.max(0.3, c)) * 100) / 100;
}

function splitTouches(norm) {
  const parts = [];
  let last = 0;
  CONNECTOR_RE.lastIndex = 0;
  let m;
  while ((m = CONNECTOR_RE.exec(norm)) !== null) {
    parts.push(norm.slice(last, m.index).trim());
    last = m.index + m[0].length;
  }
  parts.push(norm.slice(last).trim());
  return parts.filter(Boolean);
}

/**
 * Classify a single free-text HDYHAU answer.
 * @param {string} text
 * @returns {{text:string, normalized:string, channel:string, confidence:number,
 *   scores:Object, matched:string[], multiTouch:boolean, discoveryChannel:string,
 *   lastTouchChannel:string, touches:Array<{text:string, channel:string}>, reason:string}}
 */
export function classify(text) {
  const raw = text === null || text === undefined ? '' : String(text);
  const normalized = normalizeText(raw);
  const base = {
    text: raw,
    normalized,
    channel: UNCLASSIFIED,
    confidence: 0,
    scores: {},
    matched: [],
    multiTouch: false,
    discoveryChannel: UNCLASSIFIED,
    lastTouchChannel: UNCLASSIFIED,
    touches: [],
    reason: '',
  };
  const defillered = normalized.replace(/\b(mate|bro|yaar|bhai|sorry|really|honestly)\b/g, ' ').replace(/\s+/g, ' ').trim();
  if (NULL_ANSWERS.has(normalized) || NULL_ANSWERS.has(defillered) || normalized.length < 2) {
    return { ...base, reason: 'Empty or non-informative answer' };
  }

  const { scores, hits } = scoreSegment(normalized);
  const ranked = rankScores(scores);
  if (!ranked.length) {
    return { ...base, confidence: 0.1, reason: 'No channel keywords matched' };
  }

  // Touch splitting for multi-touch journeys.
  const segments = splitTouches(normalized);
  const touches = [];
  for (const seg of segments) {
    const r = rankScores(scoreSegment(seg).scores);
    if (r.length) touches.push({ text: seg, channel: r[0][0] });
  }
  const distinctTouch = [];
  for (const t of touches) if (!distinctTouch.includes(t.channel)) distinctTouch.push(t.channel);

  // Without connectors, detect multi-touch if a creation channel and a capture channel both score.
  const creationHits = ranked.filter(([c]) => CREATION_CHANNELS.includes(c));
  const captureHits = ranked.filter(([c]) => CAPTURE_CHANNELS.includes(c) && c === 'Search');

  let discovery = ranked[0][0];
  let lastTouch = ranked[0][0];
  let multiTouch = false;

  if (distinctTouch.length >= 2) {
    multiTouch = true;
    discovery = touches[0].channel;
    lastTouch = touches[touches.length - 1].channel;
  } else if (creationHits.length && captureHits.length) {
    multiTouch = true;
    // Discovery = strongest creation channel; last touch = search (demand capture).
    discovery = creationHits[0][0];
    lastTouch = 'Search';
  }

  // Overall label: for multi-touch, attribute to the discovery channel (what HDYHAU asks about).
  const channel = multiTouch ? discovery : ranked[0][0];
  const matched = Object.values(hits).flat().sort((a, b) => a.start - b.start).map((h) => h.phrase);
  let confidence = confidenceFrom(ranked);
  if (multiTouch) confidence = Math.round(Math.max(0.45, confidence - 0.05) * 100) / 100;

  const reason = multiTouch
    ? `Multi-touch journey: discovered via ${discovery}, converted via ${lastTouch}`
    : `Matched: ${[...new Set(matched)].join(', ')}`;

  return {
    ...base,
    channel,
    confidence,
    scores: Object.fromEntries(ranked.map(([c, v]) => [c, Math.round(v * 100) / 100])),
    matched: [...new Set(matched)],
    multiTouch,
    discoveryChannel: discovery,
    lastTouchChannel: lastTouch,
    touches,
    reason,
  };
}

/**
 * Classify many answers (array of strings or objects with a text field).
 * @returns {{results:Array, counts:Object<string, number>, total:number, classified:number,
 *   unclassifiedShare:number, multiTouchShare:number, discoveryCounts:Object, lastTouchCounts:Object}}
 */
export function classifyBatch(items, textKey = 'text') {
  const list = Array.isArray(items) ? items : String(items ?? '').split(/\r?\n/);
  const results = list
    .map((it) => (typeof it === 'string' ? { text: it } : { ...it, text: it?.[textKey] ?? it?.answer ?? '' }))
    .filter((it) => String(it.text).trim() !== '')
    .map((it) => ({ ...it, ...classify(it.text), text: it.text }));
  const counts = Object.fromEntries(ALL_LABELS.map((c) => [c, 0]));
  const discoveryCounts = Object.fromEntries(ALL_LABELS.map((c) => [c, 0]));
  const lastTouchCounts = Object.fromEntries(ALL_LABELS.map((c) => [c, 0]));
  let multi = 0;
  for (const r of results) {
    const w = Number.isFinite(Number(r.weight)) && Number(r.weight) > 0 ? Number(r.weight) : 1;
    counts[r.channel] += w;
    discoveryCounts[r.discoveryChannel] += w;
    lastTouchCounts[r.lastTouchChannel] += w;
    if (r.multiTouch) multi++;
  }
  const total = results.length;
  const unclassified = results.filter((r) => r.channel === UNCLASSIFIED).length;
  return {
    results,
    counts,
    total,
    classified: total - unclassified,
    unclassifiedShare: total ? unclassified / total : 0,
    multiTouchShare: total ? multi / total : 0,
    discoveryCounts,
    lastTouchCounts,
  };
}

/** Candidate labels / hypothesis hints for the optional zero-shot model. */
export const ZERO_SHOT_LABELS = Object.freeze({
  'a podcast': 'Podcast',
  'a youtube video or online creator': 'Creator / YouTube',
  'an advertisement on instagram or facebook': 'Paid Social',
  'a message shared on whatsapp or a chat': 'Dark Social / Messaging',
  'a friend or family recommendation': 'Word of Mouth',
  'reddit or an online forum': 'Community / Reddit',
  'a google search': 'Search',
  'a shop or physical store': 'Retail / Offline',
  'a news article or magazine': 'PR / Press',
});

/**
 * Merge an optional zero-shot model result into a rule result.
 * The model only steps in when rules return Unclassified or low confidence (< threshold).
 */
export function mergeModelResult(ruleResult, modelResult, threshold = 0.6) {
  if (!ruleResult) return ruleResult;
  const needsHelp = ruleResult.channel === UNCLASSIFIED || ruleResult.confidence < threshold;
  if (!needsHelp || !modelResult || !modelResult.channel || modelResult.channel === UNCLASSIFIED) {
    return { ...ruleResult, source: 'rules' };
  }
  const score = Number(modelResult.score) || 0;
  if (score < 0.45) return { ...ruleResult, source: 'rules' };
  const ch = modelResult.channel;
  return {
    ...ruleResult,
    channel: ch,
    confidence: Math.round(Math.min(0.9, score) * 100) / 100,
    discoveryChannel: ruleResult.multiTouch ? ruleResult.discoveryChannel : ch,
    lastTouchChannel: ruleResult.multiTouch ? ruleResult.lastTouchChannel : ch,
    source: 'model',
    reason: `Rules unsure; on-device zero-shot model suggested ${ch}`,
  };
}
