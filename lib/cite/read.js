// read.js — works to cite, from the files other programs keep them in: BibTeX
// and BibLaTeX (.bib), RIS (.ris) and CSL-JSON (.json). All become CSL-JSON:
// `{ id, type, title, author: [{ family, given }], issued: { 'date-parts': [[2020, 3]] }, ... }`.

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** `{ items, problems }` of a file's text; what it is, is seen from the text. */
export function readSources(source) {
    const text = String(source).replace(/^\uFEFF/, ''), problems = [];
    let items;
    if (/^\s*[[{]/.test(text)) items = fromJSON(text, problems);
    else if (/^\s*TY {1,2}-/m.test(text)) items = fromRIS(text);
    else if (/@\s*\w+\s*[{(]/.test(text)) items = fromBibTeX(text, problems);
    else problems.push('this is neither BibTeX, RIS nor CSL-JSON');
    const taken = new Set();
    for (const item of items || []) {
        item.id = freeId(item.id || idOf(item), taken);
        taken.add(item.id);
    }
    return { items: items || [], problems };
}

function freeId(id, taken) {
    if (!taken.has(id)) return id;
    let n = 2;
    while (taken.has(`${id}-${n}`)) n++;
    return `${id}-${n}`;
}

/** A name for a work: who, and when. */
export function idOf(item, taken = new Set()) {
    const who = item.author?.[0] || item.editor?.[0], name = who ? who.family || who.literal || '' : item.title || 'work';
    const plain = name.normalize('NFD').replace(/[^\p{L}\p{N} ]/gu, '').trim().toLowerCase().split(' ').slice(0, who ? 3 : 1).join('') || 'work';
    return freeId(`${plain}${item.issued?.['date-parts']?.[0]?.[0] || ''}`, taken);
}

// ── CSL-JSON ───────────────────────────────────────────────────

const PEOPLE = ['author', 'editor', 'translator', 'container-author', 'collection-editor', 'director', 'recipient', 'interviewer'];
const DATES = ['issued', 'accessed', 'original-date', 'event-date', 'submitted'];

function fromJSON(text, problems) {
    let json;
    try { json = JSON.parse(text); } catch (e) {
        problems.push(`not JSON: ${e.message}`);
        return [];
    }
    const list = Array.isArray(json) ? json : json.items || [json];
    return list.filter((i, n) => {
        if (i && typeof i === 'object' && (i.title || i.author || i.id)) return true;
        problems.push(`number ${n + 1} is no work`);
        return false;
    }).map(cleaned);
}

/** An item with what its fields must be: names in lists, dates as numbers. */
export function cleaned(given) {
    const item = { ...given, type: String(given.type || 'document') };
    if (item.id !== undefined) item.id = String(item.id);
    for (const k of PEOPLE) {
        if (item[k] === undefined) continue;
        item[k] = (Array.isArray(item[k]) ? item[k] : [item[k]]).map((n) => (typeof n === 'string' ? nameOf(n) : n)).filter((n) => n && (n.family || n.literal || n.given));
        if (!item[k].length) delete item[k];
    }
    for (const k of DATES) {
        const d = item[k];
        if (d === undefined) continue;
        if (typeof d === 'string' || typeof d === 'number') item[k] = dateOf(String(d));
        else if (d?.['date-parts']) item[k] = { ...d, 'date-parts': d['date-parts'].map((p) => p.map(Number).filter((n) => n)) };
        else if (d?.raw) item[k] = dateOf(d.raw);
        if (!item[k]) delete item[k];
    }
    return item;
}

/** A date as `2020`, `2020-03-05`, `March 2020`, `2019/2020`, or in words. */
export function dateOf(string) {
    const s = String(string).trim();
    if (!s) return null;
    const one = (t) => {
        const m = /^(-?\d{1,4})(?:[-/](\d{1,2}))?(?:[-/](\d{1,2}))?/.exec(t.trim());
        return m && m[0].length === t.trim().replace(/[~?/]+$/, '').length ? m.slice(1).filter(Boolean).map(Number) : null;
    };
    const range = /^(\d{4}(?:-\d\d){0,2})\/(\d{4}(?:-\d\d){0,2})$/.exec(s);
    if (range) return { 'date-parts': [one(range[1]), one(range[2])] };
    const plain = one(s);
    if (plain) return { 'date-parts': [plain] };
    const year = /\b(\d{4})\b/.exec(s), month = MONTHS.findIndex((m) => new RegExp(`\\b${m}`, 'i').test(s)), day = /\b(\d{1,2})\b(?!\d)/.exec(s.replace(/\d{4}/, ''));
    if (year && month >= 0) return { 'date-parts': [[Number(year[1]), month + 1, ...(day ? [Number(day[1])] : [])]] };
    return { literal: s };
}

/** `Last, First`, `Last, Jr, First` or `First von Last`; in braces it is one name. */
export function nameOf(string) {
    const whole = /^\{([\s\S]*)\}$/.exec(string.trim()), s = plainTeX(string).trim();
    if (!s) return null;
    if (whole && !/^[^{}]*\}[\s\S]*\{/.test(whole[1])) return { literal: s };
    const out = {}, parts = s.split(/\s*,\s*/);
    let last;
    if (parts.length > 1) {
        last = parts[0];
        out.given = parts.length > 2 ? parts.slice(2).join(' ') : parts[1];
        if (parts.length > 2) out.suffix = parts[1];
    } else {
        const words = s.split(/\s+/);
        let at = words.findIndex((w, i) => i > 0 && i < words.length - 1 && /^\p{Ll}/u.test(w));
        if (at < 0) at = words.length - 1;
        out.given = words.slice(0, at).join(' ');
        last = words.slice(at).join(' ');
    }
    const von = /^((?:\p{Ll}[\p{L}'’]*\s+)+)(?=\p{Lu})/u.exec(last);
    if (von) out['non-dropping-particle'] = von[1].trim();
    out.family = von ? last.slice(von[0].length) : last;
    if (!out.given) delete out.given;
    return out;
}

// ── BibTeX ─────────────────────────────────────────────────────

const TYPES = {
    article: 'article-journal', book: 'book', booklet: 'pamphlet', inbook: 'chapter', incollection: 'chapter', collection: 'book', inproceedings: 'paper-conference', conference: 'paper-conference',
    proceedings: 'book', phdthesis: 'thesis', mastersthesis: 'thesis', thesis: 'thesis', techreport: 'report', report: 'report', manual: 'report', unpublished: 'manuscript',
    online: 'webpage', www: 'webpage', electronic: 'webpage', software: 'software', dataset: 'dataset', patent: 'patent', inreference: 'entry-encyclopedia', video: 'motion_picture', movie: 'motion_picture',
};
const FIELDS = {
    journal: 'container-title', journaltitle: 'container-title', booktitle: 'container-title', volume: 'volume', pages: 'page', publisher: 'publisher', school: 'publisher', institution: 'publisher', organization: 'publisher',
    address: 'publisher-place', location: 'publisher-place', edition: 'edition', series: 'collection-title', doi: 'DOI', url: 'URL', isbn: 'ISBN', issn: 'ISSN', note: 'note', abstract: 'abstract', chapter: 'chapter-number', shorttitle: 'title-short',
    issue: 'issue', type: 'genre', pagetotal: 'number-of-pages', volumes: 'number-of-volumes', eprint: 'archive_location',
};
const EDITIONS = { first: '1', second: '2', third: '3', fourth: '4', fifth: '5', sixth: '6', seventh: '7', eighth: '8', ninth: '9', tenth: '10' };

function fromBibTeX(text, problems) {
    const strings = new Map(MONTHS.map((m) => [m, m])), out = [];
    let i = 0;
    const space = () => {
        for (;;) {
            const m = /^(?:\s+|%[^\n]*)/.exec(text.slice(i, i + 400));
            if (!m) return;
            i += m[0].length;
        }
    };
    /** What stands in braces or quotes from `i` on. */
    const held = (close) => {
        const from = ++i;
        for (let depth = 0; i < text.length; i++) {
            if (text[i] === '\\') i++;
            else if (text[i] === close && !depth) return text.slice(from, i++);
            else if (text[i] === '{') depth++;
            else if (text[i] === '}') depth--;
        }
        throw new Error('its braces are not closed');
    };
    const value = () => {
        let all = '';
        for (;;) {
            space();
            if (text[i] === '{') all += held('}');
            else if (text[i] === '"') all += held('"');
            else {
                const m = /^[^\s,#{}()"=]+/.exec(text.slice(i, i + 200));
                if (!m) throw new Error('a field without a value');
                i += m[0].length;
                all += strings.get(m[0].toLowerCase()) ?? m[0];
            }
            space();
            if (text[i] !== '#') return all;
            i++;
        }
    };
    while ((i = text.indexOf('@', i)) >= 0) {
        const head = /^@\s*(\w+)\s*([{(])\s*/.exec(text.slice(i, i + 200)), start = i;
        if (!head) {
            i++;
            continue;
        }
        const type = head[1].toLowerCase(), close = head[2] === '{' ? '}' : ')';
        i += head[0].length;
        if (type === 'comment' || type === 'preamble') {
            i = start + head[0].trimEnd().length - 1;
            try { held(close); } catch { break; }
            continue;
        }
        let key = '';
        try {
            if (type !== 'string') {
                key = /^[^,\s})]*/.exec(text.slice(i, i + 300))[0];
                i += key.length;
                space();
                if (text[i] === ',') i++;
            }
            const fields = {};
            for (space(); i < text.length && text[i] !== close; space()) {
                const name = /^([\w:+.-]+)\s*=/.exec(text.slice(i, i + 200));
                if (!name) throw new Error(`no field at ${JSON.stringify(text.slice(i, i + 20))}`);
                i += name[0].length;
                fields[name[1].toLowerCase()] = value();
                if (text[i] === ',') i++;
            }
            i++;
            if (type === 'string') for (const [k, v] of Object.entries(fields)) strings.set(k, v);
            else out.push(itemOf(type, key, fields));
        } catch (e) {
            const line = text.slice(0, start).split('\n').length;
            problems.push(`${key || type} (line ${line}): ${e.message}`);
            // Go on at the next entry that begins a line.
            const next = /\n\s*@/.exec(text.slice(start + 1));
            if (!next) break;
            i = start + 1 + next.index;
        }
    }
    return out;
}

/** "a and b" at the depth where names are. */
function people(value) {
    const out = [''];
    let depth = 0;
    for (const part of value.split(/(\s+and\s+|[{}])/i)) {
        if (part === '{') depth++;
        if (part === '}') depth--;
        if (!depth && /^\s+and\s+$/i.test(part)) out.push('');
        else out[out.length - 1] += part;
    }
    return out.filter((n) => n.trim() && !/^\s*others\s*$/i.test(n)).map(nameOf).filter(Boolean);
}

function itemOf(type, key, f) {
    const item = { id: key, type: TYPES[type] || (f.url && !f.publisher ? 'webpage' : 'document') };
    if (f.title) item.title = plainTeX(f.subtitle ? `${f.title}: ${f.subtitle}` : f.title);
    for (const who of ['author', 'editor', 'translator']) if (f[who]) item[who] = people(f[who]);
    for (const [k, v] of Object.entries(f)) if (FIELDS[k] && !item[FIELDS[k]]) item[FIELDS[k]] = /^(doi|url|eprint)$/.test(k) ? v.replace(/\\([_%&#])/g, '$1').trim() : plainTeX(v);
    if (f.number) item[type === 'article' ? 'issue' : /report/.test(type) || type === 'patent' ? 'number' : 'collection-number'] = plainTeX(f.number);
    if (item.edition) item.edition = EDITIONS[item.edition.toLowerCase()] || item.edition.replace(/^(\d+)(st|nd|rd|th)$/i, '$1');
    if (item.page) item.page = item.page.replace(/\s*(?:--+|\u2013)\s*/g, '-');
    if (/^(phd|masters)thesis$/.test(type) && !item.genre) item.genre = type === 'phdthesis' ? 'PhD thesis' : 'Master\u2019s thesis';
    if (type === 'misc' && f.howpublished) {
        const at = /https?:\/\/[^\s}]+/.exec(f.howpublished);
        if (at && !item.URL) Object.assign(item, { URL: at[0], type: 'webpage' });
        else if (!at) item.publisher ??= plainTeX(f.howpublished);
    }
    const day = f.date ? dateOf(plainTeX(f.date)) : f.year ? dateOf(`${plainTeX(f.year)}`) : null;
    if (day) {
        const month = f.month && !f.date ? MONTHS.findIndex((m) => f.month.toLowerCase().includes(m)) + 1 || Number(f.month) : 0;
        if (month && day['date-parts']) day['date-parts'][0][1] = month;
        item.issued = day;
    }
    if (f.urldate) item.accessed = dateOf(f.urldate);
    return item;
}

const ACCENTS = { '`': '\u0300', "'": '\u0301', '^': '\u0302', '~': '\u0303', '"': '\u0308', '=': '\u0304', '.': '\u0307', u: '\u0306', v: '\u030C', H: '\u030B', c: '\u0327', k: '\u0328', r: '\u030A', d: '\u0323', b: '\u0331' };
const LETTERS = { ss: '\u00df', ae: '\u00e6', AE: '\u00c6', oe: '\u0153', OE: '\u0152', o: '\u00f8', O: '\u00d8', aa: '\u00e5', AA: '\u00c5', l: '\u0142', L: '\u0141', i: '\u0131', j: '\u0237', textendash: '\u2013', textemdash: '\u2014', ldots: '\u2026', dots: '\u2026', textquoteright: '\u2019', LaTeX: 'LaTeX', TeX: 'TeX', copyright: '\u00a9', S: '\u00a7' };
const LOOKS = { emph: 'i', textit: 'i', textbf: 'b', textsuperscript: 'sup', textsubscript: 'sub' };

/** What TeX in a field says; emphasis as `<i>`, which CSL-JSON has too. */
export function plainTeX(value) {
    let s = String(value).replace(/\s+/g, ' ');
    s = s.replace(/\\(emph|textit|textbf|textsuperscript|textsubscript)\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g, (_, what, inner) => `<${LOOKS[what]}>${inner}</${LOOKS[what]}>`);
    s = s.replace(/\\([`'^"~=.])\s*(?:\{\\?([a-zA-Z])\s*\}|\\?([a-zA-Z]))/g, (_, a, x, y) => ((x || y) + ACCENTS[a]).normalize('NFC'));
    s = s.replace(/\\([uvHckrdb])(?:\s*\{\\?([a-zA-Z])\}|\s+([a-zA-Z]))/g, (_, a, x, y) => ((x || y) + ACCENTS[a]).normalize('NFC'));
    s = s.replace(/\\([a-zA-Z]+)(?:\{\}|\s+|(?![a-zA-Z]))/g, (all, name) => LETTERS[name] ?? '');
    return s.replace(/\\([&%$#_{}])/g, (_, c) => ({ '{': '\uE000', '}': '\uE001' }[c] || c)).replace(/\\\s/g, ' ').replace(/---/g, '\u2014').replace(/--/g, '\u2013').replace(/~/g, '\u00a0')
        .replace(/``/g, '\u201c').replace(/''/g, '\u201d').replace(/[{}]/g, '').replace(/\uE000/g, '{').replace(/\uE001/g, '}').trim();
}

// ── RIS ────────────────────────────────────────────────────────

const RIS_TYPES = {
    JOUR: 'article-journal', JFULL: 'article-journal', MGZN: 'article-magazine', NEWS: 'article-newspaper', BOOK: 'book', EDBOOK: 'book', CHAP: 'chapter', CONF: 'paper-conference', CPAPER: 'paper-conference',
    THES: 'thesis', RPRT: 'report', ELEC: 'webpage', BLOG: 'post-weblog', COMP: 'software', DATA: 'dataset', PAT: 'patent', VIDEO: 'motion_picture', ENCYC: 'entry-encyclopedia', UNPB: 'manuscript',
};
const RIS_FIELDS = {
    TI: 'title', T1: 'title', ST: 'title-short', T2: 'container-title', JO: 'container-title', JF: 'container-title', BT: 'container-title', T3: 'collection-title', VL: 'volume', IS: 'issue', PB: 'publisher', CY: 'publisher-place',
    ET: 'edition', DO: 'DOI', UR: 'URL', AB: 'abstract', N2: 'abstract', N1: 'note', LA: 'language', ID: 'id',
};
const RIS_PEOPLE = { AU: 'author', A1: 'author', A2: 'editor', ED: 'editor', A4: 'translator' };

function fromRIS(text) {
    const out = [];
    let item = null, from = '', to = '';
    for (const line of text.split(/\r?\n/)) {
        const m = /^\s*([A-Z][A-Z0-9]) {1,2}- ?(.*)$/.exec(line);
        if (!m) continue;
        const [, tag, raw] = m, value = raw.trim();
        if (tag === 'TY') item = { type: RIS_TYPES[value] || 'document' };
        if (!item || !value && tag !== 'ER') continue;
        if (tag === 'ER') {
            if (from) item.page = to && to !== from ? `${from}-${to}` : from;
            out.push(item);
            item = null;
            from = to = '';
        } else if (RIS_PEOPLE[tag]) {
            const name = nameOf(value.replace(/[{}\\]/g, ''));
            if (name) (item[RIS_PEOPLE[tag]] ??= []).push(name);
        } else if (tag === 'SP') from = value;
        else if (tag === 'EP') to = value;
        else if ((tag === 'PY' || tag === 'Y1' || tag === 'DA') && (!item.issued || tag === 'DA')) item.issued = dateOf(value.replace(/\/+$/, '')) || item.issued;
        else if (tag === 'Y2') item.accessed = dateOf(value.replace(/\/+$/, ''));
        else if (tag === 'SN') item[item.type === 'book' || item.type === 'chapter' ? 'ISBN' : 'ISSN'] = value;
        else if (RIS_FIELDS[tag] && !item[RIS_FIELDS[tag]]) item[RIS_FIELDS[tag]] = value;
    }
    return out;
}
