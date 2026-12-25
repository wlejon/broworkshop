// client.js — the two scripts a site may have: the light and dark button, and
// searching without a server. Both are text, sent as it stands here; a page
// without either has no script at all.

import { wordsOf } from './html.js';

/** In the head, so that the page is drawn once, in the side that was chosen. */
export const THEME_FIRST = `try { const t = localStorage.getItem('theme'); if (t) document.documentElement.dataset.theme = t; } catch {}`;

export const THEME = `
const side = document.querySelector('[data-side]'), root = document.documentElement;
if (side) {
  side.hidden = false;
  const dark = () => (root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches);
  const say = () => side.setAttribute('aria-pressed', String(dark()));
  side.addEventListener('click', () => { root.dataset.theme = dark() ? 'light' : 'dark'; try { localStorage.setItem('theme', root.dataset.theme); } catch {} say(); });
  say();
}
`;

/**
 * Finds the pages with every word asked for (the last may be only begun), the
 * best first. The index comes as a script and not as JSON, so that it is found
 * from a disk too, where fetch is not allowed.
 */
export const SEARCH = `
const index = self.siteIndex, box = document.querySelector('[data-find]'), list = document.querySelector('[data-found]'), said = document.querySelector('[data-said]');
const words = (s) => s.normalize('NFD').replace(/\\p{M}/gu, '').toLowerCase().match(/[\\p{L}\\p{N}]+/gu) || [];
self.siteSearch = (query) => {
  let found = null;
  for (const w of words(query)) {
    const here = new Map();
    for (const key in index.words) {
      if (!key.startsWith(w)) continue;
      const at = index.words[key], weight = (key === w ? 1 : 0.5) / Math.log2(2 + at.length / 2);
      for (let i = 0; i < at.length; i += 2) here.set(at[i], Math.max(here.get(at[i]) || 0, at[i + 1] * weight));
    }
    found = found ? new Map([...found].filter(([p]) => here.has(p)).map(([p, s]) => [p, s + here.get(p)])) : here;
  }
  const within = box && box.dataset.within || '';
  return [...(found || [])].filter(([p]) => index.pages[p][0].startsWith(within)).sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 30).map(([p]) => index.pages[p]);
};
const show = () => {
  const q = box.value.trim(), found = self.siteSearch(q);
  list.replaceChildren(...found.map(([url, title, text]) => {
    const li = document.createElement('li'), h = document.createElement(box.dataset.head || 'h2'), a = document.createElement('a'), p = document.createElement('p');
    a.href = (box.dataset.root || '') + url; a.textContent = title; p.textContent = text; p.className = 'small';
    h.append(a); li.append(h, p);
    return li;
  }));
  said.textContent = !q ? '' : found.length ? box.dataset.count.replace('{n}', found.length) : box.dataset.none.replace('{q}', () => q);
};
if (box) {
  box.value = new URLSearchParams(location.search).get('q') || '';
  box.addEventListener('input', show);
  box.form.addEventListener('submit', (e) => { e.preventDefault(); show(); });
  show();
}
`;

const wordsIn = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];

/** What the search's field needs: its words, and how its page gets to the addresses of the index. */
export const findAttrs = (ctx, { within, head } = {}) => ({ type: 'search', name: 'q', autocomplete: 'off', 'data-find': true, 'data-count': ctx.words.found, 'data-none': ctx.words.none, 'data-root': ctx.root || null, 'data-within': within ? ctx.build.link(within, '/').replace(/index\.html$/, '') : null, 'data-head': head || null });

/** The index: every word with the pages it is on, by how much it says of them. `pages` are `{ url, title, summary, headings, html }`. */
export function searchIndex(pages) {
    const words = new Map();
    pages.forEach((p, n) => {
        const weigh = new Map(), add = (text, w, most) => { for (const x of wordsIn(text || '')) weigh.set(x, Math.min((weigh.get(x) || 0) + w, most)); };
        add(wordsOf(p.html || ''), 1, 5);
        add(p.summary, 3, 12);
        add((p.headings || []).join(' '), 4, 16);
        add(p.title, 12, 40);
        for (const [x, w] of weigh) if (x.length > 1 || /\p{N}|[^\u0000-\u024f]/u.test(x)) { if (!words.has(x)) words.set(x, []); words.get(x).push(n, w); }
    });
    return { pages: pages.map((p) => [p.url, p.title, p.summary || '']), words: Object.fromEntries([...words].sort(([a], [b]) => (a < b ? -1 : 1))) };
}
