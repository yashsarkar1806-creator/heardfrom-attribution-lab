# HeardFrom — Startup Brief

> **Fictional startup concept.** HeardFrom, Kora Rituals and Tidebreak Outdoor are invented for this portfolio project. All numbers in the demo are synthetic. Pricing, market sizing and unit economics below are planning assumptions, not measured results. Nothing here describes any real company Yash Sarkar has worked with.

- **Live landing page:** https://yashsarkar1806-creator.github.io/heardfrom-attribution-lab/
- **Live Calibration Lab:** https://yashsarkar1806-creator.github.io/heardfrom-attribution-lab/demo.html
- **Category:** Marketing measurement / attribution SaaS for DTC and tech growth teams
- **Markets:** India (₹ INR) and Australia (A$ AUD)

---

## 1. Problem

Click-based attribution (GA4, Meta Ads Manager, Google Ads) only sees trackable clicks and views. It systematically:

1. **Misses "dark social"** — discovery that happens in podcasts, YouTube creator videos, Reddit and forum threads, WhatsApp/Telegram forwards, DMs and word of mouth. These rarely carry a trackable link, so the later branded search or retargeting click gets the credit.
2. **Over-credits demand capture** — branded search and retargeting harvest demand created elsewhere, so last-click ROAS makes them look cheap and endlessly scalable.
3. **Pushes budget the wrong way** — teams cut podcasts, creators and community because "they don't convert", while scaling retargeting that mostly reaches people who were already going to buy.

Post-purchase **"How did you hear about us?" (HDYHAU)** surveys capture self-reported discovery, including dark social. But raw survey counts are noisy:

- **Partial response rates** (often 25–45%) mean counts must be scaled to all orders.
- **Non-response bias**: new vs returning buyers and low vs high AOV tiers respond at different rates.
- **Messy free text**: "bro shared reel on whatsapp", "podcast suna tha phir google kiya", "my mate told me at the pub".
- **Multi-touch journeys**: "saw ig ad then googled" names a discovery channel and a capture channel.
- **Survey design bias**: fixed option order (primacy bias), missing dark-social options, high "Other" share, surveys sent days later.

HeardFrom turns those noisy answers into calibrated, channel-level decisions.

## 2. Target customer (ICPs)

### India ICP
- **Who:** D2C skincare, haircare, nutrition, fashion and consumer-tech brands doing roughly 1,000–20,000 online orders a month, spending ₹2–30 lakh a month on Meta/Google, and increasingly on podcasts, creators and WhatsApp.
- **Buyer:** Founder or Head of Growth; performance marketing manager as champion.
- **Pain:** Meta/Google dashboards show rising CPMs; creator and podcast spends are justified by "brand" arguments without numbers; WhatsApp forwards and family recommendations never show up in GA4.
- **Stack:** Shopify / custom storefront, GA4, Meta, Google Ads, WhatsApp Business, often a post-purchase survey app or a Google Form.

### Australia ICP
- **Who:** D2C outdoor, apparel, beauty, wellness and subscription brands with roughly 500–10,000 orders a month, spending A$5k–100k a month on paid media, with podcast sponsorships and creator reviews common.
- **Buyer:** Growth/eCommerce manager or founder; sometimes an agency partner.
- **Pain:** Cookie and privacy changes reduce click tracking; retail/offline discovery (Bunnings, Anaconda, expos) is invisible online; leadership wants evidence before renewing podcast or creator deals.
- **Stack:** Shopify, GA4, Meta, Google Ads, Klaviyo, sometimes Northbeam or Triple Whale.

### Secondary
Agencies and fractional growth leads managing several DTC brands, who need a repeatable, explainable calibration they can put in client reports.

## 3. Positioning & competitive landscape

**Positioning statement:** *For DTC and tech growth teams whose customers discover them through podcasts, creators, communities and messages, HeardFrom is the post-purchase attribution layer that calibrates click reports with what customers say — so budget follows demand creation, not just the last click. Unlike dashboard-only attribution tools, HeardFrom is survey-first, explainable, and built for Indian and Australian buying behaviour (Hinglish and Aussie free text, INR and AUD).*

| Player | What it does well | Gap HeardFrom targets |
|---|---|---|
| **GA4** (Google) | Free, standard web analytics with data-driven attribution across tracked touchpoints | Cannot see untracked discovery; no survey input |
| **Fairing** | Post-purchase survey app for Shopify with response analytics and integrations | Focused on collecting and reporting survey answers; lighter on statistical calibration against click data and budget simulation |
| **KnoCommerce** | Post-purchase surveys, zero-party data, segmentation | Similar survey-first focus; HeardFrom emphasises reconciliation, confidence intervals and reallocation modelling |
| **Northbeam** | Multi-touch and modelled attribution, MMM-style views for larger brands | Click/impression-model centric, priced for bigger spenders |
| **Triple Whale** | Shopify-centric dashboard combining ads, store data and attribution, with survey features | Broad dashboard; HeardFrom is a focused calibration layer that can sit alongside it |

Competitor descriptions are high-level and based on public positioning; features and pricing change, so check each vendor's site.

**Differentiation**
- Survey-to-click reconciliation with Wilson 95% confidence intervals and segment non-response weighting.
- Free-text classifier tuned for Hinglish and Australian colloquialisms, with multi-touch splitting.
- Explainable verdicts (Scale / Hold / Reallocate / Audit) and a budget simulator with diminishing returns.
- Privacy-friendly: survey answers can be processed in the browser; the optional AI model runs on-device.
- Local pricing in INR and AUD.

## 4. Product architecture

The demo is a static, dependency-free ES-module app. A production product would keep the same analytical core and add data connectors.

```
Checkout / thank-you page survey  ─┐
Survey app export (CSV)          ─┼─► Free-text classifier ─► canonical channel + confidence + multi-touch split
                                   │
GA4 / Meta / Google Ads exports  ──► Channel table (spend, click orders, revenue)
                                   │
                                   ▼
                     Reconciliation engine
        response-rate scaling · Wilson 95% CI · segment weighting
        halo multiplier · click vs true CAC / ROAS · verdicts
                                   │
                 ┌─────────────────┼──────────────────┐
                 ▼                 ▼                  ▼
        Budget simulator   Survey bias audit   Executive readout / CSV
```

**Demo modules (`src/`)**
| Module | Responsibility |
|---|---|
| `classifier.js` | Rule-based free-text HDYHAU classifier (Hinglish, Aussie slang), confidence, multi-touch discovery vs last-click split, optional zero-shot merge |
| `reconciler.js` | Wilson intervals, response-rate scaling, segment weights, halo multiplier, CAC/ROAS views, verdicts, budget simulator |
| `survey-audit.js` | 0–100 survey quality score, ranked fixes, checkout snippet with GA4 `dataLayer` events |
| `presets.js` | Synthetic Kora Rituals (INR) and Tidebreak Outdoor (AUD) presets |
| `csv.js` | RFC-4180 CSV parser/exporter and plain-English readout |

**Production additions (roadmap):** Shopify app + thank-you page extension, GA4 / Meta / Google Ads connectors, scheduled monthly calibration, saved channel taxonomies per brand, geo-holdout test planner, fine-tuned multilingual classifier for Hindi/Hinglish.

## 5. Go-to-market plan

1. **Founder-led content (months 0–3):** publish "dark social halo" teardowns using synthetic and anonymised examples; free survey snippet and bias audit as lead magnets; LinkedIn and Reddit posts aimed at D2C operators in India and Australia.
2. **Free Calibration Lab (ongoing):** the in-browser lab is the product demo. Growth teams upload their own CSVs without sign-up; CTA to a pilot.
3. **Design-partner pilots (months 2–6):** 10–15 brands (split India/Australia) run a one-month calibration; capture before/after budget decisions and case studies (with permission).
4. **Shopify distribution (months 4–9):** list a thank-you-page survey extension; integrate with survey exports brands already have.
5. **Agency partners (months 6–12):** white-label readouts for agencies managing multiple DTC brands.
6. **Community & podcasts (ongoing):** sponsor or guest on D2C/growth podcasts in both markets — fitting, since podcasts are a channel the product helps measure.

## 6. Pricing (concept)

| Tier | India (INR / month) | Australia (AUD / month) | Includes |
|---|---|---|---|
| **Starter** | ₹4,999 | A$89 | 1 store, monthly calibration, free-text classifier, halo report, checkout snippet |
| **Growth** | ₹14,999 | A$249 | + segment weighting, budget simulator, Slack/exec readouts, survey bias audit |
| **Scale** | ₹39,999 | A$649 | + up to 5 stores, holdout test planning support, custom taxonomy, priority onboarding |

Annual plans at ~2 months free. Prices are illustrative concept pricing.

## 7. Key metrics & unit economics (assumptions)

**North-star metric:** number of budget decisions per month informed by a HeardFrom calibration.

**Funnel metrics:** lab sessions → CSV uploads → pilot requests → paid conversions; pilot-to-paid rate; activation = first calibrated readout within 7 days.

**Retention metrics:** monthly logo churn, net revenue retention, surveys analysed per account per month.

**Illustrative unit economics (assumptions, not results):**

| Assumption | India | Australia |
|---|---|---|
| Blended ARPA / month (mix of tiers) | ₹12,000 | A$220 |
| Gross margin | 85% | 85% |
| Monthly logo churn | 4% | 3% |
| Expected lifetime (1 / churn) | 25 months | 33 months |
| LTV (ARPA × margin × lifetime) | ≈ ₹2.55 lakh | ≈ A$6,170 |
| Target CAC payback | < 6 months | < 6 months |
| Implied max CAC | ≈ ₹61,000 | ≈ A$1,120 |

Infrastructure cost per account is low because the core analytics are lightweight; the main costs are support, onboarding and classifier improvement.

## 8. Risks & moats

**Risks**
- **Self-report bias:** customers misremember or rationalise. Mitigation: survey audit, confidence intervals, and validation against geo holdouts or spend tests.
- **Low response rates** on some stores. Mitigation: thank-you-page placement, one-question design, incentives.
- **Platform bundling:** survey apps and dashboards can add reconciliation features. Mitigation: depth of calibration, local language handling, explainability.
- **Causality gap:** survey calibration is directional, not causal. Mitigation: position as a decision-support layer and pair with incrementality tests.
- **Free-text ambiguity** across languages. Mitigation: rules + optional model + human review queue for low-confidence answers.

**Moats**
- Labelled free-text survey corpus across Hinglish, Indian English and Australian English (with consent).
- Benchmark library of halo multipliers by category and market, which gets more useful with more brands.
- Workflow lock-in: monthly calibration, channel taxonomy and readouts become part of the budgeting ritual.
- Trust through explainability and privacy-friendly, on-device processing.

## 9. What the demo shows

Using synthetic data, the lab shows that for both fictional brands, dark-social channels account for a far larger share of self-reported discovery than of click-attributed orders, while Paid Social and Search are over-credited. The simulator then shows how shifting part of the "Reallocate" budget toward "Scale" channels could change projected orders and contribution profit under diminishing returns. These are illustrations of the method, not evidence about any real brand.
