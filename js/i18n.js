// Languages: English (source), Korean, Simplified Chinese.
// The app is written in English; this module translates what is on screen. Every text node and the
// placeholder / aria-label / title attributes are looked up in a phrase dictionary (js/lang/<code>.js).
// Numbers are placeholders, so "Pelvis moves 0.15 torso-lengths…" and "…0.46…" share one entry:
// the dictionary key has {n} for each number; a translation uses {n} (numbers in the same order) or
// {1}, {2}… (to reorder). Text that has no entry is split at " · ", ": ", ", then ", " → " and sentence ends,
// and the parts are looked up; anything still unknown stays in English. The original English is kept,
// so switching languages back and forth works without re-rendering.

export const LANGS = { en: 'English', ko: '한국어', zh: '中文' };
const LOCALE = { en: 'en-US', ko: 'ko-KR', zh: 'zh-CN' };
const KEY = 'swinglab-lang';

export let lang = (() => {
  try { const s = localStorage.getItem(KEY); if (s && LANGS[s]) return s; } catch {}
  const n = (navigator.language || 'en').toLowerCase();
  return n.startsWith('ko') ? 'ko' : n.startsWith('zh') ? 'zh' : 'en';
})();
export const locale = () => LOCALE[lang];

let dict = null;
const cache = new Map();
// Club names like 8i, 3W, PW count as placeholders too, so "8i: 150 yd" and "7i: 160 yd" share an entry.
const NUM = /\b\d{1,2}[iWH]\b|\b(?:PW|GW|SW|LW|AW)\b|[-+−]?\d+(?:[.,]\d+)?/g;
const norm = s => s.replace(NUM, '{n}').replace(/\s+/g, ' ').trim();

async function loadDict(code) {
  if (code === 'en') return null;
  const m = await import(`./lang/${code}.js`);
  return m.default;
}

function fill(tpl, nums) {
  let i = 0;
  return tpl.replace(/\{(n|\d+)\}/g, (_, k) => k === 'n' ? (nums[i++] ?? '') : (nums[+k - 1] ?? ''));
}

const SPLIT = [' · ', ' → ', ', then ', ': ', '; ', '. '];
function lookup(s, depth = 0) {
  const key = norm(s);
  if (!key || !/[A-Za-z]/.test(key)) return null;
  const hit = dict[key];
  if (hit !== undefined) return fill(hit, s.match(NUM) || []);
  if (depth > 3) return null;
  const par = /^(.*\S) \((.+)\)$/.exec(s); // "Text (detail)": translate both halves
  if (par) {
    const a = lookup(par[1], depth + 1), b = lookup(par[2], depth + 1);
    if (a !== null || b !== null) return `${a ?? par[1]} (${b ?? par[2]})`;
  }
  for (const sep of SPLIT) {
    if (!s.includes(sep)) continue;
    const parts = s.split(sep);
    let any = false;
    const out = parts.map((p, i) => {
      const end = sep === '. ' && i < parts.length - 1 ? '.' : '';
      const t = lookup(p + end, depth + 1) ?? (end ? null : lookup(p, depth + 1));
      if (t !== null) { any = true; return end && t.endsWith(end) ? t.slice(0, -1) : t; }
      return p;
    });
    if (any) return out.join(sep === '. ' && lang !== 'en' ? (lang === 'zh' ? '。' : '. ') : sep === ': ' ? (lang === 'zh' ? '：' : ': ') : sep);
  }
  return null;
}

// Translate one English string (or return it unchanged).
export function t(s) {
  if (!dict || s == null) return s;
  const str = String(s);
  if (cache.has(str)) return cache.get(str);
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(str);
  const r = lookup(m[2]);
  const out = r === null ? str : m[1] + r + m[3];
  cache.set(str, out);
  return out;
}

// ---------------- DOM ----------------
const orig = new WeakMap(); // text node -> { en, shown }
const ATTRS = ['placeholder', 'aria-label', 'title'];
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'CODE', 'PRE']);
let applying = false;

function doText(n) {
  let rec = orig.get(n);
  if (!rec || n.nodeValue !== rec.shown) rec = { en: n.nodeValue }; // new, or changed by the app
  const shown = dict ? t(rec.en) : rec.en;
  rec.shown = shown; orig.set(n, rec);
  if (n.nodeValue !== shown) n.nodeValue = shown;
}
function doAttrs(e) {
  for (const a of ATTRS) {
    if (!e.hasAttribute(a)) continue;
    const ka = 'data-en-' + a, cur = e.getAttribute(a), saved = e.getAttribute(ka), was = e.getAttribute('data-tr-' + a);
    const en = saved !== null && cur === was ? saved : cur;
    const shown = dict ? t(en) : en;
    e.setAttribute(ka, en); e.setAttribute('data-tr-' + a, shown);
    if (cur !== shown) e.setAttribute(a, shown);
  }
}
function walk(root) {
  if (!root) return;
  if (root.nodeType === 3) { if (!SKIP.has(root.parentNode?.nodeName)) doText(root); return; }
  if (root.nodeType !== 1 || SKIP.has(root.nodeName) || root.closest?.('[data-noi18n]')) return;
  doAttrs(root);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode: n => n.nodeType === 1 ? (SKIP.has(n.nodeName) || n.hasAttribute('data-noi18n') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP) : NodeFilter.FILTER_ACCEPT,
  });
  root.querySelectorAll('[placeholder],[aria-label],[title]').forEach(doAttrs);
  let n; while ((n = w.nextNode())) if (/\S/.test(n.nodeValue)) doText(n);
}
export function translateDOM(root = document.body) { applying = true; try { walk(root); } finally { applying = false; } }

let observer = null;
export async function start() {
  dict = await loadDict(lang);
  document.documentElement.lang = lang === 'zh' ? 'zh-Hans' : lang;
  translateDOM();
  observer = new MutationObserver(recs => {
    if (applying) return;
    applying = true;
    try {
      for (const r of recs) {
        if (r.type === 'characterData') { if (!SKIP.has(r.target.parentNode?.nodeName)) doText(r.target); }
        else if (r.type === 'attributes') doAttrs(r.target);
        else r.addedNodes.forEach(walk);
      }
    } finally { applying = false; }
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}

export async function setLang(code) {
  if (!LANGS[code]) return;
  lang = code;
  try { localStorage.setItem(KEY, code); } catch {}
  dict = await loadDict(code); cache.clear();
  document.documentElement.lang = code === 'zh' ? 'zh-Hans' : code;
  translateDOM();
}
