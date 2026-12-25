// feeds.js — what a site says to machines: the sitemap, the feed, robots.txt,
// redirects, and the structured data of each kind of page.

import { escape, mapLinks } from './html.js';

export const day = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10));

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** A day as feeds write it (RFC 822). */
export function feedDay(d) {
    const t = new Date(`${day(d)}T00:00:00Z`), two = (n) => String(n).padStart(2, '0');
    return `${DAYS[t.getUTCDay()]}, ${two(t.getUTCDate())} ${MONTHS[t.getUTCMonth()]} ${t.getUTCFullYear()} 00:00:00 +0000`;
}

export function sitemap(pages, whole) {
    return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map((p) => `<url><loc>${escape(whole(p.path))}</loc>${p.updated || p.date ? `<lastmod>${day(p.updated || p.date)}</lastmod>` : ''}</url>`).join('\n')}
</urlset>
`;
}

/** The feed of a collection: all of each text, its addresses made whole. */
export function rss({ title, description, path, feed, items, lang, whole }) {
    const cdata = (s) => `<![CDATA[${s.replace(/\]\]>/g, ']]]]><![CDATA[>')}]]>`, full = (html) => mapLinks(html, (u) => (u.startsWith('/') && !u.startsWith('//') ? whole(u) : u));
    return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/">
<channel>
<title>${escape(title)}</title>
<link>${escape(whole(path))}</link>
<description>${escape(description || title)}</description>
<language>${escape(lang)}</language>
<atom:link href="${escape(whole(feed))}" rel="self" type="application/rss+xml"/>
${items.slice(0, 20).map((p) => `<item>
<title>${escape(p.title)}</title>
<link>${escape(whole(p.path))}</link>
<guid>${escape(whole(p.path))}</guid>
${p.date ? `<pubDate>${feedDay(p.date)}</pubDate>\n` : ''}${p.description ? `<description>${escape(p.description)}</description>\n` : ''}${p.body ? `<content:encoded>${cdata(full(String(p.body)))}</content:encoded>\n` : ''}</item>`).join('\n')}
</channel>
</rss>
`;
}

/** The same feed as Atom. Its times are whole ones, and each entry has an id that stays. */
export function atom({ title, description, path, feed, items, lang, whole, author }) {
    const full = (html) => mapLinks(html, (u) => (u.startsWith('/') && !u.startsWith('//') ? whole(u) : u)), time = (d) => `${day(d)}T00:00:00Z`, some = items.slice(0, 20), dates = some.map((p) => p.updated || p.date).filter(Boolean).map(day).sort(), last = dates.at(-1) || '2000-01-01';
    return `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="${escape(lang)}">
<title>${escape(title)}</title>
${description ? `<subtitle>${escape(description)}</subtitle>\n` : ''}<id>${escape(whole(path))}</id>
<link href="${escape(whole(path))}"/>
<link rel="self" type="application/atom+xml" href="${escape(whole(feed))}"/>
<updated>${time(last)}</updated>
<author><name>${escape(author)}</name></author>
${some.map((p) => `<entry>
<title>${escape(p.title)}</title>
<id>${escape(whole(p.path))}</id>
<link href="${escape(whole(p.path))}"/>
<updated>${time(p.updated || p.date || last)}</updated>
${p.date ? `<published>${time(p.date)}</published>\n` : ''}${p.author ? `<author><name>${escape(p.author)}</name></author>\n` : ''}${p.description ? `<summary>${escape(p.description)}</summary>\n` : ''}${p.body ? `<content type="html">${escape(full(String(p.body)))}</content>\n` : ''}</entry>`).join('\n')}
</feed>
`;
}

export const robots = (sitemaps) => `User-agent: *\nAllow: /\n${sitemaps.map((s) => `Sitemap: ${s}\n`).join('')}`;

/** A page that sends on to another, for a host that has no redirects of its own. */
export const onward = (to, whole, lang) => `<!DOCTYPE html>
<html lang="${escape(lang)}"><head><meta charset="utf-8"><title>This page has moved</title><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="0; url=${escape(to)}"><link rel="canonical" href="${escape(whole)}"><meta name="robots" content="noindex"></head>
<body><main><h1>This page has moved</h1><p><a href="${escape(to)}">Go to where it is now</a></p></main></body></html>
`;

const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ''));

/** What a page is, in schema.org's words: a list for its `@graph`. */
export function structured(site, page, { whole, trail, picture }) {
    const o = site.options, out = [], publisher = o.organization ? { '@id': whole('/#who') } : undefined;
    if (page.path === '/') {
        out.push(clean({ '@type': 'WebSite', name: o.name, url: whole('/'), description: o.description, inLanguage: o.lang, publisher }));
        if (o.organization) out.push(clean({ '@type': 'Organization', '@id': whole('/#who'), name: o.name, url: whole('/'), image: picture, ...o.organization }));
    }
    if (trail.length > 1) out.push({ '@type': 'BreadcrumbList', itemListElement: trail.map((t, i) => ({ '@type': 'ListItem', position: i + 1, name: t.title, item: whole(t.path) })) });
    if (page.layout === 'article' && page.date) out.push(clean({ '@type': 'BlogPosting', headline: page.title, description: page.description, datePublished: day(page.date), dateModified: day(page.updated || page.date), author: { '@type': page.author || !o.organization ? 'Person' : 'Organization', name: page.author || o.author || o.name }, image: picture, mainEntityOfPage: whole(page.path), publisher: o.organization ? { '@type': 'Organization', name: o.name, url: whole('/') } : undefined }));
    if (page.layout === 'docs') out.push(clean({ '@type': 'TechArticle', headline: page.title, description: page.description, mainEntityOfPage: whole(page.path), dateModified: page.updated && day(page.updated) }));
    if (page.layout === 'product') out.push(clean({ '@type': 'Product', name: page.title, description: page.description, image: picture, offers: page.amount === undefined ? undefined : { '@type': 'Offer', price: String(page.amount), priceCurrency: page.currency || o.currency || 'EUR', availability: `https://schema.org/${page.sold ? 'OutOfStock' : 'InStock'}`, url: whole(page.path) } }));
    return out;
}
