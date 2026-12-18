/**
 * HeardFrom — synthetic demo presets.
 *
 * ALL DATA IN THIS FILE IS SYNTHETIC AND FICTIONAL. Kora Rituals and Tidebreak
 * Outdoor are invented brands; the numbers, survey answers and margins are made
 * up for demonstration and do not describe any real company.
 */

export const SYNTHETIC_NOTICE =
  'Synthetic demo data: Kora Rituals and Tidebreak Outdoor are fictional brands with made-up numbers.';

const rows = (list) => list.map(([id, text, segment, aovTier, orderValue]) => ({ id, text, segment, aovTier, orderValue }));

export const KORA_RITUALS = {
  id: 'kora',
  name: 'Kora Rituals',
  synthetic: true,
  label: 'SYNTHETIC · Fictional Indian DTC skincare & haircare brand',
  market: 'India',
  currency: 'INR',
  currencySymbol: '₹',
  locale: 'en-IN',
  monthlyNewOrders: 1850,
  surveyResponses: 629,
  responseRate: 0.34,
  aov: 1450,
  contributionMargin: 0.62,
  targetCac: 520,
  channels: [
    // channel, spend, clickOrders, clickRevenue, surveyCount
    { channel: 'Paid Social', spend: 620000, clickOrders: 790, clickRevenue: 1145500, surveyCount: 118 },
    { channel: 'Search', spend: 310000, clickOrders: 640, clickRevenue: 928000, surveyCount: 74 },
    { channel: 'Creator / YouTube', spend: 180000, clickOrders: 95, clickRevenue: 137750, surveyCount: 82 },
    { channel: 'Podcast', spend: 140000, clickOrders: 22, clickRevenue: 31900, surveyCount: 71 },
    { channel: 'Dark Social / Messaging', spend: 0, clickOrders: 14, clickRevenue: 20300, surveyCount: 96 },
    { channel: 'Word of Mouth', spend: 0, clickOrders: 0, clickRevenue: null, surveyCount: 88 },
    { channel: 'Community / Reddit', spend: 0, clickOrders: 9, clickRevenue: 13050, surveyCount: 31 },
    { channel: 'Retail / Offline', spend: 60000, clickOrders: 0, clickRevenue: null, surveyCount: 27 },
    { channel: 'PR / Press', spend: 45000, clickOrders: 18, clickRevenue: 26100, surveyCount: 19 },
    { channel: 'Unclassified', spend: 0, clickOrders: 262, clickRevenue: 379900, surveyCount: 23 },
  ],
  segments: [
    { segment: 'New', orders: 1850, responses: 690 },
    { segment: 'Returning', orders: 2400, responses: 720 },
  ],
  aovTiers: [
    { tier: 'Low (< ₹1,000)', orders: 760, responses: 236 },
    { tier: 'Mid (₹1,000–2,000)', orders: 740, responses: 274 },
    { tier: 'High (> ₹2,000)', orders: 350, responses: 119 },
  ],
  samples: rows([
    ['K01', 'bro shared reel on whatsapp', 'New', 'Low', 799],
    ['K02', 'heard on Shamani podcast', 'New', 'Mid', 1499],
    ['K03', 'saw ig ad then googled', 'New', 'Mid', 1299],
    ['K04', 'friend gifted me one', 'New', 'High', 2499],
    ['K05', 'didi ne bataya, uski skin glow kar rahi thi', 'New', 'Mid', 1199],
    ['K06', 'Ranveer podcast mein suna tha', 'New', 'High', 2199],
    ['K07', 'Instagram pe ad aaya tha, coupon code ke saath', 'Returning', 'Low', 899],
    ['K08', 'r/IndianSkincareAddicts pe recommendation dekhi', 'New', 'Mid', 1599],
    ['K09', 'YouTube review dekha ek dermat ka', 'New', 'Mid', 1399],
    ['K10', 'cousin forwarded link on family group', 'New', 'Low', 699],
    ['K11', 'googled best sunscreen for oily skin', 'New', 'Mid', 1099],
    ['K12', 'Nykaa store mein dekha tha', 'New', 'Mid', 1299],
    ['K13', 'podcast suna tha phir google kiya', 'New', 'High', 2099],
    ['K14', 'flatmate uses it', 'Returning', 'Low', 849],
    ['K15', 'saw a reel on insta', 'New', 'Low', 799],
    ['K16', 'read about it in Vogue India', 'New', 'High', 2799],
    ['K17', 'office colleague recommended', 'New', 'Mid', 1499],
    ['K18', 'dont remember', 'Returning', 'Low', 649],
    ['K19', 'whatsapp status pe friend ne daala tha', 'New', 'Mid', 1199],
    ['K20', 'yt video - haircare routine', 'New', 'Mid', 1399],
    ['K21', 'reddit thread about niacinamide', 'New', 'Mid', 1299],
    ['K22', 'FB ad, then searched brand name', 'Returning', 'Mid', 1599],
    ['K23', 'mummy ke friend ne suggest kiya', 'New', 'High', 2299],
    ['K24', 'seen it somewhere online', 'New', 'Low', 749],
    ['K25', 'Telegram group for deals', 'New', 'Low', 699],
    ['K26', 'chemist shop wale ne bataya', 'New', 'Mid', 999],
  ]),
  surveyDesign: {
    responseRate: 0.34,
    randomisedOrder: false,
    otherShare: 0.21,
    newCustomerOnly: true,
    placement: 'thank_you_page',
    openTextOption: true,
    includesDarkSocialOptions: false,
    required: false,
  },
};

export const TIDEBREAK_OUTDOOR = {
  id: 'tidebreak',
  name: 'Tidebreak Outdoor',
  synthetic: true,
  label: 'SYNTHETIC · Fictional Australian DTC outdoor & camping gear brand',
  market: 'Australia',
  currency: 'AUD',
  currencySymbol: 'A$',
  locale: 'en-AU',
  monthlyNewOrders: 920,
  surveyResponses: 377,
  responseRate: 0.41,
  aov: 185,
  contributionMargin: 0.55,
  targetCac: 62,
  channels: [
    { channel: 'Paid Social', spend: 21000, clickOrders: 330, clickRevenue: 61050, surveyCount: 52 },
    { channel: 'Search', spend: 14500, clickOrders: 305, clickRevenue: 56425, surveyCount: 41 },
    { channel: 'Creator / YouTube', spend: 9000, clickOrders: 58, clickRevenue: 10730, surveyCount: 63 },
    { channel: 'Podcast', spend: 6500, clickOrders: 11, clickRevenue: 2035, surveyCount: 38 },
    { channel: 'Dark Social / Messaging', spend: 0, clickOrders: 6, clickRevenue: 1110, surveyCount: 44 },
    { channel: 'Word of Mouth', spend: 0, clickOrders: 0, clickRevenue: null, surveyCount: 57 },
    { channel: 'Community / Reddit', spend: 0, clickOrders: 14, clickRevenue: 2590, surveyCount: 33 },
    { channel: 'Retail / Offline', spend: 4000, clickOrders: 0, clickRevenue: null, surveyCount: 29 },
    { channel: 'PR / Press', spend: 1500, clickOrders: 9, clickRevenue: 1665, surveyCount: 8 },
    { channel: 'Unclassified', spend: 0, clickOrders: 187, clickRevenue: 34595, surveyCount: 12 },
  ],
  segments: [
    { segment: 'New', orders: 920, responses: 377 },
    { segment: 'Returning', orders: 1310, responses: 406 },
  ],
  aovTiers: [
    { tier: 'Low (< A$100)', orders: 330, responses: 119 },
    { tier: 'Mid (A$100–250)', orders: 390, responses: 168 },
    { tier: 'High (> A$250)', orders: 200, responses: 90 },
  ],
  samples: rows([
    ['T01', 'my mate told me about it at the pub', 'New', 'Mid', 179],
    ['T02', 'heard an ad on the Daily Aus podcast', 'New', 'Mid', 165],
    ['T03', 'youtube review, some bloke testing swags', 'New', 'High', 349],
    ['T04', 'reddit r/camping thread', 'New', 'Mid', 189],
    ['T05', 'saw it at Bunnings', 'New', 'Low', 79],
    ['T06', 'missus sent me the link on messenger', 'New', 'Mid', 149],
    ['T07', 'insta ad then googled it', 'Returning', 'Mid', 159],
    ['T08', 'Hamish & Andy mentioned a giveaway', 'New', 'Low', 95],
    ['T09', 'saw it in Anaconda but bought online', 'New', 'High', 289],
    ['T10', 'bushwalking club, someone had one', 'New', 'Mid', 199],
    ['T11', 'googled best camping chair australia', 'New', 'Mid', 139],
    ['T12', 'a youtuber did a gear review', 'New', 'High', 420],
    ['T13', 'group chat for our 4wd trip', 'New', 'Mid', 210],
    ['T14', 'no idea mate', 'Returning', 'Low', 59],
    ['T15', 'Whirlpool forums', 'New', 'Mid', 175],
    ['T16', 'facebook ad for the sale', 'Returning', 'Low', 89],
    ['T17', 'read a review in a camping magazine', 'New', 'Mid', 169],
    ['T18', 'brother-in-law lent me his, loved it', 'New', 'Mid', 185],
    ['T19', 'reddit then searched for discount code', 'New', 'Mid', 155],
    ['T20', 'podcast, cant remember which one', 'New', 'Mid', 145],
    ['T21', 'TikTok video from a vanlife creator', 'New', 'Low', 99],
    ['T22', 'work colleague recommended', 'New', 'High', 310],
    ['T23', 'saw your stall at the 4WD expo', 'New', 'Mid', 220],
    ['T24', 'Broadsheet article on weekend trips', 'New', 'High', 275],
    ['T25', 'mum bought it for me for chrissy', 'New', 'Mid', 160],
    ['T26', 'whatsapp group with the hiking crew', 'New', 'Mid', 190],
  ]),
  surveyDesign: {
    responseRate: 0.41,
    randomisedOrder: true,
    otherShare: 0.09,
    newCustomerOnly: true,
    placement: 'thank_you_page',
    openTextOption: true,
    includesDarkSocialOptions: true,
    required: false,
  },
};

export const PRESETS = Object.freeze({ kora: KORA_RITUALS, tidebreak: TIDEBREAK_OUTDOOR });

export function getPreset(id) {
  const p = PRESETS[id];
  if (!p) throw new Error(`Unknown preset: ${id}`);
  return structuredClone(p);
}

export function listPresets() {
  return Object.values(PRESETS).map((p) => ({ id: p.id, name: p.name, market: p.market, currency: p.currency, label: p.label }));
}

/** Format money in INR (Indian grouping) or AUD. */
export function formatMoney(value, currency = 'INR', opts = {}) {
  if (!Number.isFinite(value)) return '—';
  const digits = opts.digits ?? (currency === 'INR' ? 0 : Math.abs(value) < 1000 ? 2 : 0);
  try {
    if (currency === 'AUD') {
      const n = new Intl.NumberFormat('en-AU', { maximumFractionDigits: digits, minimumFractionDigits: opts.digits ?? 0 }).format(Math.abs(value));
      return `${value < 0 ? '-' : ''}A$${n}`;
    }
    return new Intl.NumberFormat('en-IN', {
      style: 'currency', currency, maximumFractionDigits: digits, minimumFractionDigits: opts.digits ?? 0,
    }).format(value);
  } catch {
    return `${currency} ${value.toFixed(digits)}`;
  }
}
