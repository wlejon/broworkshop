// cells.js: what a notebook is made of, and the text it is kept as.
//
// The file is Markdown. Prose stands as it is; every other cell is a fenced block
// whose first line has braces after the language:
//
//     ```math {}            ```data {#cases}            ```js {.folded}
//
// `#name` names a data cell, `.folded` hides a cell's source. Results are not in
// the file, so a change of one cell is a change of its lines and no others.

/** The kinds of cell, by the word in the file. */
export const KINDS = { prose: 'Text', math: 'Mathematics', geometry: 'Geometry', chem: 'Chemistry', js: 'JavaScript', data: 'Data', slider: 'Sliders' };
const WORDS = { md: 'prose', markdown: 'prose', prose: 'prose', math: 'math', geometry: 'geometry', chem: 'chem', chemistry: 'chem', js: 'js', javascript: 'js', data: 'data', csv: 'data', slider: 'slider', sliders: 'slider' };
const WORD = { prose: 'md', math: 'math', geometry: 'geometry', chem: 'chem', js: 'js', data: 'data', slider: 'slider' };

const CELL = /^(`{3,})[ \t]*([A-Za-z]+)[ \t]*\{([^{}`]*)\}[ \t]*$/;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const PART = '<!-- cell -->';
const NAME = /^[A-Za-z_$][\w$]*$/;

/** What is wrong in a cell, and on which of its lines (from 1). */
export class CellError extends Error {
    constructor(message, line = 0, column = 0) { super(message); this.name = 'CellError'; this.line = line; this.column = column; }
}

let ids = 0;
/** A cell. `id` is for the page only and is not in the file. */
export function makeCell(kind, source = '', { name = '', folded = false } = {}) {
    if (!KINDS[kind]) throw new TypeError(`there is no cell of kind "${kind}"`);
    return { id: `c${++ids}`, kind, source: String(source).replace(/\r\n?/g, '\n'), name, folded };
}

// ---- Reading ----

const cellStart = (line) => { const m = CELL.exec(line); return m && WORDS[m[2].toLowerCase()] ? m : null; };
const closes = (mark) => new RegExp(`^ {0,3}${mark[0]}{${mark.length},}[ \\t]*$`);

/** `{ about, cells, problems }` of a notebook's text. Any Markdown is a notebook of prose. */
export function readNotebook(text) {
    const lines = String(text).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n'), cells = [], about = {}, problems = [];
    let i = 0;
    if (lines[0] === '---') {
        const end = lines.indexOf('---', 1), head = end > 0 ? lines.slice(1, end) : [];
        if (end > 0 && head.every((l) => !l.trim() || /^[A-Za-z][\w-]*:/.test(l))) {
            for (const l of head) if (l.trim()) { const at = l.indexOf(':'); about[l.slice(0, at)] = l.slice(at + 1).trim(); }
            i = end + 1;
        }
    }
    let prose = [];
    const flush = () => {
        while (prose.length && !prose[0].trim()) prose.shift();
        while (prose.length && !prose[prose.length - 1].trim()) prose.pop();
        if (prose.length) cells.push(makeCell('prose', prose.join('\n')));
        prose = [];
    };
    while (i < lines.length) {
        const line = lines[i], m = cellStart(line);
        if (m) {
            flush();
            const close = closes(m[1]), body = [];
            const from = i + 1;
            for (i++; i < lines.length && !close.test(lines[i]); i++) body.push(lines[i]);
            if (i >= lines.length) { problems.push(`the cell that begins on line ${from} has no end`); while (body.length && !body[body.length - 1].trim()) body.pop(); }
            i++;
            const words = m[3].trim().split(/\s+/).filter(Boolean), name = (words.find((w) => w[0] === '#') || '').slice(1);
            cells.push(makeCell(WORDS[m[2].toLowerCase()], body.join('\n'), { name, folded: words.includes('.folded') }));
            continue;
        }
        if (line.trim() === PART) { flush(); i++; continue; }
        prose.push(line);
        i++;
        const fence = FENCE.exec(line);
        if (fence) {   // a block of code in prose is not looked into
            const close = closes(fence[1]);
            while (i < lines.length) { prose.push(lines[i]); if (close.test(lines[i++])) break; }
        }
    }
    flush();
    return { about, cells, problems };
}

// ---- Writing ----

/** Whether prose reads back as itself when it stands bare, with another cell after it. */
function bare(source) {
    if (!source.trim() || source.startsWith('---')) return false;
    const back = readNotebook(`${source}\n\n\`\`\`js {}\nafter\n\`\`\``).cells;
    return back.length === 2 && back[0].kind === 'prose' && back[0].source === source;
}

function fenced(cell) {
    let ticks = 3;
    for (const m of cell.source.matchAll(/^ {0,3}(`{3,})/gm)) ticks = Math.max(ticks, m[1].length + 1);
    const words = [cell.name && `#${cell.name}`, cell.folded && '.folded'].filter(Boolean).join(' '), mark = '`'.repeat(ticks);
    return `${mark}${WORD[cell.kind]} {${words}}\n${cell.source === '' ? '' : `${cell.source}\n`}${mark}`;
}

/** The text of a notebook: the same cells always give the same text. */
export function writeNotebook({ about = {}, cells }) {
    const out = [], keys = Object.keys(about).filter((k) => about[k]);
    if (keys.length) out.push(`---\n${keys.map((k) => `${k}: ${String(about[k]).replace(/\s*\n\s*/g, ' ')}`).join('\n')}\n---`);
    let before = false;
    for (const cell of cells) {
        const plain = cell.kind === 'prose' && !cell.folded && bare(cell.source);
        if (plain && before) out.push(PART);
        out.push(plain ? cell.source : fenced(cell));
        before = plain;
    }
    return `${out.join('\n\n')}\n`;
}

// ---- Sliders ----
//
//     angle = 60 from 5 to 170 step 1 unit ° -- how far it is pulled aside
//     prevalence = 0.01 from 0.0001 to 0.5 log -- ill among those tested
//     damped = yes -- with air
//     start = calm of calm, storm -- the weather

const NUMBER = '[-+]?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][-+]?\\d+)?';
const RANGE = new RegExp(`^(${NUMBER})\\s+from\\s+(${NUMBER})\\s+to\\s+(${NUMBER})(?:\\s+(?:step\\s+(${NUMBER})|(log)))?(?:\\s+unit\\s+(\\S+))?$`);
const HEAD = /^(\s*([A-Za-z_$][\w$]*)\s*=\s*)(.*)$/;

/** The controls of a slider cell: `{ name, type: 'range'|'switch'|'choice', value, label, ... }`, a line each. */
export function readSliders(source) {
    const out = [];
    source.split('\n').forEach((line, i) => {
        if (!line.trim()) return;
        const m = HEAD.exec(line);
        if (!m) throw new CellError('a slider is written: name = 5 from 0 to 10 -- what it is', i + 1);
        const cut = m[3].search(/\s--(\s|$)/), said = (cut < 0 ? m[3] : m[3].slice(0, cut)).trim(), label = cut < 0 ? '' : m[3].slice(cut).replace(/^\s*--\s*/, '').trim();
        const base = { name: m[2], label, line: i + 1 }, range = RANGE.exec(said);
        if (range) {
            const [value, lo, hi] = range.slice(1, 4).map(Number), log = !!range[5];
            if (!(lo < hi)) throw new CellError(`${m[2]} goes from ${range[2]} to ${range[3]}, which is no way up`, i + 1);
            if (log && !(lo > 0)) throw new CellError(`${m[2]} cannot go by factors from ${range[2]}`, i + 1);
            const step = range[4] ? Number(range[4]) : log ? 0 : stepOf(lo, hi);
            if (range[4] && !(step > 0)) throw new CellError(`the step of ${m[2]} is not above 0`, i + 1);
            out.push({ ...base, type: 'range', value: Math.min(hi, Math.max(lo, value)), lo, hi, step, log, unit: range[6] || '' });
        } else if (/^(yes|no)$/.test(said)) out.push({ ...base, type: 'switch', value: said === 'yes' });
        else {
            const at = said.indexOf(' of '), choices = at < 0 ? [] : said.slice(at + 4).split(',').map((c) => c.trim()).filter(Boolean), value = said.slice(0, at).trim();
            if (choices.length < 2) throw new CellError(`${m[2]} needs a range (5 from 0 to 10), yes or no, or a choice (one of one, two)`, i + 1);
            if (!choices.includes(value)) throw new CellError(`"${value}" is not among the choices of ${m[2]}`, i + 1);
            out.push({ ...base, type: 'choice', value, choices });
        }
    });
    return out;
}
/** A round step that parts a range into a hundred or a little more. */
function stepOf(lo, hi) {
    const raw = (hi - lo) / 100, ten = 10 ** Math.floor(Math.log10(raw)), k = raw / ten;
    return Number((ten * (k < 2 ? 1 : k < 5 ? 2 : 5)).toPrecision(1));
}
const places = (x) => { const m = /(?:\.(\d+))?(?:e([-+]?\d+))?$/i.exec(String(x)); return Math.max(0, (m[1] || '').length - Number(m[2] || 0)); };
/** A value on the slider's own steps. */
export function onStep(s, value) {
    const v = Math.min(s.hi, Math.max(s.lo, value));
    if (s.log) return Math.min(s.hi, Math.max(s.lo, Number(v.toPrecision(3))));
    return Math.min(s.hi, Number((s.lo + Math.round((v - s.lo) / s.step) * s.step).toFixed(Math.min(15, Math.max(places(s.step), places(s.lo))))));
}
/** The cell's text with another value for one control; nothing else in it changes. */
export function setSlider(source, name, value) {
    return source.split('\n').map((line) => {
        const m = HEAD.exec(line);
        if (!m || m[2] !== name) return line;
        if (typeof value === 'number') return m[1] + m[3].replace(new RegExp(`^${NUMBER}`), String(value));
        if (typeof value === 'boolean') return m[1] + m[3].replace(/^(yes|no)/, value ? 'yes' : 'no');
        return `${m[1]}${value}${m[3].slice(m[3].indexOf(' of '))}`;
    }).join('\n');
}

export const isName = (s) => NAME.test(s);

/** The title of a notebook: said at its head, or its first heading. */
export function titleOf({ about, cells }) {
    if (about.title) return about.title;
    for (const c of cells) { const m = c.kind === 'prose' && /^#{1,3}\s+(.+?)\s*#*$/m.exec(c.source); if (m) return m[1]; }
    return '';
}
