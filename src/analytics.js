/**
 * GA4-style dataLayer helper + debug event drawer.
 * No data leaves the browser: events are only pushed to window.dataLayer and listed in the drawer.
 */

const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid', 'fbclid'];
const STORE_KEY = 'heardfrom_utm';

export function ensureDataLayer() {
  if (typeof window === 'undefined') return [];
  window.dataLayer = window.dataLayer || [];
  return window.dataLayer;
}

/** Capture UTM params from the URL, persisting first-touch values for the session. */
export function captureUtm(search = typeof location !== 'undefined' ? location.search : '', storage) {
  const params = new URLSearchParams(search);
  const found = {};
  for (const k of UTM_KEYS) {
    const v = params.get(k);
    if (v) found[k] = v.slice(0, 120);
  }
  let store = storage;
  if (store === undefined) {
    try { store = typeof sessionStorage !== 'undefined' ? sessionStorage : null; } catch { store = null; }
  }
  let saved = {};
  try { saved = store ? JSON.parse(store.getItem(STORE_KEY) || '{}') : {}; } catch { saved = {}; }
  const merged = Object.keys(found).length ? { ...found } : saved;
  if (Object.keys(found).length && store) {
    try { store.setItem(STORE_KEY, JSON.stringify(found)); } catch { /* ignore */ }
  }
  return merged;
}

const listeners = new Set();

export function track(event, params = {}) {
  const payload = { event, ts: new Date().toISOString(), page: typeof location !== 'undefined' ? location.pathname.split('/').pop() || 'index.html' : '', ...params };
  ensureDataLayer().push(payload);
  listeners.forEach((fn) => fn(payload));
  return payload;
}

export function onEvent(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** Mount the debug drawer. Opens automatically when ?debug=1. */
export function mountDebugDrawer({ toggleSelector = '[data-debug-toggle]' } = {}) {
  if (typeof document === 'undefined') return null;
  const drawer = document.createElement('aside');
  drawer.className = 'drawer';
  drawer.id = 'debug-drawer';
  drawer.setAttribute('aria-label', 'GA4-style dataLayer event drawer');
  drawer.innerHTML = `
    <header>
      <h2>dataLayer events <span class="small" id="dbg-count">(0)</span></h2>
      <div style="display:flex;gap:6px"><button type="button" id="dbg-clear">Clear</button><button type="button" id="dbg-close" aria-label="Close event drawer">✕</button></div>
    </header>
    <div class="events" id="dbg-events"><p style="color:#8b93a0">Events pushed to <code>window.dataLayer</code> appear here. Nothing is sent to a server.</p></div>`;
  document.body.appendChild(drawer);
  const list = drawer.querySelector('#dbg-events');
  const count = drawer.querySelector('#dbg-count');
  let n = 0;
  const render = (p) => {
    if (n === 0) list.innerHTML = '';
    n++;
    count.textContent = `(${n})`;
    const { event, ts, ...rest } = p;
    const div = document.createElement('div');
    div.className = 'ev';
    div.innerHTML = `<b>${esc(event)}</b> <span style="color:#8b93a0">${esc(ts.slice(11, 19))}</span><br>${esc(JSON.stringify(rest))}`;
    list.prepend(div);
  };
  ensureDataLayer().forEach((p) => p && p.event && render(p));
  onEvent(render);
  const open = (v) => {
    drawer.classList.toggle('open', v);
    document.querySelectorAll(toggleSelector).forEach((b) => b.setAttribute('aria-expanded', String(v)));
  };
  drawer.querySelector('#dbg-close').addEventListener('click', () => open(false));
  drawer.querySelector('#dbg-clear').addEventListener('click', () => { list.innerHTML = ''; n = 0; count.textContent = '(0)'; });
  document.querySelectorAll(toggleSelector).forEach((b) => b.addEventListener('click', (e) => {
    e.preventDefault();
    open(!drawer.classList.contains('open'));
  }));
  const debug = new URLSearchParams(location.search).get('debug');
  if (debug === '1' || debug === 'true') open(true);
  return { open };
}

export function toast(msg) {
  let el = document.querySelector('.toast');
  if (!el) {
    el = document.createElement('div');
    el.className = 'toast';
    el.setAttribute('role', 'status');
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), 1800);
}

export async function copyText(text, okMsg = 'Copied to clipboard') {
  try {
    await navigator.clipboard.writeText(text);
    toast(okMsg);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
    toast(ok ? okMsg : 'Copy failed — select the text and copy manually');
    return ok;
  }
}

export function downloadText(filename, text, type = 'text/csv;charset=utf-8') {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
