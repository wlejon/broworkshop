// apps/data/panels.js — the tabs at the right: what is known of the chosen
// column, how the table was made and what that did, what may be wrong, figures and answers.

import { figure } from '/lib/figure/index.js';
import { hasProfile, isNumber, percent, plural, profileOf, say, show } from './about.js';
import { joinText } from './effect.js';
import { likely } from './head.js';
import { remedyFor } from './remedies.js';

export const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
export const button = (text, fn, cls) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = fn; return b; };
const row = (...parts) => { const e = el('div', 'row'); e.append(...parts); return e; };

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
        if (!item || !column || !item.table.columns.has(column)) { box.append(el('p', '', item ? 'Choose a cell to see what is in its column.' : 'Open a table, or choose one of the examples above.')); return; }
        const { table } = item, c = table.columns.get(column);
        box.append(el('h2', '', column));
        if (!hasProfile(table)) { box.append(el('p', '', 'Counting...')); return; }
        const p = profileOf(table), o = p.columns[column], read = item.kind === 'source' && table.notes.types && table.notes.types[column], facts = el('div', 'facts');
        const fact = (k, v) => { if (v !== undefined && v !== null && v !== '') facts.append(el('span', '', k), el('span', '', String(v))); };
        fact('type', likely(p, column, c));
        if (read) fact('read as', `${c.type}: ${read.why}`); else fact('held as', c.type);
        fact('missing', o.missing ? `${say(o.missing)} (${percent(o.missing, p.rows)})` : 'none');
        fact('different', `${say(o.distinct)}${o.unique ? ', each once' : ''}`);
        if (o.min !== undefined && !Number.isNaN(o.min)) { fact('from', show(o.min)); fact('to', show(o.max)); fact('median', show(o.median)); }
        if (isNumber(c) && o.mean !== undefined) { fact('mean', show(o.mean)); fact('middle half', `${show(o.q1)} to ${show(o.q3)}`); if (o.zeros) fact('zeros', say(o.zeros)); if (o.negative) fact('below zero', say(o.negative)); }
        if (o.longest) fact('length', o.shortest === o.longest ? plural(o.longest, 'letter') : `${o.shortest} to ${o.longest} letters`);
        if (p.sampled) box.append(el('small', '', `Of ${say(p.sampled)} rows taken evenly from ${say(table.rowCount)}`));
        this.spread(box, table, column, c, o, p);
        box.append(facts);
        for (const k of desk.data.keys) {
            const out = k.from.name === item.name && k.from.column === column, back = k.to.name === item.name && k.to.column === column;
            if (!out && !back) continue;
            const e = el('div', 'found'), other = out ? k.to : k.from;
            e.append(el('span', '', out ? `Leads to ${k.to.name}, column ${k.to.column}: ${percent(k.share, 1)} of the rows find one` : `The key by which ${k.from.name} (${k.from.column}) finds its row here`), button(out ? `Join ${other.name}` : `Show ${other.name}`, () => (out ? desk.join(k) : desk.choose(other.name, other.column))));
            box.append(e);
        }
        const found = (desk.found || []).filter((f) => f.column === column && f.where === item.name);
        if (found.length) box.append(el('h3', '', 'To look into'), ...found.map((f) => this.finding(f, false)));
        box.append(row(button('Put this in a figure', () => desk.drawColumn(column)), button('What goes with it', () => desk.ask('related', [column]))));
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
            const at = el('div'), fig = figure(table, { x: { value: column, label: '', ...(c.type === 'date' ? { zone: 'UTC' } : {}) }, mark: 'histogram', theme: 'dark', size: { width: 366, height: 170, text: 11 }, alt: `How ${column} is spread over its values` });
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
            for (const s of [...(table.notes.problems || []), ...(table.notes.warnings || [])]) box.append(el('div', 'found', s));
        } else {
            const from = row(el('small', '', 'made from')); for (const i of item.inputs) from.append(i.kind === 'made' ? el('span', '', i.name) : button(i.name, () => desk.choose(i.name), 'link'));
            box.append(from);
        }
        if (item.code) { box.append(el('pre', '', item.code)); if (item.line) box.append(button('Go to it in the program', () => desk.goTo(item.line), 'link')); }
        if (!source) {
            box.append(el('h3', '', 'What it did'));
            const [a, b] = e.rows, max = Math.max(a, b, 1), bars = el('div', 'bars');
            for (const [k, n] of [['before', a], ['after', b]]) { const i = el('i'); i.style.width = `${(100 * n) / max}%`; bars.append(el('span', '', k), i, el('span', 'count', plural(n, 'row'))); }
            box.append(bars);
            for (const j of e.joins) {
                const all = j.matched + (j.leftOnly || 0);
                if (j.how !== 'cross' && all) { const m = el('div', 'match'), yes = el('i'), not = el('i', 'not'); yes.style.width = `${(100 * j.matched) / all}%`; not.style.width = `${(100 * j.leftOnly) / all}%`; m.append(yes, not); m.setAttribute('role', 'img'); m.setAttribute('aria-label', `${percent(j.matched, all)} found a match`); box.append(m); }
                box.append(el('p', '', joinText(j)));
            }
            const joins = new Set(e.joins.map(joinText));
            for (const l of e.text.split('\n').slice(1)) if (!joins.has(l)) box.append(el('p', '', l));
            box.append(el('small', '', item.ms >= 1 ? `worked out in ${say(Math.round(item.ms))} ms` : 'worked out in less than 1 ms'));
        }
        const found = (desk.found || []).filter((f) => f.where === item.name && f.column === null);
        if (found.length) box.append(el('h3', '', 'To look into'), ...found.map((f) => this.finding(f, false)));
        const used = desk.data.items.filter((i) => i.inputs.includes(item));
        if (used.length) { const to = row(el('small', '', 'goes into')); for (const i of used) to.append(button(i.name, () => desk.choose(i.name), 'link')); box.append(to); }
    }

    // --- what may be wrong -----------------------------------------------------------------------------------
    checks() {
        const { desk } = this, box = this.box.checks, tab = document.getElementById('checks-tab'), { found } = desk;
        box.textContent = '';
        if (!desk.data.items.length) { tab.textContent = 'Checks'; return; }
        if (!found) { tab.textContent = 'Checks'; box.append(el('p', '', 'Looking...')); return; }
        const open = found.filter((f) => f.level !== 'accepted'), high = open.filter((f) => f.level === 'high').length;
        tab.textContent = open.length ? `Checks (${high || open.length})` : 'Checks';
        box.append(el('p', '', !open.length ? 'Nothing found to look into.' : high ? `${plural(high, 'thing')} that can make an answer wrong, ${say(open.length - high)} good to know.` : `Nothing grave; ${plural(open.length, 'thing')} good to know.`));
        for (const f of found.slice(0, 120)) box.append(this.finding(f, true));
        if (found.length > 120) box.append(el('small', '', `and ${say(found.length - 120)} more`));
    }

    finding(f, named) {
        const { desk } = this, e = el('div', `found ${f.level}`), item = desk.data.items.find((i) => i.name === f.where), acts = el('div', 'row');
        if (named) e.append(button(`${f.where}${f.column ? `, ${f.column}` : ''}`, () => desk.choose(f.where, f.column), 'link where'));
        e.append(el('span', '', f.message));
        if (f.why) e.append(el('small', '', `Accepted: ${f.why}`));
        if (f.rows && f.rows.length) acts.append(button(f.rows.length > 1 ? 'Show a row' : 'Show the row', () => {
            // Each press goes to the next of the few rows there are.
            const id = `${f.where}|${f.column}|${f.kind}`, k = this.next.get(id) || 0;
            this.next.set(id, (k + 1) % f.rows.length); desk.show(f, f.rows[k]);
        }));
        if (f.level !== 'accepted' && item) {
            let r = null;
            try { r = item.variable ? remedyFor(f, item) : null; } catch { r = null; }
            if (r) acts.append(button(r.label, () => desk.remedy(f, r)));
            if (item.call >= 0) acts.append(button('Accept', () => desk.accept(f)));
        }
        if (acts.children.length) e.append(acts);
        return e;
    }

    // --- figures and answers -----------------------------------------------------------------------------------------------
    figures() {
        const { desk } = this, box = this.box.figures, list = desk.data.figures, tab = document.getElementById('figures-tab');
        box.textContent = ''; tab.textContent = list.length ? `Results (${list.length})` : 'Results';
        if (!list.length) { box.append(el('p', '', 'Choose columns, then draw a figure of them or ask something; the answer stands here.')); return; }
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
            if (f.line) acts.append(button('Program', () => desk.goTo(f.line), 'link'));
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
