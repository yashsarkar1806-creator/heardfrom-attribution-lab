import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scoreLead, headlineVariant } from '../src/leadscore.js';
import { captureUtm } from '../src/analytics.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

test('lead scoring: strong pilot lead is Hot, weak lead is Nurture', () => {
  const hot = scoreLead({ role: 'growth', orders: '5k-20k', spend: '10L+', hasSurvey: 'yes', darkChannels: ['podcast', 'creators'], market: 'india', email: 'growth@brand.in' });
  assert.equal(hot.tier, 'Hot');
  assert.ok(hot.score <= 100);
  const cold = scoreLead({ role: 'other', orders: '<1k', spend: '<2L', hasSurvey: 'no', darkChannels: [], market: 'other', email: 'x@gmail.com' });
  assert.equal(cold.tier, 'Nurture');
  assert.ok(cold.score < hot.score);
});

test('headline variant: ?v=b selects B, anything else defaults to A', () => {
  assert.equal(headlineVariant('?v=b'), 'b');
  assert.equal(headlineVariant('?v=B'), 'b');
  assert.equal(headlineVariant('?v=a'), 'a');
  assert.equal(headlineVariant(''), 'a');
});

test('UTM capture: reads UTM params and persists first touch in session storage', () => {
  const mem = new Map();
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  const first = captureUtm('?utm_source=linkedin&utm_campaign=launch&x=1', storage);
  assert.deepEqual(first, { utm_source: 'linkedin', utm_campaign: 'launch' });
  assert.deepEqual(captureUtm('', storage), first);
});

test('site: HTML pages reference only existing local files', () => {
  for (const page of ['index.html', 'demo.html']) {
    const html = read(page);
    const refs = [...html.matchAll(/(?:src|href)="([^"#:]+?)(?:[#?][^"]*)?"/g)].map((m) => m[1]).filter((r) => !r.startsWith('data:'));
    for (const r of refs) assert.ok(fs.existsSync(path.join(root, r)), `${page} references missing ${r}`);
  }
});

test('site: ES module imports resolve to existing files', () => {
  for (const f of fs.readdirSync(path.join(root, 'src')).filter((n) => n.endsWith('.js'))) {
    const code = read(path.join('src', f));
    for (const m of code.matchAll(/from\s+'(\.[^']+)'/g)) {
      assert.ok(fs.existsSync(path.join(root, 'src', m[1])), `${f} imports missing ${m[1]}`);
    }
  }
});

test('site: required landing and demo elements exist', () => {
  const index = read('index.html');
  for (const id of ['hero-headline', 'halo-widget', 'pricing-grid', 'pilot-form', 'widget-rr']) assert.ok(index.includes(`id="${id}"`), `index missing ${id}`);
  assert.ok(index.includes('href="demo.html"') && index.includes('href="BRIEF.md"'));
  assert.ok(index.includes('data-debug-toggle'));
  const demo = read('demo.html');
  for (const id of ['panel-recon', 'panel-classifier', 'panel-budget', 'panel-audit', 'panel-csv', 'hf-toggle']) assert.ok(demo.includes(`id="${id}"`), `demo missing ${id}`);
  assert.match(demo, /Synthetic data/);
});

test('site: package.json is ESM with node --test, LICENSE is MIT 2026 Yash Sarkar', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.type, 'module');
  assert.equal(pkg.scripts.test, 'node --test');
  const lic = read('LICENSE');
  assert.match(lic, /^MIT License/);
  assert.match(lic, /Copyright \(c\) 2026 Yash Sarkar/);
});

test('site: README links live pages, HF model and synthetic notice', () => {
  const readme = read('README.md');
  assert.ok(readme.includes('https://yashsarkar1806-creator.github.io/heardfrom-attribution-lab/'));
  assert.ok(readme.includes('https://yashsarkar1806-creator.github.io/heardfrom-attribution-lab/demo.html'));
  assert.ok(readme.includes('https://huggingface.co/Xenova/mobilebert-uncased-mnli'));
  assert.match(readme, /[Ss]ynthetic/);
});
