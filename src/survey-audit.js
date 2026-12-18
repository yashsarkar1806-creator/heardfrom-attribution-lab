/**
 * HeardFrom — post-purchase survey design & bias checker, plus a copy-pasteable
 * checkout survey snippet that pushes a GA4-style dataLayer event.
 */

const num = (v, d = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
};
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export const PLACEMENTS = Object.freeze({
  thank_you_page: { label: 'Order confirmation / thank-you page', score: 1 },
  order_status_page: { label: 'Order status page', score: 0.8 },
  post_purchase_email: { label: 'Post-purchase email (within 3 days)', score: 0.6 },
  delayed_email: { label: 'Delayed email / SMS (after 7+ days)', score: 0.35 },
  on_site_popup: { label: 'On-site popup before purchase', score: 0.3 },
});

export const DEFAULT_OPTIONS = Object.freeze([
  'Instagram / Facebook ad',
  'Google search',
  'YouTube or a creator',
  'Podcast',
  'Friend or family (word of mouth)',
  'WhatsApp / Telegram / DM share',
  'Reddit or online community',
  'Saw it in a store',
  'News article / magazine',
  'Other (please tell us)',
]);

/**
 * Audit a survey design.
 * @param {Object} d
 * @param {number} d.responseRate 0-1 (or 0-100)
 * @param {boolean} d.randomisedOrder options shuffled per respondent
 * @param {number} d.otherShare share of responses that chose "Other" (0-1)
 * @param {boolean} d.newCustomerOnly survey limited to / analysed for new customers
 * @param {string} d.placement key of PLACEMENTS
 * @param {boolean} [d.openTextOption] free-text follow-up enabled
 * @param {boolean} [d.includesDarkSocialOptions] explicit podcast/WhatsApp/community options
 * @param {boolean} [d.required] answering forced
 * @param {number} [d.responses] number of responses collected
 * @returns {{score:number, grade:string, checks:Array, fixes:Array}}
 */
export function auditSurvey(d = {}) {
  let rr = num(d.responseRate);
  if (rr > 1) rr /= 100;
  rr = clamp(rr, 0, 1);
  let other = num(d.otherShare);
  if (other > 1) other /= 100;
  other = clamp(other, 0, 1);
  const placement = PLACEMENTS[d.placement] ? d.placement : 'thank_you_page';
  const responses = d.responses === undefined ? null : Math.max(0, num(d.responses));

  const checks = [];
  const add = (id, label, weight, ratio, status, detail, fix) => {
    const earned = Math.round(weight * clamp(ratio, 0, 1) * 10) / 10;
    checks.push({ id, label, weight, earned, status, detail, fix: earned < weight ? fix : null });
  };

  // Response rate (25)
  let rrRatio; let rrStatus; let rrDetail;
  if (rr >= 0.4) { rrRatio = 1; rrStatus = 'good'; rrDetail = `${pct(rr)} response rate is strong.`; }
  else if (rr >= 0.25) { rrRatio = 0.72; rrStatus = 'warn'; rrDetail = `${pct(rr)} is usable, but non-response bias is possible.`; }
  else if (rr >= 0.15) { rrRatio = 0.4; rrStatus = 'warn'; rrDetail = `${pct(rr)} is low; respondents may differ from non-respondents.`; }
  else { rrRatio = 0.1; rrStatus = 'bad'; rrDetail = `${pct(rr)} is too low to trust channel shares.`; }
  add('response_rate', 'Response rate', 25, rrRatio, rrStatus, rrDetail,
    'Show the survey on the thank-you page, keep it to one question, and add a small incentive (e.g. early access) to lift completion.');

  // Randomisation / primacy bias (20)
  if (d.randomisedOrder) add('randomisation', 'Option order randomised', 20, 1, 'good', 'Options are shuffled, which limits primacy bias.', null);
  else add('randomisation', 'Option order randomised', 20, 0.25, 'bad', 'Options appear in a fixed order, so the first options get picked more often.',
    'Randomise option order per respondent and keep "Other" pinned last.');

  // Other share (15)
  let oRatio; let oStatus;
  if (other <= 0.1) { oRatio = 1; oStatus = 'good'; }
  else if (other <= 0.2) { oRatio = 0.6; oStatus = 'warn'; }
  else { oRatio = 0.2; oStatus = 'bad'; }
  add('other_share', '"Other" write-in share', 15, oRatio, oStatus, `${pct(other)} of answers are "Other".${other > 0.1 ? ' Options probably miss common discovery channels.' : ''}`,
    'Read the "Other" write-ins, classify them, and add the most common missing channels (often podcasts, WhatsApp shares or creators) as options.');

  // New-customer filtering (15)
  if (d.newCustomerOnly) add('new_customers', 'New-customer focus', 15, 1, 'good', 'Answers are limited to or analysed for first-time buyers, which matches acquisition.', null);
  else add('new_customers', 'New-customer focus', 15, 0.35, 'warn', 'Repeat buyers may answer about how they first discovered you long ago, or skip the question.',
    'Tag first-time vs repeat orders and report acquisition channels for new customers only.');

  // Placement (15)
  const pl = PLACEMENTS[placement];
  add('placement', 'Placement timing', 15, pl.score, pl.score >= 0.8 ? 'good' : pl.score >= 0.6 ? 'warn' : 'bad',
    `${pl.label}.`, 'Move the survey to the order confirmation page, while the discovery memory is fresh.');

  // Dark social coverage + open text (10)
  let cov = 0;
  if (d.includesDarkSocialOptions) cov += 0.6;
  if (d.openTextOption) cov += 0.4;
  add('coverage', 'Dark-social coverage & open text', 10, cov, cov >= 0.9 ? 'good' : cov >= 0.4 ? 'warn' : 'bad',
    `${d.includesDarkSocialOptions ? 'Includes' : 'Missing'} explicit podcast / messaging / community options; open-text follow-up ${d.openTextOption ? 'enabled' : 'disabled'}.`,
    'Add explicit options for podcasts, WhatsApp/DM shares and communities, and allow a free-text answer.');

  // Sample size bonus/penalty folded into response check? Keep separate informational check with 0 weight? Use small penalty.
  let score = checks.reduce((s, c) => s + c.earned, 0);
  if (d.required) {
    score -= 5;
    checks.push({ id: 'required', label: 'Forced answer', weight: 0, earned: -5, status: 'warn', detail: 'A required survey pushes rushed buyers to pick the first option.', fix: 'Make the survey optional or add a "Prefer not to say" choice.' });
  }
  if (responses !== null && responses < 100) {
    score -= 5;
    checks.push({ id: 'sample_size', label: 'Sample size', weight: 0, earned: -5, status: 'warn', detail: `Only ${responses} responses; channel shares will have wide confidence intervals.`, fix: 'Pool several weeks of responses before reallocating budget.' });
  }
  score = Math.round(clamp(score, 0, 100));
  const grade = score >= 85 ? 'A' : score >= 70 ? 'B' : score >= 55 ? 'C' : score >= 40 ? 'D' : 'F';
  const fixes = checks
    .filter((c) => c.fix)
    .map((c) => ({ id: c.id, label: c.label, fix: c.fix, gain: Math.round((c.weight - c.earned) * 10) / 10, status: c.status }))
    .sort((a, b) => b.gain - a.gain);
  return { score, grade, checks, fixes };
}

function pct(x) {
  return `${Math.round(x * 1000) / 10}%`;
}

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * Generate a copy-pasteable checkout / thank-you page survey snippet.
 * Pushes `hdyhau_response` to window.dataLayer with channel, raw text, order id and new-customer flag.
 */
export function generateSnippet(opts = {}) {
  const brand = opts.brand || 'Your Brand';
  const question = opts.question || 'How did you hear about us?';
  const randomise = opts.randomise !== false;
  const options = Array.isArray(opts.options) && opts.options.length ? opts.options : DEFAULT_OPTIONS;
  const platform = opts.platform === 'shopify' || !opts.platform ? 'shopify' : 'generic';
  const orderExpr = platform === 'shopify'
    ? "(window.Shopify && Shopify.checkout && (Shopify.checkout.order_id || Shopify.checkout.token)) || (window.location.pathname.match(/orders\\/([^/?]+)/) || [])[1] || null"
    : "window.HF_ORDER_ID || new URLSearchParams(location.search).get('order_id') || null";
  const newExpr = platform === 'shopify'
    ? "(window.Shopify && Shopify.checkout && typeof Shopify.checkout.customer_orders_count !== 'undefined') ? Number(Shopify.checkout.customer_orders_count) <= 1 : null"
    : "typeof window.HF_IS_NEW_CUSTOMER === 'boolean' ? window.HF_IS_NEW_CUSTOMER : null";
  const optionHtml = options.map((o) => `        <label class="hf-opt"><input type="radio" name="hf_hdyhau" value="${escapeHtml(o)}"> ${escapeHtml(o)}</label>`).join('\n');

  return `<!-- HeardFrom post-purchase survey snippet for ${escapeHtml(brand)} (${platform === 'shopify' ? 'Shopify order status / thank-you page' : 'generic checkout confirmation'}) -->
<div id="hf-hdyhau" class="hf-survey" hidden>
  <p class="hf-q">${escapeHtml(question)}</p>
  <div class="hf-options" id="hf-options">
${optionHtml}
  </div>
  <input type="text" id="hf-other" maxlength="140" placeholder="Tell us more (optional)" aria-label="Tell us more">
  <button type="button" id="hf-submit">Submit</button>
  <p id="hf-thanks" hidden>Thanks! This helps us find more people like you.</p>
</div>
<style>
  .hf-survey{border:1px solid #d9d3c7;border-radius:10px;padding:16px;max-width:520px;font-family:inherit;background:#fff}
  .hf-q{font-weight:600;margin:0 0 10px}
  .hf-opt{display:block;padding:6px 0;cursor:pointer}
  #hf-other{width:100%;margin:8px 0;padding:8px;box-sizing:border-box}
  #hf-submit{padding:8px 16px;cursor:pointer}
</style>
<script>
(function () {
  var RANDOMISE = ${randomise ? 'true' : 'false'};
  var root = document.getElementById('hf-hdyhau');
  if (!root) return;
  var orderId = ${orderExpr};
  var key = 'hf_hdyhau_' + (orderId || 'anon');
  try { if (localStorage.getItem(key)) return; } catch (e) {}
  var box = document.getElementById('hf-options');
  if (RANDOMISE) {
    var items = Array.prototype.slice.call(box.children);
    var other = items.filter(function (el) { return /^other/i.test(el.textContent.trim()); });
    var rest = items.filter(function (el) { return other.indexOf(el) === -1; });
    for (var i = rest.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = rest[i]; rest[i] = rest[j]; rest[j] = t; }
    rest.concat(other).forEach(function (el) { box.appendChild(el); });
  }
  root.hidden = false;
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({ event: 'hdyhau_survey_view', survey_placement: 'thank_you_page', order_id: orderId });
  document.getElementById('hf-submit').addEventListener('click', function () {
    var picked = root.querySelector('input[name="hf_hdyhau"]:checked');
    var text = document.getElementById('hf-other').value.trim();
    if (!picked && !text) return;
    var isNew = ${newExpr};
    window.dataLayer.push({
      event: 'hdyhau_response',
      hdyhau_answer: picked ? picked.value : 'Other (please tell us)',
      hdyhau_free_text: text,
      order_id: orderId,
      is_new_customer: isNew,
      option_order_randomised: RANDOMISE
    });
    try { localStorage.setItem(key, '1'); } catch (e) {}
    box.hidden = true;
    document.getElementById('hf-other').hidden = true;
    document.getElementById('hf-submit').hidden = true;
    document.getElementById('hf-thanks').hidden = false;
  });
})();
</script>`;
}
