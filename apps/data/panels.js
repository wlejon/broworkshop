// apps/data/panels.js — the tabs at the right: what is known of the chosen
// column, how the table was made and what that did, what may be wrong, figures and answers.

import { figure } from '/lib/figure/index.js';
import { hasProfile, isNumber, percent, plural, profileOf, say, show } from './about.js';
import { isOpen } from './checks.js';
import { joinText } from './effect.js';
import { likely, TYPES } from './head.js';
import { oddOnes } from './forms.js';
import { remedyFor } from './remedies.js';

export const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
export const button = (text, fn, cls) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = fn; return b; };
const row = (...parts) => { const e = el('div', 'row'); e.append(...parts); return e; };

/** Why a column was read as it is, where that is not plain from its type. */
const reading = (why) => (/^(?:every cell is (?:empty|a (?:whole )?number)$|text, |only )/.test(why) ? null : why.replace(/^text: /, '').replace(/; types: .*$/, ''));

export class Panels {
    /**
     * `desk` (main.js) has the session `data`, the chosen `item` and `column`, `found` (null
     * while it is worked out), and what the buttons do: `choose(name)`, `show(finding)`,
     * `remedy(finding, remedy)`, `accept(finding)`, `join(key)`, `goTo(line)`, `save(figure, kind)`, `drawColumn(name)`, `ask(kind, columns)`.
     */
    constructor(desk) { this.desk = desk; this.box = Object.fromEntries(['column', 'step', 'checks', 'figures'].map((k) => [k, document.getElementById(k)])); this.next = new Map(); }

    renew() { this.column(); this.step(); this.checks(); this.figures(); }

    // --- a column -------------------------------------------------------------------------------------
    column() {
        const { desk } = this, box = this.box.column, { item, column } = desk;
        box.textContent = '';
        if (!item || !column || !item.table.columns.has(column)) { box.append(el('p', 'dim', item ? 'Select a column' : '')); return; }
        const { table } = item, c = table.columns.get(column);
        box.append(el('h2', '', column));
        if (!hasProfile(table)) { box.append(el('p', '', 'Counting...')); return; }
        const found = (desk.found || []).filter((f) => f.column === column && f.where === item.name && isOpen(f));
        const p = profileOf(table), o = p.columns[column], read = item.kind === 'source' && table.notes.types && table.notes.types[column], facts = el('div', 'facts');
        const fact = (k, v) => { if (v !== undefined && v !== null && v !== '') facts.append(el('span', '', k), el('span', '', String(v))); };
        fact('type', likely(p, column, c));
        if (read && !found.length) fact('read as', reading(read.why));
        fact('empty', o.missing ? `${say(o.missing)} (${percent(o.missing, p.rows)})` : 'none');
        fact('different', `${say(o.distinct)}${o.unique ? ', each once' : ''}`);
        if (o.min !== undefined && !Number.isNaN(o.min)) { fact('from', show(o.min)); fact('to', show(o.max)); fact('median', show(o.median)); }
        if (isNumber(c) && o.mean !== undefined) { fact('average', show(o.mean)); fact('half lie in', `${show(o.q1)} to ${show(o.q3)}`); if (o.zeros) fact('zeros', say(o.zeros)); if (o.negative) fact('below zero', say(o.negative)); }
        if (o.longest) fact('length', o.shortest === o.longest ? plural(o.longest, 'letter') : `${o.shortest} to ${o.longest} letters`);
        if (p.sampled) box.append(el('small', '', `Of ${say(p.sampled)} rows taken evenly from ${say(table.rowCount)}`));
        this.spread(box, table, column, c, o, p);
        box.append(facts);
        for (const k of desk.data.keys) {
            const out = k.from.name === item.name && k.from.column === column, back = k.to.name === item.name && k.to.column === column;
            if (!out && !back) continue;
            const e = el('div', 'found'), other = out ? k.to : k.from;
            e.append(el('span', '', out ? `Matches ${k.to.name}.${k.to.column} in ${percent(k.share, 1)} of rows` : `${k.from.name}.${k.from.column} points here`), button(out ? `Join ${other.name}` : `Show ${other.name}`, () => (out ? desk.join(k) : desk.choose(other.name, other.column))));
            box.append(e);
        }
        if (found.length) box.append(el('h3', '', 'Problems'), ...found.map((f) => this.finding(f, false)));
        box.append(row(button('Chart', () => desk.drawColumn(column)), button('What goes with it?', () => desk.ask('related', [column]))));
    }

    /** How the values lie: a histogram, or the commonest ones with their share. */
    spread(box, table, column, c, o, p) {
        if (c.type === 'string' || c.type === 'bool') {
            const bars = el('div', 'bars'), most = Math.max(1, ...o.top.map((t) => t.count));
            for (const t of o.top) { const b = el('i'); b.style.width = `${(100 * t.count) / most}%`; const w = el('span', 'word', t.value === '' ? '(empty text)' : String(t.value)); w.title = String(t.value); bars.append(w, b, el('span', 'count', `${say(t.count)}, ${percent(t.count, p.rows)}`)); }
            box.append(bars);
            const rest = o.distinct - o.top.length;
            if (rest > 0) box.append(el('small', '', `and ${plural(rest, 'other value')}`));
            return;
        }
        if (o.distinct < 2) return;
        try {
            const at = el('div'), fig = figure(table, { x: { value: column, label: '', ...(c.type === 'date' ? { zone: 'UTC' } : {}) }, mark: 'histogram', theme: 'dark', size: { width: 326, height: 150, text: 11 }, alt: `How ${column} is spread over its values` });
            box.append(at); at.append(fig.element);
        } catch (e) { box.append(el('small', '', `No picture of it: ${e.message}`)); }
    }

    // --- a table and what made it -------------------------------------------------------------------------
    step() {
        const { desk } = this, box = this.box.step, { item } = desk;
        box.textContent = '';
        if (!item) return;
        const { effect: e, table } = item, source = item.kind === 'source';
        box.append(el('h2', '', item.name));
        if (item.note) box.append(el('p', '', item.note));
        if (source) {
            for (const f of table.notes.files || []) box.append(el('small', '', `${f.path}, ${say(f.size)} bytes, ${plural(f.rows, 'row')}${f.modified ? `, changed ${f.modified.slice(0, 16).replace('T', ' ')}` : ''}`));
            for (const s of table.notes.problems || []) box.append(el('div', 'found', s));
        } else {
            const from = row(el('small', '', 'From')); for (const i of item.inputs) from.append(i.kind === 'made' ? el('span', '', i.name) : button(i.name, () => desk.choose(i.name), 'link'));
            box.append(from);
        }
        if (!source) {
            const [a, b] = e.rows, max = Math.max(a, b, 1), bars = el('div', 'bars');
            for (const [k, n] of [['before', a], ['after', b]]) { const i = el('i'); i.style.width = `${(100 * n) / max}%`; bars.append(el('span', '', k), i, el('span', 'count', plural(n, 'row'))); }
            box.append(bars);
            for (const j of e.joins) {
                const all = j.matched + (j.leftOnly || 0);
                if (j.how !== 'cross' && all) { const m = el('div', 'match'), yes = el('i'), not = el('i', 'not'); yes.style.width = `${(100 * j.matched) / all}%`; not.style.width = `${(100 * j.leftOnly) / all}%`; m.append(yes, not); m.setAttribute('role', 'img'); m.setAttribute('aria-label', `${percent(j.matched, all)} found a match`); box.append(m); }
                box.append(el('p', '', joinText(j)));
            }
            const joins = new Set(e.joins.map(joinText));
            for (const l of e.text.split('\n').slice(1)) if (!joins.has(l) && !/ is [fi]\d\d, was [fi]\d\d$/.test(l)) box.append(el('p', '', l.replace(/^new: /, 'New columns: ').replace(/^gone: /, 'Removed columns: ').replace(/ \((?:f64|f32|i32|string|date|bool)\)/g, '').replace(/\b(f64|f32|i32|bool|string)\b/g, (t) => TYPES[t])));
        }
        const found = (desk.found || []).filter((f) => f.where === item.name && f.column === null && isOpen(f));
        if (found.length) box.append(el('h3', '', 'Problems'), ...found.map((f) => this.finding(f, false)));
        const used = desk.data.items.filter((i) => i.inputs.includes(item));
        if (used.length) { const to = row(el('small', '', 'Used by')); for (const i of used) to.append(button(i.name, () => desk.choose(i.name), 'link')); box.append(to); }
        if (item.code) { const acts = row(button('Edit code', () => desk.goTo(item.line))); if (item.line && !used.length) acts.append(button('Remove', () => desk.remove(item))); box.append(el('pre', '', item.code), acts); }
    }

    // --- what may be wrong -----------------------------------------------------------------------------------
    checks() {
        const { desk } = this, box = this.box.checks, tab = document.getElementById('checks-tab'), { found } = desk;
        box.textContent = '';
        if (!desk.data.items.length) { tab.textContent = 'Problems'; return; }
        if (!found) { tab.textContent = 'Problems'; return; }
        const open = found.filter(isOpen), high = open.filter((f) => f.level === 'high').length;
        tab.textContent = open.length ? `Problems (${high || open.length})` : 'Problems';
        if (!open.length) box.append(el('p', 'dim', 'No problems found'));
        const minor = open.filter((f) => f.level !== 'high'), done = found.filter((f) => !isOpen(f));
        for (const [title, list] of [['', open.filter((f) => f.level === 'high')], [high ? 'Less important' : '', minor], ['Fixed', done]]) if (list.length) { if (title) box.append(el('h3', '', title)); for (const f of list.slice(0, 60)) box.append(this.finding(f, true)); }
    }

    finding(f, named) {
        const { desk } = this, e = el('div', `found ${f.mended ? 'accepted' : f.level}`), item = desk.data.items.find((i) => i.name === f.where), acts = el('div', 'row');
        if (named) e.append(button(`${f.where}${f.column ? `, ${f.column}` : ''}`, () => desk.choose(f.where, f.column), 'link where'));
        e.append(el('span', '', f.message.replace(/; cast\(.*$/, '')));
        if (f.mended) e.append(button(`Fixed in ${f.mended}`, () => desk.choose(f.mended), 'link'));
        if (f.why) e.append(el('small', '', `Fine: ${f.why}`));
        if (f.rows && f.rows.length) acts.append(button(f.rows.length > 1 ? 'Show a row' : 'Show the row', () => {
            // Each press goes to the next of the few rows there are.
            const id = `${f.where}|${f.column}|${f.kind}`, k = this.next.get(id) || 0;
            this.next.set(id, (k + 1) % f.rows.length); desk.show(f, f.rows[k]);
        }));
        if (isOpen(f) && item) {
            let r = null;
            try { r = item.variable ? remedyFor(f, item) : null; } catch { r = null; }
            if (r) acts.append(button(r.label, () => desk.remedy(f, r)));
            else if (f.kind === 'mixed types' && item.variable && oddOnes(item.table, f.column)?.odd.length <= 12) acts.append(button('Correct…', () => desk.correct(f)));
            if (item.call >= 0) acts.append(button('It is fine', () => desk.accept(f)));
        }
        if (acts.children.length) e.append(acts);
        return e;
    }

    // --- figures and answers -----------------------------------------------------------------------------------------------
    figures() {
        const { desk } = this, box = this.box.figures, list = desk.data.figures, tab = document.getElementById('figures-tab');
        box.textContent = ''; tab.textContent = list.length ? `Results (${list.length})` : 'Results';
        if (!list.length) { box.append(el('p', 'dim', 'Charts and answers appear here')); return; }
        for (const f of list) {
            const card = el('div', 'card'), { answer } = f;
            box.append(card);
            if (!f.fig && !answer) { card.append(el('p', '', f.title)); continue; }
            if (answer) { if (answer.refused) card.append(el('h2', '', f.title)); card.append(el('p', 'answer', answer.sentence)); }
            if (f.fig) {
                const at = el('div', 'drawn');
                card.append(at); f.fig.mount(at, { fit: true });
                // Of a figure that the program does not spell out nobody can mend the faults there.
                if (!answer) for (const x of f.fig.check().filter((q) => q.severity !== 'note').slice(0, 3)) card.append(el('small', '', `${x.what}: ${x.remedy}`));
            }
            if (answer && !answer.refused) this.grounds(card, answer);
            const acts = f.fig ? row(button('PNG', () => desk.save(f, 'png')), button('SVG', () => desk.save(f, 'svg'))) : row();
            if (f.of) acts.append(button(f.of.name, () => desk.choose(f.of.name), 'link'));
            if (f.line) acts.append(button('Edit code', () => desk.goTo(f.line), 'link'));
            card.append(acts);
        }
    }

    /** Under an answer: how large the effect is and what to doubt; how it was found on request. */
    grounds(card, a) {
        if (a.effect) card.append(el('p', '', a.effect.text));
        for (const c of a.cautions) card.append(el('p', 'doubt', `${c[0].toUpperCase()}${c.slice(1)}.`));
        for (const g of a.assumptions) if (g.holds === false) card.append(el('p', 'doubt', `Doubtful: ${g.what}${g.text ? ` (${g.text})` : ''}.`));
        const more = el('details'), rest = a.assumptions.filter((g) => g.holds !== false);
        more.append(el('summary', '', 'How it was found'), el('p', '', `By ${a.method}.`));
        for (const g of rest) more.append(el('p', '', `${g.holds ? 'Holds' : 'Not to be seen in the data'}: ${g.what}${g.text ? ` (${g.text})` : ''}.`));
        if (a.table) more.append(el('pre', '', a.table));
        card.append(more);
    }
}
