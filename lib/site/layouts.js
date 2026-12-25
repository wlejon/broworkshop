// layouts.js — what stands between the header and the footer, by kind of page.
// A layout is `(ctx, page) => markup` with the page's one <main id="content">;
// a site's own `layouts` are called the same way.

import { attrs, h, isMarkup, raw, wordsOf } from './html.js';
import { card, columnsFor, finder } from './sections.js';
import { calendar, event } from './events.js';

/** A page's own text: `markdown`, or `html` as it is. It is kept on the page, for the feed. */
function bodyOf(ctx, page) {
    if (page.body === undefined) page.body = page.html !== undefined ? raw(page.html) : ctx.text(page.markdown || '');
    return page.body;
}

const trail = (ctx, page) => {
    const all = ctx.build.trail(page);
    return all.length > 2 && h`<nav class="trail" aria-label="${ctx.words.place}"><ol>${all.map((t, i) => (i < all.length - 1 ? h`<li><a href="${t.path}">${t.title}</a></li>` : h`<li><span aria-current="page">${t.title}</span></li>`))}</ol></nav>
`;
};

const beside = (ctx, before, next) => (before || next) && h`<nav class="beside" aria-label="${ctx.words.before}, ${ctx.words.next}">${before && h`<a href="${before.path}" rel="prev"><span>${ctx.words.before}</span>${before.title}</a>`}${next && h`<a class="next" href="${next.path}" rel="next"><span>${ctx.words.next}</span>${next.title}</a>`}</nav>
`;

const sectionsOf = (ctx, page) => (page.sections || []).map((s) => {
    if (typeof s === 'string' || isMarkup(s)) return s;
    if (typeof s === 'function') return s(ctx);
    if (typeof s?.make !== 'function') throw new Error('a section is what hero(), features() and the others give');
    const made = s.make(ctx), told = s.data?.(ctx);
    if (told) ctx.told.push(told);
    return made;
});

const head = (ctx, page) => h`<section class="band"><div class="wrap">${trail(ctx, page)}<div class="hero"><div><h1>${page.title}</h1>${page.lead !== false && page.description && h`<p class="lead">${page.lead || page.description}</p>`}</div></div></div></section>
`;

/** Sections one under the other, or a text. A page whose first section is no hero gets its title over it. */
function page(ctx, p) {
    if (!p.sections) return h`<main id="content" class="band"><div class="wrap article">${trail(ctx, p)}<header class="article-head"><h1>${p.title}</h1>${p.lead && h`<p class="lead">${p.lead}</p>`}</header><div class="flow">${bodyOf(ctx, p)}</div></div></main>`;
    return h`<main id="content">
${p.sections[0]?.kind !== 'hero' && head(ctx, p)}${sectionsOf(ctx, p)}</main>`;
}

/** A text with its day, its author and what was written before and after it. */
function article(ctx, p) {
    // The picture on top is asked for before those in the text: it is the one that is loaded at once.
    const top = p.picture && ctx.picture(p.picture, { alt: p.alt, sizes: '(min-width: 46rem) 44rem, 100vw' }), body = bodyOf(ctx, p), minutes = Math.max(1, Math.round(wordsOf(body).split(' ').length / 220)), all = p.collection ? ctx.items(p.collection) : [], at = all.indexOf(p), by = p.author || ctx.site.options.author;
    return h`<main id="content" class="band"><article class="wrap article">
${trail(ctx, p)}<header class="article-head"><h1>${p.title}</h1>${p.description && h`<p class="lead">${p.description}</p>`}<p class="small">${by && h`${by} \u00b7 `}${p.date && h`<time datetime="${p.date}">${ctx.date(p.date)}</time> \u00b7 `}${minutes} ${ctx.words.minutes}${p.updated && h` \u00b7 ${ctx.words.updated} <time datetime="${p.updated}">${ctx.date(p.updated)}</time>`}</p>${top}</header>
<div class="flow">${body}</div>
${beside(ctx, all[at + 1], at > 0 && all[at - 1])}</article></main>`;
}

/** A manual's page: all of the manual at one side, what is on the page at the other. */
function docs(ctx, p) {
    const all = ctx.items(p.collection), at = all.indexOf(p), groups = new Map(), body = bodyOf(ctx, p), order = ctx.build.collection(p.collection).groups || [];
    for (const name of order) groups.set(name, []);
    for (const i of all) { const g = i.group || ''; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(i); }
    const parts = ctx.headings.filter((x) => x.level === 2 || x.level === 3), toc = parts.filter((x) => x.level === 2).length > 1;
    return h`<div class="wrap docs${toc ? ' three' : ''}">
<button class="menu-button" type="button" popovertarget="side">${ctx.words.contents}</button>
<nav class="side" id="side" popover aria-label="${ctx.words.contents}">
${[...groups].filter(([, items]) => items.length).map(([name, items]) => h`${name && h`<h2>${name}</h2>`}<ul>${items.map((i) => h`<li><a${attrs({ href: i.path, 'aria-current': i === p ? 'page' : null })}>${i.short || i.title}</a></li>`)}</ul>
`)}</nav>
<main id="content"><header class="article-head"><h1>${p.title}</h1>${p.description && h`<p class="lead">${p.description}</p>`}</header>
<div class="flow">${body}</div>
${beside(ctx, at > 0 && all[at - 1], all[at + 1])}</main>
${toc && h`<nav class="toc" aria-label="${ctx.words.onPage}"><h2>${ctx.words.onPage}</h2><ul>${parts.map((x) => h`<li${x.level === 3 && raw(' class="deep"')}><a href="#${x.id}">${raw(x.html.replace(/<\/?a\b[^>]*>/g, ''))}</a></li>`)}</ul></nav>
`}</div>`;
}

/** A collection's pages, newest first or as they are given: as cards where they have pictures, else as a list to read. */
function list(ctx, p) {
    const cards = p.items.length > 0 && p.items.every((i) => i.picture), sizes = '(min-width: 64rem) 23rem, (min-width: 40rem) 45vw, 100vw';
    return h`<main id="content">
${head(ctx, p)}<section class="band" aria-label="${p.title}"><div class="wrap">
${cards ? h`<ul class="cards ${columnsFor(p.items.length, 3)}">
${p.items.map((i) => card(ctx, i, sizes, 'h2'))}</ul>` : h`<ul class="entries">
${p.items.map((i) => h`<li><h2><a href="${i.path}">${i.title}</a></h2>${i.date && h`<p class="small"><time datetime="${i.date}">${ctx.date(i.date)}</time></p>`}${i.description && h`<p>${i.description}</p>`}</li>
`)}</ul>`}
${(p.newer || p.older) && h`<nav class="pages" aria-label="${ctx.words.pages}">${p.newer && h`<a href="${p.newer}" rel="prev">${ctx.words.newer}</a>`}${p.older && h`<a href="${p.older}" rel="next">${ctx.words.older}</a>`}</nav>
`}</div></section>
</main>`;
}

/** A thing that is sold: `picture`, `price` as it is shown, `amount` as a number, `button`. */
function product(ctx, p) {
    const button = p.button || ctx.site.options.action;
    return h`<main id="content" class="band"><div class="wrap">${trail(ctx, p)}<div class="product">
${p.picture && ctx.picture(p.picture, { alt: p.alt, sizes: '(min-width: 60rem) 35rem, 100vw' })}
<div><h1>${p.title}</h1>${p.price && h`<p class="price">${p.price}${p.per && h` <span>${p.per}</span>`}</p>`}<div class="flow">${p.description && h`<p>${p.description}</p>
`}${bodyOf(ctx, p)}</div>${button && h`<p class="buttons"><a class="button" href="${button[1]}">${button[0]}</a></p>`}</div>
</div></div></main>`;
}

const search = (ctx, p) => h`<main id="content" class="band"><div class="wrap article">
<header class="article-head"><h1>${p.title}</h1></header>
${finder(ctx)}
</div></main>`;

const missing = (ctx, p) => h`<main id="content" class="band"><div class="wrap article"><header class="article-head"><h1>${p.title}</h1><p class="lead">${p.description}</p></header>
<p class="buttons"><a class="button" href="/">${ctx.words.home}</a>${ctx.site.options.search && h`<a class="button quiet" href="/search/">${ctx.words.search}</a>`}</p></div></main>`;

/** A collection's events by month; its list is what comes. */
const events = (ctx, p) => calendar(ctx, p, head(ctx, p));

export const LAYOUTS = { page, article, docs, list, product, event, events, search, missing };
