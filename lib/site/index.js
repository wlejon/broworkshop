// index.js — websites made by code, and judged before a person sees them. See README.md.
//
//     import { features, hero, judge, site, writeSite } from '/lib/site/index.js';
//     const s = site({ name: 'Corner', url: 'https://corner.example', design: { look: 'warm' },
//         pages: { '/': { title: 'Bread', sections: [hero({ title: 'Bread, by hand' })] } } });
//     const report = await judge(s);
//     console.log(report.text);
//     if (report.ok) writeSite(s.build(), 'D:/out/corner');

export { site } from './site.js';
export { FACES, LOOKS, SPACES, design, designCSS } from './design.js';
export { call, columnsFor, contact, dates, facts, features, find, gallery, hero, listing, prices, questions, quotes, text } from './sections.js';
export { attrs, escape, h, raw, slug } from './html.js';
export { frontMatter, markdown } from './markdown.js';
export { contrast, fromOklch, hexOf, nearest, parseColor, solve, toOklch } from './color.js';
export { filesIn, readFolder, readSite, readTexts, siteOf, writeSite } from './folder.js';
export { FAULTS, Frame, WIDTHS, fileAt, judge } from './judge/index.js';
export { mend } from './mend.js';
export { compare } from './compare.js';
export { serve } from './serve.js';
export { answers, formsOf } from './answers.js';
export { crawl, watch } from './watch.js';
