import test from 'node:test';
import assert from 'node:assert/strict';
import { auditSurvey, generateSnippet, PLACEMENTS } from '../src/survey-audit.js';
import { PRESETS } from '../src/presets.js';

const good = { responseRate: 0.45, randomisedOrder: true, otherShare: 0.05, newCustomerOnly: true, placement: 'thank_you_page', openTextOption: true, includesDarkSocialOptions: true };

test('survey audit: ideal design scores 100 (grade A)', () => {
  const a = auditSurvey(good);
  assert.equal(a.score, 100);
  assert.equal(a.grade, 'A');
  assert.equal(a.fixes.length, 0);
});

test('survey audit: score always within 0-100', () => {
  const worst = auditSurvey({ responseRate: 0.05, randomisedOrder: false, otherShare: 0.6, newCustomerOnly: false, placement: 'on_site_popup', required: true, responses: 20 });
  assert.ok(worst.score >= 0 && worst.score <= 100);
  assert.ok(worst.score < 40);
  assert.equal(worst.grade, 'F');
});

test('survey audit: fixed option order is penalised for primacy bias', () => {
  const a = auditSurvey({ ...good, randomisedOrder: false });
  assert.ok(a.score < 100);
  assert.ok(a.fixes.some((f) => f.id === 'randomisation' && /Randomise/.test(f.fix)));
});

test('survey audit: fixes are ranked by potential score gain', () => {
  const a = auditSurvey(PRESETS.kora.surveyDesign);
  assert.ok(a.fixes.length >= 3);
  for (let i = 1; i < a.fixes.length; i++) assert.ok(a.fixes[i - 1].gain >= a.fixes[i].gain);
  assert.equal(a.fixes[0].id, 'randomisation');
});

test('survey audit: accepts percentages as well as fractions', () => {
  assert.equal(auditSurvey({ ...good, responseRate: 45, otherShare: 5 }).score, auditSurvey(good).score);
});

test('survey audit: delayed placement scores lower than thank-you page', () => {
  assert.ok(auditSurvey({ ...good, placement: 'delayed_email' }).score < auditSurvey(good).score);
  assert.ok(PLACEMENTS.thank_you_page.score > PLACEMENTS.post_purchase_email.score);
});

test('survey audit: presets produce sensible scores', () => {
  assert.ok(auditSurvey(PRESETS.kora.surveyDesign).score < auditSurvey(PRESETS.tidebreak.surveyDesign).score);
});

test('snippet: includes survey markup, randomisation and GA4 dataLayer events', () => {
  const s = generateSnippet({ brand: 'Kora Rituals', platform: 'shopify' });
  assert.match(s, /How did you hear about us\?/);
  assert.match(s, /dataLayer\.push\(\{\s*event: 'hdyhau_response'/);
  assert.match(s, /hdyhau_survey_view/);
  assert.match(s, /var RANDOMISE = true;/);
  assert.match(s, /Shopify\.checkout/);
  assert.match(s, /WhatsApp \/ Telegram \/ DM share/);
  assert.match(generateSnippet({ randomise: false }), /var RANDOMISE = false;/);
  assert.match(generateSnippet({ platform: 'generic' }), /HF_ORDER_ID/);
});

test('snippet: embedded script parses without syntax errors', () => {
  const s = generateSnippet({});
  const js = s.match(/<script>([\s\S]*?)<\/script>/)[1];
  assert.doesNotThrow(() => new Function(js));
});

test('snippet: escapes HTML in custom options', () => {
  const s = generateSnippet({ options: ['<img src=x onerror=alert(1)>', 'Other'] });
  assert.ok(!s.includes('<img src=x'));
  assert.match(s, /&lt;img/);
});
