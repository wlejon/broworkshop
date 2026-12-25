// sections.js — the parts a page is put together from. Each is called with what
// it says and gives `{ kind, make(ctx), data(ctx) }`: the markup when the page is
// made, and what a search engine is told of it. Text may have Markdown in a line.

import { attrs, h, raw } from './html.js';
import { findAttrs } from './client.js';
import { nextDates } from './events.js';
import { TRAP } from './answers.js';

const asked = (kind, o, ...keys) => { for (const k of keys) if (o?.[k] === undefined || o[k] === '' || (Array.isArray(o[k]) && !o[k].length)) throw new Error(`a section "${kind}" needs ${k}`); };

/**
 * Columns for `n` cards, as classes: at most `most` in a wide window, and never
 * one card left alone in the last row. Where a number allows no such thing, the
 * last card takes the whole row.
 */
export function columnsFor(n, most = 3) {
    if (n < 2) return '';
    const middle = n % 2 === 0 ? 'm2' : 'm2 mx', tries = [most, 3, 4, 2].filter((c) => c <= Math.max(most, 4) && c <= n);
    const wide = tries.find((c) => n % c === 0 && c >= most) || tries.find((c) => n % c !== 1);
    return `${middle} ${wide ? `w${wide}` : `w${Math.min(most, n)} wx`}`;
}

const cardSizes = (columns, card = 24) => { const w = Number(columns.match(/w(\d)/)?.[1] || 1); return w === 1 ? '(min-width: 46rem) 44rem, 100vw' : `(min-width: 64rem) ${Math.max(16, Math.round(72 / w - 1))}rem, (min-width: 40rem) 45vw, calc(100vw - ${card * 2}px)`; };

/** A band of the page with a heading. */
function band(ctx, o, inside, { soft = o.soft, wide = false } = {}) {
    const id = o.id || (o.title && ctx.id(o.title));
    return h`<section${attrs({ class: `band${soft ? ' soft' : ''}`, 'aria-labelledby': id || null })}><div class="wrap">
${o.title && h`<div class="band-head">${o.kicker && h`<p class="kicker">${ctx.line(o.kicker)}</p>`}<h2 id="${id}">${ctx.line(o.title)}</h2>${o.text && h`<p>${ctx.line(o.text)}</p>`}</div>
`}${inside}${!wide && o.more && h`<p class="buttons"><a class="button quiet" href="${o.more[1]}">${o.more[0]}</a></p>`}
</div></section>
`;
}

const buttons = (list = []) => list.length > 0 && h`<p class="buttons">${list.map(([text, url, quiet], i) => h`<a class="button${(quiet ?? i > 0) ? ' quiet' : ''}" href="${url}">${text}</a>`)}</p>`;

/** The head of a page: `title`, `text`, `buttons: [[text, url]]`, `picture` with `alt`, `kicker`. */
export function hero(o) {
    asked('hero', o, 'title');
    return { kind: 'hero', make: (ctx) => h`<section class="band"><div class="wrap hero${o.picture ? ' two' : ''}">
<div>${o.kicker && h`<p class="kicker">${ctx.line(o.kicker)}</p>`}<h1>${ctx.line(o.title)}</h1>${o.text && h`<p class="lead">${ctx.line(o.text)}</p>`}${buttons(o.buttons)}</div>
${o.picture && ctx.picture(o.picture, { alt: o.alt, sizes: '(min-width: 60rem) 32rem, 100vw' })}
</div></section>
` };
}

/** What there is to say for it: `items: [{ title, text, url, icon (SVG text), picture, alt }]`. */
export function features(o) {
    asked('features', o, 'items');
    const columns = columnsFor(o.items.length, o.columns), sizes = cardSizes(columns), Tag = o.title ? 'h3' : 'h2';
    return { kind: 'features', make: (ctx) => band(ctx, o, h`<ul class="cards ${columns}">
${o.items.map((i) => h`<li class="card${o.plain ? ' plain' : ''}">${i.picture && ctx.picture(i.picture, { alt: i.alt, sizes })}${i.icon && raw(i.icon.replace(/<svg\b/, '<svg class="icon" aria-hidden="true"'))}${raw(`<${Tag}>`)}${i.url ? h`<a href="${i.url}">${i.title}</a>` : ctx.line(i.title)}${raw(`</${Tag}>`)}${i.text && h`<p>${ctx.line(i.text)}</p>`}</li>
`)}</ul>`) };
}

/** Plans: `items: [{ name, price, per, text, has: [], button: [text, url], chosen: 'Most take this' }]`. */
export function prices(o) {
    asked('prices', o, 'title', 'items');
    return { kind: 'prices', make: (ctx) => band(ctx, o, h`<ul class="cards ${columnsFor(o.items.length, 3)}">
${o.items.map((i) => h`<li class="card${i.chosen ? ' chosen' : ''}">${i.chosen && h`<p class="kicker">${i.chosen === true ? 'Most take this' : i.chosen}</p>`}<h3>${i.name}</h3><p class="price">${i.price}${i.per && h` <span>${i.per}</span>`}</p>${i.text && h`<p>${ctx.line(i.text)}</p>`}${i.has && h`<ul class="ticks">${i.has.map((t) => h`<li><span>${ctx.line(t)}</span></li>`)}</ul>`}${i.button && h`<p class="buttons"><a class="button${i.chosen ? '' : ' quiet'}" href="${i.button[1]}" aria-label="${i.button[0]}: ${i.name}">${i.button[0]}</a></p>`}</li>
`)}</ul>`) };
}

/** Questions that open: `items: [[question, answer]]`, answers in Markdown. */
export function questions(o) {
    asked('questions', o, 'title', 'items');
    return {
        kind: 'questions',
        make: (ctx) => band(ctx, o, h`<div class="questions">
${o.items.map(([q, a]) => h`<details><summary>${q}</summary><div class="flow">${ctx.text(a)}</div></details>
`)}</div>`),
        data: (ctx) => ({ '@type': 'FAQPage', mainEntity: o.items.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: ctx.plain(a) } })) }),
    };
}

/** Pictures with what is on them: `items: [{ picture, alt, text }]`. */
export function gallery(o) {
    asked('gallery', o, 'items');
    const columns = columnsFor(o.items.length, o.columns || 3), sizes = cardSizes(columns);
    return { kind: 'gallery', make: (ctx) => band(ctx, o, h`<ul class="cards gallery ${columns}">
${o.items.map((i) => h`<li><figure>${ctx.picture(i.picture, { alt: i.alt, sizes })}${i.text && h`<figcaption>${ctx.line(i.text)}</figcaption>`}</figure></li>
`)}</ul>`) };
}

/** What others said: `items: [{ text, who }]`. */
export function quotes(o) {
    asked('quotes', o, 'items');
    return { kind: 'quotes', make: (ctx) => band(ctx, o, h`<div class="cards quotes ${columnsFor(o.items.length, 3)}">
${o.items.map((i) => h`<figure class="card"><blockquote><p>${ctx.line(i.text)}</p></blockquote><figcaption>${i.who}</figcaption></figure>
`)}</div>`) };
}

/** Lists of things to look up, such as hours and where: `items: [{ title, rows: [[name, value]] } or { title, text }]`. */
export function facts(o) {
    asked('facts', o, 'title', 'items');
    return { kind: 'facts', make: (ctx) => band(ctx, o, h`<div class="facts ${columnsFor(o.items.length)}">
${o.items.map((i) => h`<div><h3>${i.title}</h3>${i.rows ? h`<dl>${i.rows.map(([k, v]) => h`<dt>${k}</dt><dd>${ctx.line(v)}</dd>`)}</dl>` : i.address ? h`<address>${i.address.map((l, n) => h`${n > 0 && raw('<br>')}${ctx.line(l)}`)}</address>` : h`<div class="flow">${ctx.text(i.text)}</div>`}</div>
`)}</div>`) };
}

/** Text in Markdown, as wide as a line is well read. */
export function text(o) {
    const { body, ...rest } = typeof o === 'string' ? { body: o } : o;
    if (!body) throw new Error('a section "text" needs body');
    return { kind: 'text', make: (ctx) => h`<section class="band${rest.soft ? ' soft' : ''}"><div class="wrap article flow">${rest.title && h`<h2 id="${ctx.id(rest.title)}">${ctx.line(rest.title)}</h2>
`}${ctx.text(body)}</div></section>
` };
}

/** One thing to do: `title`, `text`, `buttons`. */
export function call(o) {
    asked('call', o, 'title', 'buttons');
    return { kind: 'call', make: (ctx) => band(ctx, { soft: true, ...o }, buttons(o.buttons)) };
}

const FILLED = { name: 'name', email: 'email', phone: 'tel', tel: 'tel', organization: 'organization', address: 'street-address' };

/**
 * A form that is sent to `action` as a browser sends one; there is no script.
 * `mailto:me@example.org` opens the visitor's own mail, and the address stands
 * under it for whom that does nothing; `/answers/ask` is for answers.js.
 * `fields: [{ name, label, type (text email tel date number select textarea
 * check), hint, options, optional }]`, else name, email and message.
 */
export function contact(o) {
    asked('contact', o, 'title', 'action');
    const mail = /^mailto:/.test(o.action) && o.action.slice(7).replace(/\?.*$/, '');
    return { kind: 'contact', make: (ctx) => { const w = ctx.words, fields = o.fields || [{ name: 'name', label: w.yourName }, { name: 'email', label: w.yourEmail, type: 'email', hint: w.emailHint }, { name: 'message', label: w.about, type: 'textarea' }]; return band(ctx, o, h`<form class="form" action="${o.action}" method="${o.method || 'post'}"${attrs({ enctype: /^mailto:/.test(o.action) ? 'text/plain' : null })}>
${fields.map((f) => {
        const id = ctx.id(`field-${f.name}`), type = f.type || 'text', hint = f.hint && `${id}-hint`;
        const a = attrs({ id, name: f.name, required: !f.optional, 'aria-describedby': hint || null, autocomplete: f.autocomplete || FILLED[f.name] || null, min: f.min, max: f.max, maxlength: f.most });
        if (type === 'check') return h`<div class="check"><input type="checkbox" value="yes"${a}><label for="${id}">${ctx.line(f.label)}</label></div>
`;
        return h`<div class="field"><label for="${id}">${f.label}${f.optional && h` <span class="small">${w.optional}</span>`}</label>${hint && h`<p class="small" id="${hint}">${f.hint}</p>`}${type === 'textarea' ? h`<textarea rows="6"${a}></textarea>` : type === 'select' ? h`<select${a}>${f.options.map((v) => h`<option>${v}</option>`)}</select>` : h`<input type="${type}"${a}>`}</div>
`;
    })}${!/^[a-z]+:/i.test(o.action) && h`<div class="out" aria-hidden="true"><label>${w.leave} <input type="text" name="${TRAP}" tabindex="-1" autocomplete="off"></label></div>
`}<button class="button" type="submit">${o.button || w.send}</button>
</form>${mail && h`<p class="small after">${w.orWrite} <a href="mailto:${mail}">${mail}</a></p>`}`, { wide: true }); } };
}

/** The newest or the first things of a collection as cards: `from`, `count`, `order: 'newest'`. */
export function listing(o) {
    asked('listing', o, 'title', 'from');
    return { kind: 'listing', make: (ctx) => {
        const all = ctx.items(o.from), items = (o.only ? all.filter(o.only) : all).slice(0, o.count || 3), columns = columnsFor(items.length, o.columns || 3), sizes = cardSizes(columns);
        return band(ctx, o, h`<ul class="cards ${columns}">
${items.map((p) => card(ctx, p, sizes))}</ul>`);
    } };
}

/** The next dates of a collection of events: `from`, `count`. */
export function dates(o) {
    asked('dates', o, 'title', 'from');
    return { kind: 'dates', make: (ctx) => band(ctx, o, nextDates(ctx, o.from, o.count || 5)) };
}

/** A search field with its answers under it; the site needs `search: true`. One of them is on a page. */
export function finder(ctx, { label, within, head } = {}) {
    if (!ctx.site.options.search) throw new Error('searching needs the site\u2019s option search: true');
    if (ctx.needs.has('find')) throw new Error('a page can have one search field');
    ctx.needs.add('find');
    const id = ctx.id('find');
    return h`<form class="find" role="search"><label for="${id}">${label || ctx.words.searchFor}</label><input${attrs({ id, ...findAttrs(ctx, { within, head }) })}></form>
<noscript><p>${ctx.words.noScript}</p></noscript>
<p class="small" role="status" data-said></p>
<ul class="entries" data-found></ul>`;
}

/** Searching where one is, in all pages or in those under `within: '/breads/'`: `title`, `label`. */
export function find(o) {
    asked('find', o, 'title');
    return { kind: 'find', make: (ctx) => band(ctx, o, finder(ctx, { ...o, head: 'h3' })) };
}

/** A page as a card in a list. */
export const card = (ctx, p, sizes, tag = 'h3') => h`<li class="card">${p.picture && ctx.picture(p.picture, { alt: p.alt ?? '', sizes })}${raw(`<${tag}>`)}<a href="${p.path}">${p.title}</a>${raw(`</${tag}>`)}${p.description && h`<p>${p.description}</p>`}${(p.price || p.date) && h`<p class="small">${p.price ? p.price : h`<time datetime="${p.date}">${ctx.date(p.date)}</time>`}</p>`}</li>
`;
