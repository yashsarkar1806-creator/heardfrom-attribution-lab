# HeardFrom — Post-Purchase Attribution & Dark-Social Calibration Lab

**Fictional startup concept + live in-browser lab.** HeardFrom reconciles post-purchase *"How did you hear about us?"* (HDYHAU) surveys with click attribution from GA4, Meta and Google Ads, so growth teams can see the podcasts, creators, WhatsApp forwards, Reddit threads and word of mouth that click reports miss.

- 🚀 **Startup landing page:** https://yashsarkar1806-creator.github.io/heardfrom-attribution-lab/
- 🧪 **Live Calibration Lab:** https://yashsarkar1806-creator.github.io/heardfrom-attribution-lab/demo.html
- 📄 **Startup brief:** [BRIEF.md](BRIEF.md)

> **Synthetic data notice:** Kora Rituals (Indian DTC skincare & haircare, ₹ INR) and Tidebreak Outdoor (Australian DTC outdoor & camping gear, A$ AUD) are **fictional brands**. All spend, orders, survey answers and margins are made up for demonstration and do not describe any real company. HeardFrom itself is a fictional startup concept built as a portfolio project by Yash Sarkar.

## Why

Click-based attribution misses "dark social" and over-credits demand-capture channels such as branded search and retargeting. Post-purchase surveys capture self-reported discovery, but raw counts are noisy: partial response rates, non-response bias, messy free-text answers and multi-touch journeys. HeardFrom cleans, calibrates and explains that data.

## Features

### Landing page (`index.html`)
- A/B headline switcher with URL support (`?v=a` / `?v=b`)
- INR / AUD pricing toggle for Starter, Growth and Scale tiers
- Interactive mini **Dark-Social Halo preview** powered by `src/reconciler.js` (preset switch + response-rate slider)
- Lead-scored pilot request form with UTM capture (demo only: nothing is sent or stored)
- GA4-style `dataLayer` event drawer with `?debug=1` or the footer "Event debugger" link

### Live Calibration Lab (`demo.html`)
1. **Reconciliation & Halo Lab** — preset switcher, editable spend / click / survey table, response-rate and segment-weighting controls, SVG comparison of last-click vs survey-adjusted orders with Wilson 95% CIs, halo multiplier badges and Scale / Hold / Reallocate / Audit verdicts with plain-English explanations. Reports click CAC vs true CAC, click ROAS vs true ROAS / true incremental ROAS, and creation vs capture share.
2. **Free-Text HDYHAU Classifier** — single or batch classification of messy answers (Hinglish and Australian colloquialisms) into `Podcast`, `Creator / YouTube`, `Paid Social`, `Dark Social / Messaging`, `Word of Mouth`, `Community / Reddit`, `Search`, `Retail / Offline`, `PR / Press` or `Unclassified`, with confidence and multi-touch discovery → last-click split. The default rule-based engine works **100% offline with zero downloads**.
3. **Budget Reallocation Simulator** — per-channel spend sliders, lock-total-budget option, diminishing-returns curves (`orders = base × (spend / baseSpend) ^ β`), projected incremental orders, blended CAC and contribution-profit delta, plus a suggested shift from "Reallocate" to "Scale" channels.
4. **Survey Bias Audit & Checkout Snippet** — survey health checklist (response rate, option-order randomisation / primacy bias, "Other" share, new-customer filtering, placement timing, dark-social coverage), 0–100 score, ranked fixes, and a copy-pasteable Shopify / checkout survey snippet that pushes `hdyhau_response` to the GA4 `dataLayer`.
5. **CSV Import / Export & Executive Readout** — upload or paste channel tables and survey logs, download a calibrated CSV, and copy a plain-English Slack / executive readout.

### Optional on-device AI
Tab 2 has an optional toggle for zero-shot classification with [**Xenova/mobilebert-uncased-mnli**](https://huggingface.co/Xenova/mobilebert-uncased-mnli) via [Transformers.js](https://huggingface.co/docs/transformers.js) (v3.7.2 from the jsDelivr CDN). It downloads about 27 MB (quantized ONNX) on first use, runs entirely in the browser, and only steps in when the rules return "Unclassified" or low confidence.

**License note:** the `Xenova/mobilebert-uncased-mnli` model card does not declare a license. Its parent [`typeform/mobilebert-uncased-mnli`](https://huggingface.co/typeform/mobilebert-uncased-mnli) says "More information needed", while the original [`google/mobilebert-uncased`](https://huggingface.co/google/mobilebert-uncased) is Apache-2.0. Check the model pages before any commercial use. The model is not bundled in this repo and is only fetched if you turn the toggle on.

## Method (short)
- **Survey-adjusted orders** = channel survey share × monthly new-customer orders (equivalent to scaling counts by the response rate when responses ÷ orders = response rate).
- **Wilson 95% CI** on each channel's survey share, scaled to orders.
- **Segment non-response weighting**: weight = population share ÷ respondent share for new vs returning buyers and AOV tiers; applied as a relative adjustment to full survey counts using tagged responses.
- **Dark-Social Halo Multiplier** = survey-adjusted orders ÷ click orders.
- **Verdicts**: Scale (under-credited, efficient), Hold, Reallocate (over-credited capture or inefficient), Audit (too little data or unmapped answers).
- Survey-calibrated figures are directional, not causal; validate big shifts with holdouts or spend tests.

## Tech
Pure static HTML, CSS and ES modules. No build step, no runtime dependencies. Works on GitHub Pages and with Node's built-in test runner.

```
index.html            Startup landing page
demo.html             Live Calibration Lab (5 tabs)
styles.css            Editorial UI (responsive)
BRIEF.md              Startup brief
src/classifier.js     Free-text HDYHAU classifier
src/reconciler.js     Reconciliation engine + budget simulator
src/survey-audit.js   Survey bias audit + checkout snippet
src/presets.js        Synthetic Kora Rituals & Tidebreak Outdoor presets
src/csv.js            RFC-4180 CSV parser/exporter + executive readout
src/landing.js        Landing page interactions
src/demo.js           Lab UI, charts, optional HF model
src/analytics.js      dataLayer helper + debug drawer
src/leadscore.js      Pilot lead scoring + headline variant parsing
tests/                Unit tests (node --test)
scripts/smoke.mjs     Headless-Chrome smoke test (optional)
```

## Run locally

```bash
npm test                 # unit tests
python3 -m http.server 8000   # then open http://localhost:8000/
npm run smoke            # optional: headless Chrome UI checks (needs google-chrome)
HF_SMOKE=1 npm run smoke # optional: also checks the on-device HF model loads
```

## License
[MIT](LICENSE) © 2026 Yash Sarkar
