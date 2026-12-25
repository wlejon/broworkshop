// results.js — places in files as a list: by file, each with its line of text. The
// search and the references are shown in it. And changing such places: in the tabs
// that have the files open, on the disk where none has.

import { clear, h } from '/lib/kit/dom.js';
import { fs, nameOf, path, readText, relative } from './disk.js';

const ROWS = 1500, BEFORE = 12;

/** Where a line begins to be shown, so that what was found in it at `a` is seen in a narrow column: at a word a little before it. */
function cutAt(text, lead, a) {
    if (a - lead <= BEFORE + 4) return Math.min(a, lead);
    const gap = text.slice(a - BEFORE, a).search(/\s\S/);
    return gap < 0 ? a - BEFORE : a - BEFORE + gap + 1;
}

/**
 * A place is { file, line, column, length, text }: line and column from 1, `text` the
 * whole line. `new` is what would stand there instead, and shows a button that does it.
 * `in` is what the place is in and `why` a few words on it, when they are known.
 */
export class Results {
    /** `replace(places)`, when given, is what the buttons call. */
    constructor(el, app, replace = null) {
        Object.assign(this, { el, app, replace, rows: [] });
        el.addEventListener('click', (e) => {
            const at = e.target.closest('.row');
            if (!at) return;
            const row = this.rows[Number(at.dataset.hit)];
            if (e.target.closest('.act')) replace(row.head ? this.places.filter((p) => p.file === row.file) : [row]);
            else if (row.head) { row.shut = !row.shut; this.draw(); } else app.openFile(row.file, { line: row.line, col: row.column, length: row.length });
        });
    }

    get places() { return this.rows.filter((r) => !r.head); }
    get files() { return this.rows.length - this.places.length; }

    /** Show these places; what was folded away stays so. */
    show(places) {
        const by = new Map(), shut = new Set(this.rows.filter((r) => r.shut).map((r) => r.file));
        for (const p of places) if (by.has(p.file)) by.get(p.file).push(p); else by.set(p.file, [p]);
        this.rows = [];
        for (const [file, list] of by) {
            this.rows.push({ head: true, file, count: list.length, shut: shut.has(file) });
            for (const p of list) this.rows.push(p);
        }
        this.draw();
    }

    draw() {
        clear(this.el);
        const { root } = this.app, act = (title) => h('button.act', { title, 'aria-label': title }, '⇄');
        const changing = new Set(this.replace ? this.rows.filter((r) => r.new !== undefined).map((r) => r.file) : []);
        let shut = false, shown = 0;
        this.rows.forEach((row, i) => {
            const dataset = { hit: String(i) };
            if (row.head) {
                shut = row.shut;
                const some = changing.has(row.file);
                this.el.append(h('div.row', { dataset, title: row.file }, h('span.arrow', null, shut ? '▸' : '▾'), h('span.name', null, nameOf(row.file)),
                    h('span.more', null, `${relative(root, path.dirname(row.file))} ${row.count}`), some ? act('Replace in this file') : null));
                return;
            }
            // More rows than this nobody reads, and each is an element.
            if (shut || ++shown > ROWS) return;
            const { text } = row, lead = text.length - text.trimStart().length, a = row.column - 1, b = Math.min(text.length, a + row.length), from = cutAt(text, lead, a);
            const change = row.new !== undefined;
            this.el.append(h('div.row.code', { dataset, title: `${text.trim().slice(0, 300)}\nLine ${row.line}${row.in ? `, in ${row.in}` : ''}${row.why ? `: ${row.why}` : ''}`, style: 'padding-left:20px' },
                h('span.name', null, (from > lead ? '…' : '') + text.slice(from, a), b > a ? h(change ? 's' : 'b', null, text.slice(a, b)) : null, change ? h('i', null, row.new.replace(/\n/g, '↵')) : null, text.slice(b, b + 200)),
                row.why ? h('span.why', null, row.why) : null, change ? act('Replace this') : null));
        });
        if (shown > ROWS) this.el.append(h('div.quiet', null, `${shown - ROWS} more are not listed.`));
    }
}

/**
 * Put `new` in each place that has one, where its line is still as it was found.
 * Files that are open are changed in their tabs and not saved; the others are
 * written. Answers { count, files, skipped, failed: [text], undo }.
 */
export async function replacePlaces(app, places) {
    const by = new Map(), done = [], failed = [];
    let count = 0, skipped = 0;
    for (const p of places) if (p.new === undefined) skipped++; else if (by.has(p.file)) by.get(p.file).push(p); else by.set(p.file, [p]);
    for (const [file, list] of by) {
        try {
            const open = app.buffers.find(file), before = open ? null : await readText(file);
            // Letters that were not UTF-8 are lost in reading: such a file is not written.
            if (before && before.includes('\ufffd')) throw new Error(`${nameOf(file)} is not all UTF-8`);
            // It may have been opened while it was read.
            const b = open || app.buffers.find(file);
            // The lines of a file and, between them, its line ends as they are: they may be of two kinds.
            const bom = !b && before[0] === '\ufeff' ? '\ufeff' : '', parts = b ? null : before.slice(bom.length).split(/(\r\n?|\n)/);
            const lineOf = (n) => (b ? (n <= b.doc.lines ? b.doc.line(n - 1) : null) : parts[2 * (n - 1)] ?? null);
            const good = list.filter((p) => lineOf(p.line) === p.text);
            skipped += list.length - good.length;
            if (!good.length) continue;
            if (b) {
                const { doc } = b, edits = good.map((p) => { const from = doc.lineStart(p.line - 1) + p.column - 1; return { from, to: from + p.length, text: p.new }; });
                doc.seal();
                if (b === app.active) app.editor.edit(edits, { reveal: false }); else doc.edit(edits);
                doc.seal();
                done.push({ b, version: doc.version });
            } else {
                // From the last to the first, so that columns stay right.
                for (const p of good.slice().sort((x, y) => y.line - x.line || y.column - x.column)) {
                    const i = 2 * (p.line - 1), text = parts[i], a = p.column - 1;
                    parts[i] = text.slice(0, a) + p.new.replace(/\n/g, parts[1] || '\n') + text.slice(a + p.length);
                }
                const after = bom + parts.join('');
                await fs.writeFile(file, after);
                done.push({ file, before, after });
            }
            count += good.length;
        } catch (e) { failed.push(e.message); }
    }
    // Take it back in every file that nothing else has changed since.
    const undo = async () => {
        let left = 0;
        for (const d of done) {
            try {
                if (d.b) {
                    if (d.b.doc.version !== d.version) { left++; continue; }
                    if (d.b === app.active) app.editor.undo(); else d.b.doc.undo();
                } else if (await readText(d.file) === d.after) await fs.writeFile(d.file, d.before);
                else left++;
            } catch { left++; }
        }
        await app.buffers.checkAll();
        return left;
    };
    return { count, files: done.length, tabs: done.filter((d) => d.b).map((d) => d.b), skipped, failed, undo };
}
