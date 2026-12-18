/**
 * Pilot-request lead scoring for the HeardFrom landing page (pure function, testable).
 * Leads are scored locally only; nothing is transmitted.
 */

const SIZE_POINTS = { '<1k': 5, '1k-5k': 15, '5k-20k': 25, '20k+': 25 };
const ROLE_POINTS = { founder: 20, growth: 20, performance: 18, analytics: 15, agency: 12, other: 5 };
const SPEND_POINTS = { '<2L': 5, '2L-10L': 15, '10L+': 22, '<5k': 5, '5k-25k': 15, '25k+': 22 };

export function scoreLead(lead = {}) {
  let score = 0;
  const reasons = [];
  const role = ROLE_POINTS[lead.role] ?? 5;
  score += role;
  if (role >= 18) reasons.push('Decision-maker in growth/marketing');
  const size = SIZE_POINTS[lead.orders] ?? 0;
  score += size;
  if (size >= 15) reasons.push('Enough monthly orders for reliable survey reads');
  const spend = SPEND_POINTS[lead.spend] ?? 0;
  score += spend;
  if (spend >= 15) reasons.push('Meaningful paid media budget to reallocate');
  if (lead.hasSurvey === 'yes') { score += 15; reasons.push('Already runs a post-purchase survey'); }
  else if (lead.hasSurvey === 'planned') { score += 8; reasons.push('Planning a post-purchase survey'); }
  const dark = Array.isArray(lead.darkChannels) ? lead.darkChannels.length : 0;
  if (dark >= 2) { score += 13; reasons.push('Invests in 2+ hard-to-track channels'); }
  else if (dark === 1) { score += 7; reasons.push('Invests in a hard-to-track channel'); }
  if (lead.market === 'india' || lead.market === 'australia') score += 5;
  if (lead.email && /@/.test(lead.email) && !/@(gmail|yahoo|hotmail|outlook)\./i.test(lead.email)) { score += 5; reasons.push('Work email'); }
  score = Math.max(0, Math.min(100, score));
  const tier = score >= 70 ? 'Hot' : score >= 45 ? 'Warm' : 'Nurture';
  const nextStep = tier === 'Hot'
    ? 'Book a 30-minute calibration session this week using last month\'s orders.'
    : tier === 'Warm'
      ? 'Send the survey snippet and a sample calibration, then follow up in 5 days.'
      : 'Add to the monthly attribution newsletter and share the free lab.';
  return { score, tier, reasons, nextStep };
}

export function headlineVariant(search = '') {
  const v = (new URLSearchParams(search).get('v') || '').toLowerCase();
  return v === 'b' ? 'b' : 'a';
}
