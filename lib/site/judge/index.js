// judge — lays every page of a site out at four widths, light and dark, and says
// in sentences what would trouble whoever comes to it.

import { linksOf } from '../html.js';
import { partsOf, readSheet, rulesIn } from '../sheet.js';
import { Frame, fileAt } from './frame.js';
import { look, needsPixels } from './look.js';
import { Rules, document_, files, heavy, kb } from './read.js';
import { kindOf, placeOf, selectorOf } from './place.js';

export const WIDTHS = [360, 768, 1280, 1920];
/** What can be found, for `only` and `fine`. */
export const FAULTS = { sideways: 'the page scrolls sideways', cut: 'text is cut off', spill: 'text goes out of its box', over: 'text lies over text', target: 'too small to press', contrast: 'too pale', small: 'letters too small', long: 'lines too long', spacing: 'spaces off the scale', orphan: 'a card alone in a row', focus: 'the focus cannot be seen', order: 'the keyboard goes otherwise than the eye', headings: 'headings out of order', alt: 'pictures without words', label: 'things without a name', id: 'ids twice or missing', lang: 'no language', landmark: 'no main part', jump: 'the layout shifts', link: 'addresses that lead nowhere', meta: 'title, description and the like', data: 'structured data', weight: 'too heavy', unused: 'rules without a use' };
const RANK = { error: 0, warning: 1, note: 2 };

const list = (a) => (a.length < 2 ? String(a[0] ?? '') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);
const upper = (s) => s[0].toUpperCase() + s.slice(1);

class Findings {
    constructor(fine, only) {
        this.by = new Map();
        for (const f of [...(only || []), ...fine.map((x) => (typeof x === 'string' ? x : x.fault))]) if (!FAULTS[f]) throw new Error(`no fault is called ${f}; there are ${Object.keys(FAULTS).join(', ')}`);
        this.pass = (f) => (!only || only.includes(f.fault)) && !fine.some((x) => (typeof x === 'string' ? x === f.fault : x.fault === f.fault && (!x.page || x.page === f.page) && (!x.selector || f.matches?.(x.selector))));
    }

    /** A finding, or one more place, width or side of one that is there. */
    add(f, key) {
        if (!this.pass(f)) return;
        const k = `${f.fault}|${key}`, had = this.by.get(k);
        if (!had) { this.by.set(k, { ...f, pages: new Set([f.page]), widths: new Set(f.width ? [f.width] : []), sides: new Set(f.side ? [f.side] : []), places: new Set([`${f.page} ${f.selector}`]) }); return; }
        had.pages.add(f.page);
        if (f.width) had.widths.add(f.width);
        if (f.side) had.sides.add(f.side);
        had.places.add(`${f.page} ${f.selector}`);
        if (RANK[f.severity] < RANK[had.severity]) Object.assign(had, { severity: f.severity, what: f.what, page: f.page, selector: f.selector });
    }

    done(sides, pages) {
        return [...this.by.values()].map(({ matches, width, side, places, ...f }) => {
            const on = [...f.pages], widths = [...f.widths].sort((a, b) => a - b), dark = [...f.sides], more = new Set([...places].map((p) => p.split(' ').slice(1).join(' '))).size - 1;
            const where = `${on.length === 1 ? on[0] : on.length === pages ? 'every page' : `${on[0]} and ${on.length - 1} more`}${widths.length ? ` at ${list(widths)} px` : ''}${dark.length && dark.length < sides ? `, ${dark[0]}` : ''}`;
            return { fault: f.fault, severity: f.severity, what: f.what, where, page: f.page, selector: f.selector, more, pages: on, widths, sides: dark, ...(f.better ? { better: f.better } : {}), ...(f.url !== undefined ? { url: f.url } : {}) };
        }).sort((a, b) => RANK[a.severity] - RANK[b.severity] || b.pages.length - a.pages.length || (a.page < b.page ? -1 : a.page > b.page ? 1 : 0));
    }
}

/** What was said, as lines to read. */
export function textOf(report) {
    const count = (s) => report.faults.filter((f) => f.severity === s).length, some = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
    const head = `${report.site}: ${some(report.pages, 'page')} at ${list(report.widths)} px, ${report.sides.join(' and ')}. ${report.faults.length ? `${some(count('error'), 'error')}, ${some(count('warning'), 'warning')}, ${some(count('note'), 'note')}.` : 'Nothing was found.'}`;
    return [head, ...report.faults.map((f) => `${f.severity.padEnd(7)} ${f.fault.padEnd(8)} ${f.where}: ${f.what}${f.more > 0 ? ` (and ${f.more} more like it)` : ''}${f.selector ? `  [${f.selector}]` : ''}`)].join('\n');
}

/**
 * Judges a site: what `site()`, its `build()`, `readSite()` or `mend()` gives.
 *
 * Gives `{ ok, faults, text, weights, ... }`: `ok` when there is no error and no
 * warning, `faults` the worst first, each `{ fault, severity, what, where, page,
 * selector, more, pages, widths, sides }`; one that shows in many places, widths
 * or pages is one fault. `text` is all of it to be read.
 *
 * `widths`, `sides` (`['light', 'dark']`), `pages` (a function or a list of
 * paths), `only` and `fine` (faults, or `{ fault, page, selector }` for what is
 * meant to be so) say what is looked at.
 */
export async function judge(given, { widths = WIDTHS, sides, pages, only, fine = [], progress } = {}) {
    const built = given.build ? given.build() : given, css = [...built.files].filter(([f]) => f.endsWith('.css')).map(([, t]) => t).join('\n');
    const dark = /prefers-color-scheme\s*:\s*dark/.test(css) || built.pages.some((p) => /<style[\s\S]*prefers-color-scheme\s*:\s*dark/.test(built.files.get(p.file))), used = sides || (dark ? ['light', 'dark'] : ['light']);
    const chosen = built.pages.filter((p) => !pages || (typeof pages === 'function' ? pages(p) : pages.includes(p.path))), found = new Findings(fine, only), rules = new Rules(), frame = new Frame(built);
    if (!chosen.length) throw new Error('there is no page to judge');
    const names = new Set(chosen.map((p) => p.path));
    const weights = files(built, (fault, severity, page, what, more = {}) => { if (names.has(page.path)) found.add({ fault, severity, what: `The page ${what}`, page: page.path, selector: null, ...more }, `${page.path}|${what}`); }).filter((w) => names.has(w.page));
    for (const f of built.design?.faults || []) found.add({ fault: 'contrast', severity: 'error', what: `The design's colours: ${f}`, page: chosen[0].path, selector: null }, f);

    try {
        for (const page of chosen) {
            progress?.(page.path);
            const sources = linksOf(built.files.get(page.file)).filter((l) => l.tag === 'img' && l.attr === 'src').map((l) => l.url);
            for (const side of used) {
                await frame.open(page, side === 'dark');
                const { doc, win } = frame, numbers = new Map(), first = side === used[0], images = [...doc.querySelectorAll('img')];
                for (const s of frame.sheets) rules.add(s.file, s.css);
                const own = [...doc.querySelectorAll('style')].filter((s) => !s.hasAttribute('data-judge')).map((s) => s.textContent).join('\n');
                const live = [...rulesIn(readSheet(own))].map((r) => ({ ...r, parts: partsOf(r.selector) }));
                const view = {
                    doc, win, built, page, dark: side === 'dark', spaces: built.design?.spaces || null, rules: live, rtl: win.getComputedStyle(doc.documentElement).direction === 'rtl',
                    number: (el) => { if (!numbers.has(el)) numbers.set(el, numbers.size); return numbers.get(el); },
                    place: placeOf, kind: kindOf, sourceOf: (img) => sources[images.indexOf(img)] || null,
                };
                view.say = (fault, severity, el, what, { key, better } = {}) => {
                    const whole = el === doc.documentElement, selector = whole ? null : selectorOf(el);
                    found.add({ fault, severity, what: whole ? `The page ${what}` : `${upper(placeOf(el))} ${what}`, page: page.path, selector, width: view.width, side: view.width ? side : null, better, matches: (s) => el.matches(s) }, key || `${kindOf(el)}|${/^(alt|label|headings|id|jump|cut|over)$/.test(fault) ? selector : ''}`);
                };
                if (first) {
                    await frame.size(1280);
                    view.width = 0;
                    document_(view);
                    heavy(view);
                    rules.test(doc);
                }
                for (const width of widths) {
                    await frame.size(width);
                    view.width = width;
                    view.whole = first;
                    view.first = width === widths.at(-1);
                    view.pixels = needsPixels(doc, win) ? await frame.picture(width) : null;
                    look(view);
                }
            }
        }
    } finally { frame.close(); }

    const left = chosen.length === built.pages.length ? rules.left() : [], bytes = left.reduce((n, r) => n + r.length, 0);
    if (left.length) found.add({ fault: 'unused', severity: bytes > 8192 && bytes > rules.bytes * 0.3 ? 'warning' : 'note', what: `The sheets have ${left.length} rule${left.length > 1 ? 's' : ''} that no page has a use for (${kb(bytes)} of ${kb(rules.bytes)}): ${left.slice(0, 6).map((r) => r.selector.split(',')[0]).join('  ')}${left.length > 6 ? '  \u2026' : ''}`, page: chosen[0].path, selector: null }, 'all');
    const faults = found.done(used.length, chosen.length), report = { site: built.name, pages: chosen.length, widths, sides: used, ok: !faults.some((f) => f.severity !== 'note'), faults, weights };
    report.text = textOf(report);
    return report;
}

export { Frame, fileAt };
