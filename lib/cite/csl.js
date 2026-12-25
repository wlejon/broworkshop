// csl.js — a style of citing (CSL, the Citation Style Language) put to work.
//
// A style is a tree of `[tag, attributes, ...children]`, as styles.js writes them
// and `readStyle` makes of a .csl file. An item is CSL-JSON (read.js). What is
// written is a list of runs, `{ text, em, strong, sup, sub, caps }`.
//
// Of CSL there is: text, number, date, names with et-al, labels and substitutes,
// groups, macros, choose, sorting, year letters, numbers and their ranges, and
// terms of the languages in terms.js. Notes that refer to earlier notes
// (`position`) and names added to tell people apart are not.

import { ORDINALS, termsOf } from './terms.js';

const LOOKS = [['font-style', 'italic', 'em'], ['font-weight', 'bold', 'strong'], ['vertical-align', 'sup', 'sup'], ['vertical-align', 'sub', 'sub'], ['font-variant', 'small-caps', 'caps']];

export const plainOf = (runs) => runs.map((r) => r.text).join('');

/** A .csl file's text as a tree. */
export function readStyle(xml) {
    const page = new DOMParser().parseFromString(String(xml), 'text/xml'), root = page.documentElement;
    if (!root || !/^(\w+:)?style$/i.test(root.tagName)) throw new Error('this is no CSL style');
    const walk = (el) => {
        const attrs = {};
        for (const a of el.attributes) if (!/^xmlns/.test(a.name)) attrs[a.name] = a.value;
        const kids = [...el.childNodes].filter((c) => c.nodeType === 1).map(walk);
        if (!kids.length && el.textContent.trim()) kids.push(el.textContent);
        return [el.tagName.replace(/^\w+:/, ''), attrs, ...kids];
    };
    const tree = walk(root);
    const parent = kidsOf(kidsOf(tree).find((k) => k[0] === 'info') || []).find((k) => k[0] === 'link' && k[1].rel === 'independent-parent');
    if (parent) throw new Error(`this style only points to another one: ${parent[1].href}`);
    if (!kidsOf(tree).some((k) => k[0] === 'citation')) throw new Error('this style says nothing of citations');
    return tree;
}

const kidsOf = (n) => n.slice(2).filter(Array.isArray);
const titleOf = (tree) => kidsOf(kidsOf(tree).find((k) => k[0] === 'info') || []).find((k) => k[0] === 'title')?.[2] || '';

// ── Runs ───────────────────────────────────────────────────────

/** Words with `<i>`, `<b>`, `<sup>` and `<sub>` in them, as titles in CSL-JSON have. */
function runsOf(string) {
    const out = [], on = {};
    for (const part of String(string).split(/(<\/?(?:i|b|sup|sub)>)/i)) {
        const tag = /^<(\/?)(i|b|sup|sub)>$/i.exec(part);
        if (tag) on[{ i: 'em', b: 'strong', sup: 'sup', sub: 'sub' }[tag[2].toLowerCase()]] = !tag[1];
        else if (part) out.push({ text: part, ...Object.fromEntries(Object.entries(on).filter(([, v]) => v)) });
    }
    return out;
}

const plain = (text) => (text ? [{ text }] : []);

/** Runs with the looks, case, quotes and affixes that attributes ask for. */
function dressed(runs, a, ctx) {
    if (!runs.length) return runs;
    let out = runs;
    if (a['strip-periods'] === 'true') out = out.map((r) => ({ ...r, text: r.text.replace(/\./g, '') }));
    if (a['text-case']) out = cased(out, a['text-case']);
    for (const [name, value, key] of LOOKS) {
        if (a[name] === value) out = out.map((r) => ({ ...r, [key]: key === 'em' ? !r.em : true }));
        else if (a[name] === 'normal') out = out.map((r) => ({ ...r, [key]: false }));
    }
    if (a.quotes === 'true') out = [{ text: ctx.terms.quotes[0] }, ...out, { text: ctx.terms.quotes[1], close: true }];
    if (a.prefix) out = [{ text: a.prefix }, ...out];
    if (a.suffix) out = [...out, { text: a.suffix }];
    return out;
}

const SMALL = new Set('a an and as at but by down for from in into nor of on onto or over so the till to up via with yet'.split(' '));

function cased(runs, how) {
    let first = true;
    return runs.map((r) => {
        let { text } = r;
        if (how === 'lowercase') text = text.toLowerCase();
        else if (how === 'uppercase') text = text.toUpperCase();
        else if (how === 'title') {
            text = text.replace(/[\p{L}\p{N}][\p{L}\p{N}'’]*/gu, (w, at) => {
                const small = SMALL.has(w) && !first && !/[:?!.]\s*$/.test(text.slice(0, at));
                first = false;
                return small ? w : w[0].toUpperCase() + w.slice(1);
            });
        } else if (first && /^(capitalize-first|sentence|capitalize-all)$/.test(how)) {
            text = text.replace(/\p{L}/u, (c) => c.toUpperCase());
            first = !/\p{L}/u.test(text);
            if (how === 'capitalize-all') text = text.replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase());
        }
        return { ...r, text };
    });
}

/** Lists of runs with `by` between those that say something. */
function strung(lists, by) {
    const out = [];
    for (const l of lists) {
        if (!l.length) continue;
        if (out.length && by) out.push({ text: by });
        out.push(...l);
    }
    return out;
}

const LOOK_KEYS = ['em', 'strong', 'sup', 'sub', 'caps'];
const sameLook = (a, b) => LOOK_KEYS.every((k) => !!a[k] === !!b[k]);

/** Neighbours made one, signs that came twice written once, and a stop or comma put inside a closing quote where the language does so. */
function tidied(runs, inside) {
    let list = runs.filter((r) => r.text).map((r) => ({ ...r }));
    if (inside) {
        for (let i = 0; i + 1 < list.length; i++) {
            const m = list[i].close && /^[.,]/.exec(list[i + 1].text);
            if (!m) continue;
            const before = list[i - 1];
            if (before && !/[.,?!]$/.test(before.text)) before.text += m[0];
            list[i + 1].text = list[i + 1].text.slice(1);
        }
        list = list.filter((r) => r.text);
    }
    for (let i = 0; i + 1 < list.length; i++) {
        const end = list[i].text.at(-1), next = list[i + 1];
        const past = list[i].close && i ? list[i - 1].text.at(-1) : end;
        if (/[.?!,;:]/.test(past)) next.text = next.text.replace(past === ',' || past === ';' ? /^[,;:]/ : past === ':' ? /^[.,:]/ : past === '.' ? /^\./ : /^[.,]/, '');
        if (/\s/.test(end)) next.text = next.text.replace(/^ +/, '');
    }
    const out = [];
    for (const r of list) {
        const text = r.text.replace(/\.{2}(?!\.)/g, '.').replace(/ {2,}/g, ' ').replace(/,,/g, ',').replace(/ ([,;])/g, '$1'), last = out.at(-1);
        if (!text) continue;
        if (last && sameLook(last, r)) last.text += text;
        else out.push({ text, ...Object.fromEntries(LOOK_KEYS.filter((k) => r[k]).map((k) => [k, true])) });
    }
    return out;
}

// ── One item ───────────────────────────────────────────────────

const particle = (n) => [n['dropping-particle'], n['non-dropping-particle']].filter(Boolean).join(' ');

function initialsOf(given, sign, hyphen) {
    return given.split(/\s+/).filter(Boolean).map((part) => part.split('-').map((p) => (/^\p{Ll}/u.test(p) ? p : `${[...p.replace(/\./g, '')][0] || ''}${sign.trimEnd()}`)).join(hyphen ? '-' : '')).join(/\s$/.test(sign) ? ' ' : '');
}

class Writer {
    constructor(processor, item, extra) {
        Object.assign(this, { p: processor, item, extra, terms: processor.terms, used: false, names: null });
    }

    value(name) {
        const { item, extra } = this;
        if (name === 'locator') return extra.locator || '';
        if (name === 'citation-number') return extra.number ? String(extra.number) : '';
        if (name === 'year-suffix') return extra.letter || '';
        if (name === 'page-first') return String(item.page || '').split(/[-\u2013,]/)[0].trim();
        const v = item[name] ?? (name === 'title-short' ? item.shortTitle : undefined);
        return v === undefined || v === null || typeof v === 'object' ? '' : String(v);
    }

    has(name) {
        const v = this.item[name];
        return this.value(name) !== '' || (Array.isArray(v) ? v.length > 0 : !!v && typeof v === 'object' && !!(v['date-parts']?.[0]?.[0] || v.literal || v.raw));
    }

    all(kids, by = '') { return strung(kids.map((k) => this.one(k)), by); }

    one(n) {
        const [tag, a] = n;
        switch (tag) {
            case 'text': return this.text(a);
            case 'number': return this.number(a);
            case 'label': return this.label(a);
            case 'date': return this.date(n);
            case 'names': return this.nameList(n);
            case 'group': return this.group(n);
            case 'choose': {
                const branch = kidsOf(n).find((b) => b[0] === 'else' || this.holds(b[1]));
                return branch ? this.all(kidsOf(branch)) : [];
            }
        }
        return [];
    }

    /** A group is only written when a variable in it said something, or it asked for none. */
    group(n) {
        const outer = [this.asked, this.used];
        this.asked = this.used = false;
        const runs = this.all(kidsOf(n), n[1].delimiter), said = !this.asked || this.used;
        this.asked = outer[0] || this.asked;
        this.used = outer[1] || this.used;
        return said ? dressed(runs, n[1], this) : [];
    }

    took(runs) {
        this.asked = true;
        if (runs.length) this.used = true;
        return runs;
    }

    text(a) {
        if (a.macro) {
            const m = this.p.macros[a.macro];
            return m ? dressed(this.all(kidsOf(m)), a, this) : [];
        }
        if (a.term) return dressed(plain(this.p.term(a.term, a.form, a.plural === 'true')), a, this);
        if (a.value !== undefined) return dressed(plain(a.value), a, this);
        if (!a.variable) return [];
        let v = a.form === 'short' ? this.value(`${a.variable}-short`) || this.value(a.variable) : this.value(a.variable);
        if (a.variable === 'page' || a.variable === 'locator') v = v.replace(/\s*(?:--|[-\u2013])\s*/g, '\u2013');
        if (a.variable === 'DOI') v = v.replace(/^https?:\/\/(dx\.)?doi\.org\//i, '');
        return this.took(dressed(runsOf(v), a, this));
    }

    number(a) {
        const v = this.value(a.variable), n = Number(v);
        let text = v.replace(/\s*(?:--|-)\s*/g, '\u2013');
        if (a.form === 'ordinal' && Number.isInteger(n) && n > 0) text = ORDINALS[this.p.language]?.(n) || `${n}.`;
        else if (a.form === 'long-ordinal' && n > 0 && n <= 10 && this.p.language === 'en') text = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'][n - 1];
        else if (a.form === 'roman' && n > 0) text = roman(n);
        return this.took(dressed(plain(text), a, this));
    }

    label(a) {
        const { variable } = a, v = this.value(variable), name = variable === 'locator' ? this.extra.label || 'page' : variable;
        if (!v) return [];
        const many = a.plural === 'always' || (a.plural !== 'never' && (/^number-of/.test(variable) ? Number(v) !== 1 : /\d\s*(?:[-\u2013,&]|and)\s*\d/.test(v)));
        return dressed(plain(this.p.term(name, a.form, many)), a, this);
    }

    holds(a) {
        const tests = [], list = (s) => s.split(/\s+/).filter(Boolean);
        for (const t of list(a.type || '')) tests.push(this.item.type === t);
        for (const v of list(a.variable || '')) tests.push(this.has(v));
        for (const v of list(a['is-numeric'] || '')) tests.push(/^\D?\d+\D?(\s*[-\u2013,&]\s*\d+)*$/.test(this.value(v)));
        for (const v of list(a['is-uncertain-date'] || '')) tests.push(!!this.item[v]?.circa);
        for (const l of list(a.locator || '')) tests.push(!!this.extra.locator && (this.extra.label || 'page') === l);
        for (const p of list(a.position || '')) tests.push(p === 'first' && !!this.extra.cite);
        if (a.disambiguate) tests.push(false);
        const match = a.match || 'all';
        return match === 'any' ? tests.some(Boolean) : match === 'none' ? !tests.some(Boolean) : tests.length > 0 && tests.every(Boolean);
    }

    // ── Dates ──

    date(n) {
        const [, a] = n, d = this.item[a.variable];
        if (!d) return this.took([]);
        const parts = d['date-parts']?.filter((p) => p?.[0]) || [];
        if (!parts.length) return this.took(dressed(plain(String(d.literal || d.raw || '')), a, this));
        const given = kidsOf(n).filter((k) => k[0] === 'date-part'), wanted = a['date-parts'] || 'year-month-day';
        // A date by its form is written as the language writes it.
        const kids = a.form ? this.p.dateForm(a.form).filter((k) => wanted.split('-').includes(k[1].name)).map((k) => ['date-part', { ...k[1], ...given.find((g) => g[1].name === k[1].name)?.[1] }]) : given;
        // The letter that tells two works of a year apart goes on the first year, unless the style has a place for it.
        let letter = a.variable === 'issued' && !this.lettered && !this.p.placesLetter && kids.some((k) => k[1].name === 'year') ? this.extra.letter || '' : '';
        if (letter) this.lettered = true;
        const say = (p) => strung(kids.map((k) => {
            const own = k[1].name === 'year' ? letter : '';
            if (own) letter = '';
            return dressed(plain(this.datePart(k[1], p) + own), k[1], this);
        }), a.delimiter).map((r) => ({ ...r }));
        let runs = say(parts[0]);
        if (parts[1]) {
            const years = parts[0][0] === parts[1][0] && kids.length === 1;
            runs = years ? runs : [...runs, { text: '\u2013' }, ...say(parts[1])];
        }
        // A date without a day or month leaves what stood round those.
        if (runs.length) {
            runs[0].text = runs[0].text.replace(/^[\s,]+/, '');
            runs[runs.length - 1].text = runs[runs.length - 1].text.replace(/[\s,]+$/, '');
        }
        return this.took(dressed(runs.filter((r) => r.text), a, this));
    }

    datePart({ name, form }, [year, month, day]) {
        if (name === 'year') return year < 0 ? `${-year} ${this.p.term('bc') || 'BC'}` : form === 'short' ? String(year).slice(-2) : String(year);
        if (name === 'month') {
            if (!month) return '';
            if (form === 'numeric') return String(month);
            if (form === 'numeric-leading-zeros') return String(month).padStart(2, '0');
            return this.p.month(Number(month), form === 'short');
        }
        return !day ? '' : form === 'numeric-leading-zeros' ? String(day).padStart(2, '0') : form === 'ordinal' ? ORDINALS[this.p.language]?.(Number(day)) || `${day}.` : String(day);
    }

    // ── People ──

    nameList(n) {
        const [, a] = n, kids = kidsOf(n), inherited = this.names, spec = {
            name: kids.find((k) => k[0] === 'name') || inherited?.name || ['name', {}], label: kids.find((k) => k[0] === 'label') || (inherited && !kids.some((k) => k[0] === 'name') ? inherited.label : null),
            labelFirst: kids.findIndex((k) => k[0] === 'label') >= 0 && kids.findIndex((k) => k[0] === 'label') < kids.findIndex((k) => k[0] === 'name'), etal: kids.find((k) => k[0] === 'et-al') || inherited?.etal || ['et-al', {}],
        };
        let variables = (a.variable || '').split(/\s+/).filter((v) => this.item[v]?.length);
        // Who edited what they translated is said once.
        const both = variables.length === 2 && variables.includes('editor') && variables.includes('translator') && JSON.stringify(this.item.editor) === JSON.stringify(this.item.translator) && this.p.term('editortranslator');
        if (both) variables = ['editor'];
        const lists = variables.filter((v) => !this.extra.said?.has(v)).map((v) => {
            const people = this.item[v], runs = this.people(people, spec);
            if (spec.name[1].form === 'count') return runs;
            const label = spec.label ? dressed(plain(this.p.term(both ? 'editortranslator' : v, spec.label[1].form, people.length > 1)), spec.label[1], this) : [];
            return spec.labelFirst ? [...label, ...runs] : [...runs, ...label];
        });
        const runs = strung(lists, a.delimiter ?? this.p.options['names-delimiter'] ?? ', ');
        if (runs.length) return this.took(dressed(runs, a, this));
        const instead = kids.find((k) => k[0] === 'substitute');
        if (instead) {
            this.names = spec;
            for (const k of kidsOf(instead)) {
                const other = this.one(k);
                if (!other.length) continue;
                this.names = inherited;
                // What stands for the author is not said again as itself.
                if (k[0] === 'names' && this.extra.said) for (const v of k[1].variable.split(/\s+/)) this.extra.said.add(v);
                return this.took(dressed(other, a, this));
            }
            this.names = inherited;
        }
        return this.took([]);
    }

    people(people, { name: [, own, ...parts], etal }) {
        const o = { ...this.p.options, ...this.extra.options, ...own }, form = own.form || o['name-form'] || 'long', by = own.delimiter ?? o['name-delimiter'] ?? ', ';
        const least = Number(o['et-al-min']) || Infinity, first = Number(o['et-al-use-first']) || 1, cutShort = people.length >= least && first < people.length;
        if (form === 'count') return [{ text: String(cutShort ? first : people.length) }];
        const family = parts.find((k) => k[0] === 'name-part' && k[1].name === 'family')?.[1], given = parts.find((k) => k[0] === 'name-part' && k[1].name === 'given')?.[1];
        const say = (n, i) => {
            if (n.literal) return dressed(plain(n.literal), family || {}, this);
            const long = form !== 'short', nonDrop = n['non-dropping-particle'], sort = o['name-as-sort-order'], turned = long && (sort === 'all' || (sort === 'first' && i === 0));
            let g = long && n.given ? (o['initialize-with'] !== undefined && o.initialize !== 'false' ? initialsOf(n.given, o['initialize-with'], o['initialize-with-hyphen'] !== 'false') : n.given) : '';
            if (turned && n['dropping-particle']) g = [g, n['dropping-particle']].filter(Boolean).join(' ');
            const last = dressed(plain([turned || !long ? nonDrop : particle(n), n.family].filter(Boolean).join(' ')), family || {}, this), front = dressed(plain(g), given || {}, this), end = long && n.suffix ? n.suffix : '';
            if (turned) return strung([last, front, plain(end)], o['sort-separator'] ?? ', ');
            return [...strung([front, last], ' '), ...(end ? [{ text: ` ${end}` }] : [])];
        };
        const shown = cutShort ? people.slice(0, first) : people, lists = shown.map(say), and = o.and && !cutShort ? (o.and === 'symbol' ? '&' : this.p.term('and')) : '';
        const before = (rule, n) => rule === 'always' || (rule !== 'never' && (rule === 'after-inverted-name' ? o['name-as-sort-order'] === 'all' || (o['name-as-sort-order'] === 'first' && n === 1) : n > 1));
        if (cutShort) {
            const runs = strung(lists, by);
            if (o['et-al-use-last'] === 'true' && people.length > first + 1) return [...runs, { text: `${by}\u2026 ` }, ...say(people.at(-1), people.length - 1)];
            return [...runs, { text: before(o['delimiter-precedes-et-al'], first) ? by : ' ' }, ...dressed(plain(this.p.term(etal[1].term || 'et-al')), etal[1], this)];
        }
        if (!and || lists.length < 2) return strung(lists, by);
        return [...strung(lists.slice(0, -1), by), { text: `${before(o['delimiter-precedes-last'], lists.length - 1) ? by : ' '}${and} `.replace(/ {2,}/g, ' ') }, ...lists.at(-1)];
    }
}

function roman(n) {
    let out = '';
    for (const [v, s] of [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']]) while (n >= v) {
        out += s;
        n -= v;
    }
    return out;
}

const letterOf = (i) => (i < 26 ? String.fromCharCode(97 + i) : letterOf(Math.floor(i / 26) - 1) + letterOf(i % 26));

// ── A whole document ───────────────────────────────────────────

export class Processor {
    /** `style` is a tree; `items` are CSL-JSON, by id. */
    constructor(style, items, language = 'en') {
        const kids = kidsOf(style), get = (tag) => kids.find((k) => k[0] === tag);
        this.items = items;
        this.name = titleOf(style);
        this.language = /^[a-z]{2}/i.exec(style[1]['default-locale'] || language || 'en')?.[0].toLowerCase() || 'en';
        this.terms = termsOf(this.language);
        this.macros = Object.fromEntries(kids.filter((k) => k[0] === 'macro').map((m) => [m[1].name, m]));
        this.options = style[1];
        this.citation = get('citation');
        this.bibliography = get('bibliography');
        this.own = {};
        for (const l of kids.filter((k) => k[0] === 'locale' && (!k[1]['xml:lang'] || k[1]['xml:lang'].toLowerCase().startsWith(this.language)))) this.localTerms(l);
        const say = JSON.stringify(this.citation);
        this.numeric = say.includes('citation-number');
        this.placesLetter = JSON.stringify(style).includes('"variable":"year-suffix"');
    }

    localTerms(l) {
        for (const t of kidsOf(kidsOf(l).find((k) => k[0] === 'terms') || [])) {
            const kids = kidsOf(t), one = kids.find((k) => k[0] === 'single')?.[2], many = kids.find((k) => k[0] === 'multiple')?.[2];
            this.own[`${t[1].name} ${t[1].form || 'long'}`] = [one ?? t[2] ?? '', many ?? one ?? t[2] ?? ''];
        }
    }

    term(name, form = 'long', plural = false) {
        // A form that is not there is the next longer one.
        const order = { long: ['long'], short: ['short', 'long'], symbol: ['symbol', 'short', 'long'], verb: ['verb', 'long'], 'verb-short': ['verb-short', 'verb', 'long'] }[form || 'long'] || ['long'];
        for (const f of order) {
            const found = this.own[`${name} ${f}`] || this.terms[`${name} ${f}`];
            if (found) return Array.isArray(found) ? found[plural ? 1 : 0] : found;
        }
        return '';
    }

    month(n, short) { return this.terms[short ? 'months' : 'longMonths'][n - 1] || ''; }

    dateForm(form) {
        const { language: l } = this, part = (name, attrs) => ['date-part', { name, ...attrs }];
        if (form === 'numeric') return l === 'en' ? [part('month', { form: 'numeric-leading-zeros', suffix: '/' }), part('day', { form: 'numeric-leading-zeros', suffix: '/' }), part('year')] : [part('day', { form: 'numeric-leading-zeros', suffix: l === 'de' ? '.' : '/' }), part('month', { form: 'numeric-leading-zeros', suffix: l === 'de' ? '.' : '/' }), part('year')];
        if (l === 'en') return [part('month', { suffix: ' ' }), part('day', { suffix: ', ' }), part('year')];
        const link = l === 'es' ? ' de ' : l === 'de' ? '. ' : ' ';
        return [part('day', { suffix: link }), part('month', { suffix: l === 'es' ? ' de ' : ' ' }), part('year')];
    }

    write(node, item, extra) {
        return tidied(new Writer(this, item, extra).all(kidsOf(node), node[1].delimiter), false);
    }

    layoutOf(part) { return kidsOf(part).find((k) => k[0] === 'layout'); }

    /** Items in the order a part's `sort` says, or as they came. */
    sorted(part, list, extraOf) {
        const keys = kidsOf(kidsOf(part || ['', {}]).find((k) => k[0] === 'sort') || ['', {}]);
        if (!keys.length) return list;
        const compare = new Intl.Collator(this.language, { numeric: true, sensitivity: 'base' }).compare, inverted = { 'name-as-sort-order': 'all', 'et-al-min': '99', 'et-al-use-first': '99' };
        const of = (x) => keys.map(([, a]) => {
            const item = this.items.get(x.id), e = { ...extraOf(x), letter: '', options: inverted };
            if (a.macro) return plainOf(new Writer(this, item, e).all(kidsOf(this.macros[a.macro] || ['', {}])));
            const v = item[a.variable];
            if (Array.isArray(v)) return v.map((n) => [n.family || n.literal, n.given].join(' ')).join(' ');
            if (v?.['date-parts']) return v['date-parts'][0].map((p, i) => String(p).padStart(i ? 2 : 5, '0')).join('');
            return new Writer(this, item, e).value(a.variable).replace(/^(the|a|an) /i, '');
        });
        const made = list.map((x, i) => ({ x, i, k: of(x) }));
        return made.sort((p, q) => {
            for (let i = 0; i < keys.length; i++) {
                const a = p.k[i], b = q.k[i], way = keys[i][1].sort === 'descending' ? -1 : 1;
                // Nothing goes last, whichever way.
                if (!a !== !b) return a ? -1 : 1;
                const c = compare(a, b);
                if (c) return c * way;
            }
            return p.i - q.i;
        }).map((m) => m.x);
    }

    /**
     * All citations of a document, in order, each a list of `{ id, at, label, before,
     * after, only }`, and `as` 'name' for one whose author is part of the sentence.
     * Gives `{ cites: [runs], entries: [{ id, label, runs }], missing: [ids] }`.
     */
    run(clusters) {
        const { items } = this, order = new Map(), missing = new Set();
        for (const c of clusters) for (const i of c.items) {
            if (!items.has(i.id)) missing.add(i.id);
            else if (!order.has(i.id)) order.set(i.id, order.size + 1);
        }
        let ids = [...order.keys()].map((id) => ({ id }));
        const part = this.bibliography, letters = new Map();
        ids = this.sorted(part, ids, (x) => ({ number: order.get(x.id) }));
        // Numbers follow the list when the list has an order of its own.
        ids.forEach(({ id }, i) => order.set(id, i + 1));
        const cited = this.citation[1];
        if (cited['disambiguate-add-year-suffix'] === 'true') {
            const alike = new Map();
            for (const { id } of ids) {
                const said = plainOf(this.write(this.layoutOf(this.citation), items.get(id), { number: 0, options: cited }));
                if (!alike.has(said)) alike.set(said, []);
                alike.get(said).push(id);
            }
            for (const [said, same] of alike) if (same.length > 1 && said) same.forEach((id, i) => letters.set(id, letterOf(i)));
        }
        const extra = (id) => ({ number: order.get(id), letter: letters.get(id) || '' });
        return { cites: clusters.map((c) => this.cite(c, extra, order)), entries: part ? ids.map(({ id }) => this.entry(id, extra(id))) : [], missing: [...missing] };
    }

    cite({ items: given, as }, extraOf, order) {
        const layout = this.layoutOf(this.citation), a = layout[1], known = given.filter((i) => this.items.has(i.id)), lost = given.filter((i) => !this.items.has(i.id)).map((i) => [{ text: `${i.id}?`, strong: true }]);
        const cited = this.citation[1], extra = (i) => ({ ...extraOf(i.id), locator: i.at || '', label: i.label, options: cited, cite: true });
        const plainList = known.every((i) => !i.at && !i.before && !i.after);
        if (as === 'name' && known.length === 1) {
            const [i] = known, item = this.items.get(i.id), people = item.author || item.editor;
            const name = people ? new Writer(this, item, extra(i)).people(people, { name: ['name', { form: 'short', and: 'text' }], etal: ['et-al', {}] }) : runsOf(item.title || i.id);
            const without = { ...item, author: undefined, editor: undefined, 'title-short': undefined, title: undefined };
            const rest = this.numeric ? this.write(layout, item, extra(i)) : trimmedStart(this.write(layout, without, extra(i)));
            return tidied([...name, ...(rest.length ? [{ text: this.numeric && a['vertical-align'] === 'sup' ? '' : ' ' }, ...dressed(rest, a, this)] : [])], false);
        }
        const list = this.sorted(this.citation, known, (i) => extraOf(i.id));
        if (this.numeric && cited.collapse === 'citation-number' && plainList && known.length > 1) {
            const nums = [...new Set(list.map((i) => order.get(i.id)))].sort((x, y) => x - y), groups = [];
            for (const n of nums) {
                const last = groups.at(-1);
                if (last && n === last[1] + 1) last[1] = n;
                else groups.push([n, n]);
            }
            const say = (n) => this.write(layout, this.items.get([...order].find(([, k]) => k === n)[0]), { number: n, options: cited, cite: true });
            const lists = groups.flatMap(([from, to]) => (to - from > 1 ? [[...say(from), { text: '\u2013' }, ...say(to)]] : to > from ? [say(from), say(to)] : [say(from)]));
            return tidied(dressed(strung([...lists, ...lost], a.delimiter), a, this), false);
        }
        const lists = list.map((i) => [...plain(i.before ? `${i.before} ` : ''), ...this.write(layout, this.items.get(i.id), extra(i)), ...plain(i.after ? ` ${i.after}` : '')]);
        // Works by the same people one after the other say who only once.
        const out = [];
        if (cited.collapse === 'year' || cited.collapse === 'year-suffix' || cited['cite-group-delimiter']) {
            let who = null;
            list.forEach((i, k) => {
                const item = this.items.get(i.id), now = JSON.stringify(item.author || item.editor || i.id), same = now === who && !i.before;
                who = now;
                if (same) out.at(-1).push({ text: cited['cite-group-delimiter'] ?? ', ' }, ...trimmedStart(this.write(layout, { ...item, author: undefined, editor: undefined, title: undefined, 'title-short': undefined }, extra(i))));
                else out.push(lists[k]);
            });
        } else out.push(...lists);
        return tidied(dressed(strung([...out, ...lost], a.delimiter), a, this), !!this.terms.inside);
    }

    /** One line of the list; `label` is what stands in front of it in a column of its own. */
    entry(id, extra) {
        const part = this.bibliography, layout = this.layoutOf(part), item = this.items.get(id), e = { ...extra, options: part[1], said: new Set() }, w = new Writer(this, item, e);
        const kids = kidsOf(layout), split = part[1]['second-field-align'] && kids.length > 1;
        const label = split ? tidied(w.one(kids[0]), false) : [], rest = w.all(split ? kids.slice(1) : kids, layout[1].delimiter);
        return { id, label, runs: tidied(dressed(rest, layout[1], this), !!this.terms.inside) };
    }

    get hanging() { return this.bibliography?.[1]['hanging-indent'] === 'true'; }
}

function trimmedStart(runs) {
    const out = runs.map((r) => ({ ...r }));
    while (out.length) {
        out[0].text = out[0].text.replace(/^[\s,;:.]+/, '');
        if (out[0].text) break;
        out.shift();
    }
    return out;
}
