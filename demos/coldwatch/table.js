// The table: as many rows as fit are on the page, however long the list. A box
// keeps its row while it can be seen, so a new order is rows moving, not text
// changing under the eye.

import { CARGOES, PORTS, SHIPS, STATES, SAMPLES, fleet as f } from './fleet.js';
import { day, colour, along } from './paint.js';

export const ROW = 30;
const COLUMNS = [['box', 'Box'], ['cargo', 'Cargo'], ['from', 'From'], ['to', 'To'], ['ship', 'Ship'], ['set', 'Set'], ['now', 'Now'], ['off', 'Off by'], ['', 'The last day'], ['eta', 'Lands in'], ['state', 'State']];
const degrees = (v) => (v < 0 ? '\u2212' : '') + Math.abs(v).toFixed(1);
const signed = (v) => (Math.abs(v) < 0.05 ? '0.0' : (v < 0 ? '\u2212' : '+') + Math.abs(v).toFixed(1));
export const lasts = (h) => (h < 48 ? Math.ceil(h) + ' h' : Math.round(h / 24) + ' days');
export { degrees, signed };

export function table({ body, rows, head, onSort, onPick }) {
    const shown = new Map(), spare = [];
    let list = null, count = 0, picked = -1, words = [];

    head.innerHTML = COLUMNS.map(([k, name]) => `<button class="c-${k || 'day'}" ${k ? `data-by="${k}"` : 'disabled'}>${name}</button>`).join('');
    head.addEventListener('click', (e) => { const by = e.target.dataset.by; if (by) onSort(by); });

    function make() {
        const el = document.createElement('div'); el.className = 'row';
        const row = { el, box: -1, cells: {}, said: {}, at: -1, key: -1 };
        for (const [k] of COLUMNS) { const c = document.createElement(k ? 'span' : 'canvas'); c.className = 'c-' + (k || 'day'); el.append(c); row.cells[k || 'day'] = c; }
        row.bar = document.createElement('i'); row.num = document.createElement('b'); row.cells.off.append(row.bar, row.num);
        row.cells.day.width = 240; row.cells.day.height = 52; row.ctx = row.cells.day.getContext('2d'); row.ctx.scale(2, 2);
        el.addEventListener('pointerdown', () => onPick(row.box));
        rows.append(el);
        return row;
    }
    const say = (row, k, text, el = row.cells[k]) => { if (row.said[k] !== text) { row.said[k] = text; el.textContent = text; } };
    // A name, with what was typed marked in it.
    const name = (row, k, text) => {
        const low = text.toLowerCase(), hit = words.find((w) => (!w.only || w.only === k) && low.includes(w.word)), key = text + '|' + (hit?.word ?? '');
        if (row.said[k] === key) return; row.said[k] = key;
        if (!hit) { row.cells[k].textContent = text; return; }
        const at = low.indexOf(hit.word), m = document.createElement('mark'); m.textContent = text.slice(at, at + hit.word.length);
        row.cells[k].replaceChildren(text.slice(0, at), m, text.slice(at + hit.word.length));
    };
    function names(row) {
        const i = row.box;
        name(row, 'box', f.id[i]); name(row, 'cargo', CARGOES[f.cargo[i]].name); name(row, 'from', PORTS[f.from[i]]); name(row, 'to', PORTS[f.to[i]]);
        name(row, 'ship', SHIPS[f.ship[i]]); say(row, 'set', degrees(f.set[i]));
    }
    function values(row) {
        const i = row.box, key = f.at[i];
        if (row.key === key) return; row.key = key;
        names(row);
        say(row, 'now', degrees(f.now[i])); say(row, 'off', signed(f.off[i]), row.num); say(row, 'eta', lasts(f.eta[i])); name(row, 'state', STATES[f.state[i]]);
        row.bar.style.transform = `scaleX(${along(f.off[i]).toFixed(3)})`; row.bar.style.backgroundColor = colour(i);
        if (row.state !== f.state[i]) { row.state = f.state[i]; row.el.dataset.state = STATES[row.state]; }
        day(row.ctx, i, 120, 26);
    }

    return {
        show(l, n, w) { list = l; count = n; words = w; rows.style.height = n * ROW + 'px'; for (const r of shown.values()) r.key = -1; },
        draw() {
            const first = Math.max(0, Math.floor(body.scrollTop / ROW) - 2), last = Math.min(count, first + Math.ceil(body.clientHeight / ROW) + 5);
            const want = new Map(); for (let k = first; k < last; k++) want.set(list[k], k);
            for (const [box, row] of shown) if (!want.has(box)) { shown.delete(box); spare.push(row); }
            for (const [box, k] of want) {
                let row = shown.get(box);
                if (!row) {
                    row = spare.pop() ?? make(); shown.set(box, row); row.box = box; row.key = -1; row.at = -1;
                    if (row.picked !== (box === picked)) { row.picked = box === picked; row.el.classList.toggle('picked', row.picked); }
                }
                if (row.at !== k) {
                    const from = row.at; row.at = k; row.el.style.transform = `translateY(${k * ROW}px)`; row.move?.cancel(); row.move = null;
                    // The one that is getting worse goes over those that make room.
                    row.el.style.zIndex = from > k ? 1 : 0;
                    if (from >= 0) row.move = row.el.animate([{ transform: `translateY(${from * ROW}px)` }, { transform: `translateY(${k * ROW}px)` }], { duration: 260, easing: 'cubic-bezier(.2, .7, .2, 1)' });
                }
                values(row);
            }
            for (const r of spare) if (r.at !== -2) { r.at = -2; r.move?.cancel(); r.move = null; r.el.style.transform = 'translateY(-100px)'; }
        },
        pick(box) { picked = box; for (const r of shown.values()) { r.picked = r.box === box; r.el.classList.toggle('picked', r.picked); } },
        place(box) { for (let k = 0; k < count; k++) if (list[k] === box) return k; return -1; },
        reveal(k) { const y = k * ROW; if (y < body.scrollTop) body.scrollTop = y; else if (y + ROW > body.scrollTop + body.clientHeight) body.scrollTop = y + ROW - body.clientHeight; },
        sorted(by, down) { for (const b of head.children) b.setAttribute('aria-sort', b.dataset.by === by ? (down ? 'descending' : 'ascending') : 'none'); },
    };
}
