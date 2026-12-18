// Headless browser smoke test: serves the site locally, opens every page in headless Chrome via the
// DevTools protocol, fails on any JS exception / console error, and drives the key flows.
// Run: node scripts/smoke.mjs   (needs Google Chrome/Chromium; set CHROME=/path/to/chrome if not on PATH)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = path.join(root, p === '/' ? 'index.html' : p);
  if (!file.startsWith(root) || !fs.existsSync(file)) { res.writeHead(404); return res.end('nf'); }
  res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}).listen(0);
const base = `http://127.0.0.1:${server.address().port}/`;

const chromeBin = process.env.CHROME || 'google-chrome';
const port = 9300 + Math.floor(Math.random() * 500);
const userDir = fs.mkdtempSync('/tmp/heardfrom-chrome-');
const chrome = spawn(chromeBin, ['--headless=new', '--no-sandbox', '--disable-gpu', `--remote-debugging-port=${port}`, `--user-data-dir=${userDir}`, 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ver;
for (let i = 0; i < 50 && !ver; i++) { try { ver = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); } catch { await sleep(200); } }
if (!ver) throw new Error('Chrome did not start');

async function openPage(url) {
  const t = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  let id = 0; const pending = new Map(); const errors = []; let loaded;
  const loadedP = new Promise((r) => { loaded = r; });
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') errors.push('exception: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push('console.error: ' + m.params.args.map((a) => a.value || a.description).join(' '));
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error' && !/favicon/.test(m.params.entry.url || '')) errors.push('log: ' + m.params.entry.text + ' ' + (m.params.entry.url || ''));
    if (m.method === 'Page.loadEventFired') loaded();
  });
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
  await send('Page.navigate', { url });
  await loadedP; await sleep(300);
  const evaluate = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true });
    if (r.result.exceptionDetails) throw new Error('evaluate failed: ' + (r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text));
    return r.result.result.value;
  };
  return { evaluate, errors, close: () => ws.close() };
}

const checks = [];
const ok = (cond, msg) => { checks.push([!!cond, msg]); };
const wait = 'await new Promise(r=>setTimeout(r,80));';
try {
  let p = await openPage(base + 'index.html?v=b&debug=1&utm_source=linkedin&utm_medium=social&utm_campaign=launch');
  let r = await p.evaluate(`return { h: document.querySelector('#hero-headline').textContent, drawer: document.querySelector('.drawer')?.classList.contains('open'), ev: window.dataLayer.map(e=>e.event), utm: window.dataLayer.find(e=>e.event==='page_view')?.utm_source, plans: document.querySelectorAll('#pricing-grid .plan').length, price: document.querySelector('#pricing-grid .price').textContent, bars: document.querySelectorAll('#widget-chart rect').length, under: document.querySelector('#widget-undercredit').textContent, pills: document.querySelectorAll('#sample-pills li').length }`);
  ok(/Stop scaling retargeting/.test(r.h), 'landing: ?v=b selects headline B');
  ok(r.drawer, 'landing: debug drawer opens with ?debug=1');
  ok(r.utm === 'linkedin', 'landing: UTM captured on page_view');
  ok(r.plans === 3 && /₹/.test(r.price), 'landing: 3 pricing tiers in INR');
  ok(r.bars >= 16 && /×/.test(r.under), 'landing: halo preview widget renders bars and under-credit');
  ok(r.pills === 6, 'landing: classified sample pills render');
  r = await p.evaluate(`document.querySelector('[data-variant="a"]').click(); const h=document.querySelector('#hero-headline').textContent;
    document.querySelector('[data-currency="AUD"]').click(); ${wait}
    const price=document.querySelector('#pricing-grid .price').textContent; const spend=[...document.querySelector('#f-spend').options].map(o=>o.textContent).join('|');
    document.querySelector('[data-preset="tidebreak"]').click(); ${wait} const lbl=document.querySelector('#widget-preset-label').textContent;
    const rr=document.querySelector('#widget-rr'); rr.value=15; rr.dispatchEvent(new Event('input', {bubbles:true})); ${wait}
    return { h, price, spend, lbl, note: document.querySelector('#widget-note').textContent, q: location.search }`);
  ok(/customers remember/.test(r.h) && /v=a/.test(r.q), 'landing: variant switcher changes headline and URL');
  ok(/^A\$/.test(r.price) && /A\$/.test(r.spend), 'landing: AUD pricing toggle');
  ok(/Australian/.test(r.lbl) && /138/.test(r.note), 'landing: widget preset switch and response-rate slider');
  r = await p.evaluate(`const f=document.querySelector('#pilot-form'); f.requestSubmit(); const err=document.querySelector('#pilot-result').textContent;
    f.elements.name.value='Test User'; f.elements.email.value='growth@examplebrand.in'; f.elements.role.value='growth'; f.elements.orders.value='5k-20k'; f.elements.hasSurvey.value='yes';
    document.querySelectorAll('input[name=dark]').forEach(c=>c.checked=true); f.requestSubmit();
    const lead=window.dataLayer.filter(e=>e.event==='generate_lead').pop();
    document.querySelector('[data-debug-toggle]').click(); const closed=!document.querySelector('.drawer').classList.contains('open');
    return { err, res: document.querySelector('#pilot-result').textContent, lead, closed }`);
  ok(/valid email/.test(r.err), 'landing: pilot form validation');
  ok(/Lead score/.test(r.res) && r.lead && r.lead.lead_score >= 70 && r.lead.utm_source === 'linkedin', 'landing: lead scored with UTM attached');
  ok(r.closed, 'landing: footer toggle closes drawer');
  ok(p.errors.length === 0, 'index.html: no JS errors ' + p.errors.join(' | '));
  p.close();

  p = await openPage(base + 'demo.html');
  r = await p.evaluate(`return { rows: document.querySelectorAll('#results-table tbody tr').length, bars: document.querySelectorAll('#recon-chart rect').length, stats: document.querySelectorAll('#recon-stats .stat').length, edit: document.querySelectorAll('#channel-table input').length, verdicts: document.querySelectorAll('#verdict-cards .card').length, readout: document.querySelector('#readout').textContent, snippet: document.querySelector('#sn-code').textContent.length, score: document.querySelector('#au-score').textContent, clf: document.querySelectorAll('#clf-table tbody tr').length, bud: document.querySelectorAll('#budget-sliders .slider-row').length, notice: document.querySelector('#synthetic-notice').textContent }`);
  ok(r.rows === 10 && r.edit === 40, 'demo: channel + results tables render 10 channels');
  ok(r.bars === 20 && r.stats === 6, 'demo: SVG comparison chart and summary stats render');
  ok(r.verdicts >= 3, 'demo: verdict cards render');
  ok(/Kora Rituals/.test(r.readout) && /synthetic/.test(r.readout), 'demo: executive readout generated');
  ok(r.snippet > 2000 && r.score === '60', 'demo: snippet generated and Kora audit score 60');
  ok(r.clf === 6 && r.bud === 10, 'demo: classifier and budget sliders render');
  ok(/Synthetic data/.test(r.notice), 'demo: synthetic notice shown');
  r = await p.evaluate(`const inp=document.querySelector('#channel-table input[data-k="spend"]'); const before=document.querySelector('#recon-stats').textContent; inp.value='10000'; inp.dispatchEvent(new Event('input', {bubbles:true})); ${wait}
    const after=document.querySelector('#recon-stats').textContent; const dbg={v: inp.value, k: inp.dataset.k, res: document.querySelector('#results-table tbody tr').textContent, bud: document.querySelector('#budget-table tbody tr')?.textContent};
    document.querySelector('#reset-preset').click(); ${wait}
    const sel=document.querySelector('#preset-select'); sel.value='tidebreak'; sel.dispatchEvent(new Event('change')); ${wait}
    return { dbg, before, after, n: document.querySelectorAll('#channel-table input').length, changed: before!==after, tide: document.querySelector('#preset-meta').textContent, cac: document.querySelector('#recon-stats').textContent, score: document.querySelector('#au-score').textContent }`);
  ok(r.changed, 'demo: editing channel table recalculates');
  ok(/Australian/.test(r.tide) && /A\$/.test(r.cac) && r.score === '100', 'demo: preset switch to Tidebreak (AUD, audit 100)');
  r = await p.evaluate(`document.querySelector('#tab-classifier').click(); ${wait}
    const ta=document.querySelector('#clf-input'); ta.value='bro shared reel on whatsapp\\nheard on Shamani podcast\\nsaw ig ad then googled\\nno idea mate'; document.querySelector('#clf-run').click(); await new Promise(r=>setTimeout(r,200));
    const rows=[...document.querySelectorAll('#clf-table tbody tr')].map(tr=>[...tr.children].map(td=>td.textContent.trim()));
    document.querySelector('#clf-samples').click(); await new Promise(r=>setTimeout(r,200));
    return { rows, samples: document.querySelectorAll('#clf-table tbody tr').length, hidden: document.querySelector('#panel-recon').hidden, hash: location.hash }`);
  ok(r.rows.length === 4 && r.rows[0][1] === 'Dark Social / Messaging' && r.rows[1][1] === 'Podcast' && /Search/.test(r.rows[2][4]) && r.rows[3][1] === 'Unclassified', 'demo: classifier maps Hinglish, podcast, multi-touch and unclassified');
  ok(r.samples === 26 && r.hidden && r.hash === '#classifier', 'demo: tab switch loads 26 preset samples');
  r = await p.evaluate(`document.querySelector('#tab-budget').click(); ${wait} document.querySelector('#bud-suggest').click(); ${wait}
    return { stats: document.querySelector('#budget-stats').textContent, rows: document.querySelectorAll('#budget-table tbody tr').length, bars: document.querySelectorAll('#budget-chart rect').length }`);
  ok(r.rows === 10 && r.bars === 20 && /conserved/.test(r.stats) && /Incremental orders/.test(r.stats), 'demo: budget suggestion keeps budget and projects orders');
  r = await p.evaluate(`document.querySelector('#tab-audit').click(); ${wait} const c=document.querySelector('#au-rand'); c.checked=false; c.dispatchEvent(new Event('input', {bubbles:true})); ${wait}
    const s=document.querySelector('#au-score').textContent; document.querySelector('#sn-platform').value='generic'; document.querySelector('#sn-platform').dispatchEvent(new Event('change'));
    return { s, generic: /HF_ORDER_ID/.test(document.querySelector('#sn-code').textContent) }`);
  ok(Number(r.s) < 100 && r.generic, 'demo: audit reacts to checklist and snippet platform switch');
  r = await p.evaluate(`document.querySelector('#tab-csv').click(); ${wait}
    document.querySelector('#csv-channel-sample').click(); document.querySelector('#csv-channel-apply').click(); ${wait} const a=document.querySelector('#csv-channel-status').textContent;
    document.querySelector('#csv-survey-sample').click(); document.querySelector('#csv-survey-apply').click(); ${wait} const b=document.querySelector('#csv-survey-status').textContent;
    return { a, b, rows: document.querySelectorAll('#results-table tbody tr').length }`);
  ok(/Imported 10 channels/.test(r.a) && /Imported and classified 26/.test(r.b) && r.rows >= 10, 'demo: CSV import of channel table and survey log');
  ok(p.errors.length === 0, 'demo.html: no JS errors ' + p.errors.join(' | '));
  p.close();

  if (process.env.HF_SMOKE === '1') {
    p = await openPage(base + 'demo.html#classifier');
    r = await p.evaluate(`document.querySelector('#hf-toggle').click();
      for (let i=0;i<240;i++){ const s=document.querySelector('#hf-status').textContent; if(/ready|Could not/.test(s)) break; await new Promise(r=>setTimeout(r,1000)); }
      document.querySelector('#clf-input').value='my sister told me about this brand\\nsaw a billboard on the highway'; document.querySelector('#clf-run').click(); await new Promise(r=>setTimeout(r,4000));
      return { status: document.querySelector('#hf-status').textContent, rows:[...document.querySelectorAll('#clf-table tbody tr')].map(tr=>[...tr.children].map(td=>td.textContent.trim()).slice(0,6)) }`);
    console.log('HF:', JSON.stringify(r));
    ok(/ready/.test(r.status), 'demo: optional HF model loads in browser');
    p.close();
  }

  p = await openPage(base + 'demo.html');
  r = await p.evaluate(`return getComputedStyle(document.body).backgroundColor`);
  ok(r === 'rgb(251, 249, 245)', 'styles.css applied (off-white background)');
  p.close();
} finally {
  chrome.kill('SIGKILL'); server.close();
  fs.rmSync(userDir, { recursive: true, force: true });
}
let fail = 0;
for (const [pass, msg] of checks) { console.log((pass ? '✔ ' : '✖ ') + msg); if (!pass) fail++; }
console.log(`\n${checks.length - fail}/${checks.length} smoke checks passed`);
process.exit(fail ? 1 : 0);
