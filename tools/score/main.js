// Score: a piano page written with the mouse or the keys, engraved as it is written, and played.
import { boot, ids, h } from '/lib/kit/index.js';
import { History } from '/lib/kit/history.js';
import { Project } from '/lib/kit/project.js';
import { documentCommands } from '/lib/kit/editor.js';
import { saveWav } from '/lib/kit/audio.js';
import { STAFF, barTicks, midi, nameOf, parse, print, ticksOf } from '/lib/score/score.js';
import { MIDDLE, clefs } from '/lib/score/notes.js';
import { engrave } from '/lib/score/engrave.js';
import { draw, measurer } from '/lib/score/draw.js';
import { perform } from '/lib/score/perform.js';
import { RATE } from '/lib/score/piano.js';
import * as edit from '/lib/score/edit.js';
import { palette } from './palette.js';
import { player } from './sound.js';

const el = ids('desk', 'pages', 'play', 'title', 'subtitle', 'by', 'words', 'bpm', 'key', 'noteWords', 'more', 'less', 'where'), sound = player(), history = new History({ limit: 300 });
const BLUE = '#2466c9', PLAYED = '#c4541a', GHOST = 'rgba(36, 102, 201, 0.55)', KEYS = ['C flat', 'G flat', 'D flat', 'A flat', 'E flat', 'B flat', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F sharp', 'C sharp'];
let score = parse(await (await fetch('/app/barcarolle.txt')).text()), page = null, clef = [], views = [], played = null;
// What is chosen (from one place to another), where the next letter goes, and what it will be.
let sel = { b: 0, v: 'rh', t: 0 }, anchor = null, caret = { ...sel }, head = null, pen = { base: 4, dots: 0, rest: false, alter: null }, second = false, ghost = null, lastP = 35;

// --- the page ---------------------------------------------------------------

const measure = measurer(document.createElement('canvas').getContext('2d'));
function lay() {
    page = engrave(score, { measureText: measure }); clef = clefs(score); played = null;
    while (views.length > page.pages.length) views.pop().box.remove();
    while (views.length < page.pages.length) { const base = h('canvas'), over = h('canvas'), box = h('div.page', {}, base, over), n = views.length; el.pages.appendChild(box); views.push({ box, base, over }); over.addEventListener('mousemove', (e) => move(n, e)); over.addEventListener('mouseleave', () => { ghost = null; marks(); }); over.addEventListener('mousedown', (e) => press(n, e)); }
    size();
}
function size() {
    const P = page.pages[0], wide = Math.max(620, Math.min(1240, el.desk.clientWidth - 60)), scale = wide / P.width, dpr = window.devicePixelRatio || 1;
    for (const [i, V] of views.entries()) { const tall = Math.round(P.height * scale); V.scale = scale; V.dpr = dpr; V.box.style.width = wide + 'px'; V.box.style.height = tall + 'px'; for (const c of [V.base, V.over]) { c.width = Math.round(wide * dpr); c.height = Math.round(tall * dpr); c.style.width = wide + 'px'; c.style.height = tall + 'px'; } draw(V.base.getContext('2d'), page.pages[i], { scale: scale * dpr }); }
    marks();
}
const eventAt = ({ b, v, t }) => { for (const [n, P] of page.pages.entries()) { const o = P.events.find((q) => q.b === b && q.v === v && Math.abs(q.e.t - t) < 1); if (o) return { o, n, S: P.systems[o.system] }; } return null; };
/** Where a time in a bar is across the page. */
function acrossAt(b, t) { for (const [n, P] of page.pages.entries()) for (const S of P.systems) { const q = S.bars.find((x) => x.b === b); if (!q) continue; const c = [...q.columns, [q.ticks, q.x1]]; let i = 0; while (i + 2 < c.length && c[i + 1][0] <= t) i++; return { n, S, x: c[i][1] + (c[i + 1][1] - c[i][1]) * (t - c[i][0]) / Math.max(1, c[i + 1][0] - c[i][0]) }; } return null; }

// Everything that is not ink: what is chosen, where the next note goes, the note under the mouse, what is sounding.
function marks(now = null) {
    const chosen = new Set(anchor ? edit.between(score, anchor, sel) : [edit.at(score, sel)?.e]), sounding = new Set();
    if (now !== null) for (const q of played.notes) if (q.at <= now && q.at + Math.max(0.12, q.long) > now) sounding.add(score.bars[q.b].voices[q.v][q.i]);
    for (const [n, V] of views.entries()) {
        const ctx = V.over.getContext('2d'), k = V.scale * V.dpr; ctx.clearRect(0, 0, V.over.width, V.over.height); if (!page.pages[n]) continue;
        const tint = (set, ink, one = null) => draw(ctx, page.pages[n], { scale: k, ink, only: (it) => it.o && set.has(it.o.e) && !(one !== null && it.h && it.h.n.p !== one) });
        if (now !== null) tint(sounding, PLAYED); else tint(chosen, BLUE, anchor ? null : head);
        ctx.save(); ctx.scale(k, k);
        if (now === null) {
            const c = acrossAt(caret.b, caret.t); if (c?.n === n) { const y = c.S.Y[STAFF[caret.v]]; ctx.fillStyle = 'rgba(36, 102, 201, 0.8)'; ctx.fillRect(c.x - 0.75, y - 3.1, 0.16, 6.2); ctx.beginPath(); ctx.moveTo(c.x - 1.2, y - 3.6); ctx.lineTo(c.x - 0.14, y - 3.6); ctx.lineTo(c.x - 0.67, y - 2.8); ctx.fill(); }
            if (ghost?.n === n) {
                const g = ghost; ctx.fillStyle = ctx.strokeStyle = GHOST; ctx.lineWidth = 0.16; const items = [], Y = g.S.Y[STAFF[g.v]], low = Math.abs(g.y), name = pen.base === 1 ? 'head.whole' : pen.base === 2 ? 'head.half' : 'head.black';
                for (let y = 3; y <= low + 0.01; y++) items.push({ k: 'line', x0: g.x - 0.35, x1: g.x + 1.6, y0: Y - Math.sign(g.y) * y, y1: Y - Math.sign(g.y) * y, w: 0.16 });
                if (pen.rest) items.push({ k: 'glyph', name: 'rest.' + pen.base, x: g.x, y: Y, s: 1 }); else { items.push({ k: 'glyph', name, x: g.x, y: Y - g.y, s: 1 }); const up = g.y < 0; if (pen.base > 1) items.push({ k: 'line', x0: g.x + (up ? 1.12 : 0.06), x1: g.x + (up ? 1.12 : 0.06), y0: Y - g.y, y1: Y - g.y + (up ? -3.4 : 3.4), w: 0.12 }); if (pen.base > 4) items.push({ k: 'glyph', name: `flag.${pen.base}${up ? '' : 'd'}`, x: g.x + (up ? 1.06 : 0), y: Y - g.y + (up ? -3.4 : 3.4), s: 1 }); if (pen.dots) items.push({ k: 'glyph', name: 'dot', x: g.x + 1.6, y: Y - (Number.isInteger(g.y) ? g.y + 0.5 : g.y), s: 1 }); }
                ctx.restore(); draw(ctx, { items }, { scale: k, ink: GHOST }); ctx.save(); ctx.scale(k, k);
            }
        }
        ctx.restore();
    }
}

// --- the mouse ----------------------------------------------------------------

function under(n, e) {
    const V = views[n], P = page.pages[n], r = V.over.getBoundingClientRect(), x = (e.clientX - r.left) / V.scale, y = (e.clientY - r.top) / V.scale; let S = null, staff = 0, near = 7;
    for (const q of P.systems) for (const s of [0, 1]) { const d = Math.max(0, Math.abs(y - q.Y[s]) - 2); if (d < near) { near = d; S = q; staff = s; } } if (!S) return null;
    for (const o of P.events) for (const f of o.heads) if (P.systems[o.system] === S && Math.abs(x - o.X - f.x - 0.6) < 0.85 && Math.abs(y - (o.Y - f.y)) < 0.5) return { S, o, f };
    const bar = S.bars.find((q) => x >= q.x0 && x < q.x1); if (!bar) return null; const v = ['rh', 'lh'][staff] + (second ? '2' : ''), es = score.bars[bar.b].voices[v] ?? [], c = [...bar.columns, [bar.ticks, bar.x1]];
    let i = 0; while (i + 2 < c.length && x > c[i + 1][1] - 0.4) i++; const t = c[i][0] + (c[i + 1][0] - c[i][0]) * Math.max(0, Math.min(0.999, (x - c[i][1] + 0.4) / (c[i + 1][1] - c[i][1])));
    const at = edit.at(score, { b: bar.b, v, t }), grid = Math.min(960, ticksOf(pen.base)), start = at?.e.t ?? 0, place = { b: bar.b, v, t: at && !at.e.rest ? start : start + Math.floor((t - start + 1) / grid) * grid };
    const m = Math.round((S.Y[staff] - y) * 2), p = m + MIDDLE[clef[bar.b].at(staff, place.t)]; if (Math.abs(m) > 16) return null; void es;
    return { S, place, p, y: m / 2, x: eventAt(place)?.o.X ?? acrossAt(bar.b, place.t).x };
}
function move(n, e) {
    if (sound.playing) return; const u = under(n, e), was = ghost; ghost = u?.place && { n, S: u.S, v: u.place.v, x: u.x, y: u.y }; views[n].over.style.cursor = u?.o ? 'pointer' : 'default';
    if (was?.x !== ghost?.x || was?.y !== ghost?.y || !was !== !ghost) marks();
}
function press(n, e) {
    if (e.button) return; stop(); document.activeElement?.blur?.(); const u = under(n, e); if (!u) return; ghost = null;
    if (u.o) { const place = { b: u.o.b, v: u.o.v, t: u.o.e.t }; second = u.o.v.endsWith('2'); if (e.shiftKey && u.o.v === sel.v) choose(place, anchor ?? sel); else { choose(place); head = u.f.n.p; pick(u.o.e); marks(); hear(u.o.e); drag(n, place, u); } return; }
    const here = edit.at(score, u.place), tone = toned(u.place, u.p);
    if (here && !here.e.rest && !pen.rest) act('Note in a chord', () => edit.toggleNote(score, u.place, tone), u.place); else act('Note', () => { edit.put(score, u.place, { base: pen.base, dots: pen.dots, notes: pen.rest ? [] : [tone] }); }, u.place);
    after(u.place, tone);
}
// A head dragged goes up and down its staff.
function drag(n, place, { f, S }) {
    const V = views[n], r = V.over.getBoundingClientRect(), staff = STAFF[place.v]; let p = f.n.p, before = null;
    const go = (e) => { const to = Math.round((S.Y[staff] - (e.clientY - r.top) / V.scale) * 2) + MIDDLE[clef[place.b].at(staff, place.t)]; if (to === p || Math.abs(to - p) > 21 || edit.at(score, place).e.notes.some((q) => q.p === to)) return; before ??= structuredClone(score); edit.change(score, place, (e2) => { const q = e2.notes.find((m) => m.p === p); Object.assign(q, edit.toneAt(score, place, to)); e2.notes.sort((a, b) => a.p - b.p); }); head = p = to; lay(); hear(edit.at(score, place).e); };
    const end = () => { document.removeEventListener('mousemove', go); document.removeEventListener('mouseup', end); if (before) { const now = structuredClone(score); history.record('Move a note', () => set(now), () => set(before)); show(); } }; document.addEventListener('mousemove', go); document.addEventListener('mouseup', end);
}

// --- what is done to it ---------------------------------------------------------

const set = (s) => { score = structuredClone(s); for (const q of [sel, caret]) if (q.b >= score.bars.length) Object.assign(q, { b: score.bars.length - 1, t: 0 }); anchor = null; lay(); show(); };
function act(label, fn, at = sel) { stop(); const before = structuredClone(score); if (fn() === false) return false; const now = structuredClone(score); history.record(label, () => set(now), () => set(before)); void at; lay(); show(); return true; }
const toned = (place, p) => { const n = edit.toneAt(score, place, p); if (pen.alter !== null) n.alter = pen.alter; lastP = p; return n; };
function choose(place, from = null) { sel = { ...place }; anchor = from; caret = { ...place }; head = null; marks(); show(); reveal(); }
/** After a note is written: it is chosen, and the next goes after it. */
function after(place, tone) { const here = edit.at(score, place); sel = { ...place }; anchor = null; head = null; pen.alter = null; caret = edit.step(score, place, 1) ?? { ...place }; if (here && !pen.rest && tone) hear(here.e); marks(); show(); reveal(); }
/** The pen takes the length of what is chosen. */
function pick(e) { pen.base = e.base; pen.dots = e.dots; pen.rest = false; pen.alter = null; show(); }
const hear = (e) => sound.note(e.notes.map(midi)), apart = () => sel.b !== caret.b || Math.abs(sel.t - caret.t) > 1, range = () => (anchor ? edit.between(score, anchor, sel) : [edit.at(score, sel)?.e].filter(Boolean));
function letter(step, chord) {
    const place = chord ? sel : caret; let p = Math.floor(lastP / 7) * 7 + step; if (p - lastP > 3) p -= 7; else if (lastP - p > 3) p += 7;
    if (chord) { const e = edit.at(score, sel)?.e; if (!e?.notes.length) return; p = e.notes.at(-1).p; p += ((step - p) % 7 + 7) % 7 || 7; act('Note in a chord', () => edit.toggleNote(score, sel, toned(sel, p))); hear(edit.at(score, sel).e); return; }
    pen.rest = false; const tone = toned(place, p); act('Note', () => { edit.put(score, place, { base: pen.base, dots: pen.dots, notes: [tone] }); }); after(place, tone);
}
function shift(by) { act('Move', () => { let any = false; for (const e of range()) for (const n of e.notes) { if (head !== null && !anchor && n.p !== head) continue; any = true; const place = placeOf(e); Object.assign(n, Math.abs(by) === 7 ? { p: n.p + by } : edit.toneAt(score, place, n.p + by)); } if (head !== null) head += by; return any; }); const e = edit.at(score, sel)?.e; if (e?.notes.length) { lastP = e.notes.at(-1).p; hear(e); } }
const placeOf = (e) => { for (let b = 0; b < score.bars.length; b++) if (score.bars[b].voices[sel.v]?.includes(e)) return { b, v: sel.v, t: e.t }; return sel; };
function sign(id) {
    const [what, how] = id.split(':'), es = range(), e = es[0], notes = es.filter((q) => q.notes.length), a = anchor ?? sel;
    if (what === 'len') { pen.base = Number(how); pen.dots = 0; if (!apart() && !anchor && e) act('Length', () => edit.setLength(score, sel, pen.base, pen.dots)); else show(); }
    else if (what === 'dot') { pen.dots = pen.dots ? 0 : 1; if (!apart() && !anchor && e) act('Dot', () => edit.setLength(score, sel, e.base, pen.dots)); else show(); }
    else if (what === 'rest') { if (apart()) { pen.rest = !pen.rest; show(); } else { act('Rest', () => { edit.put(score, caret, { base: pen.base, dots: pen.dots }); }); after(caret, null); } }
    else if (what === 'triplet') { const at = { ...caret }; if (act('Triplet', () => edit.tuplet(score, at, pen.base === 1 ? 4 : pen.base))) choose(at); else app.status.set('No room for three there: a triplet stays inside its bar'); }
    else if (what === 'alter') { if (notes.length) { act('Sharp or flat', () => { for (const q of notes) for (const n of q.notes) if (head === null || n.p === head || anchor) n.alter = how === '0' ? 0 : Math.max(-2, Math.min(2, n.alter + Number(how))); }); hear(notes[0]); } else { pen.alter = pen.alter === Number(how) ? null : Number(how); show(); } }
    else if (what === 'tie') act('Tie', () => { const next = edit.step(score, sel, 1), to = next && edit.at(score, next)?.e, same = e?.notes.filter((n) => to?.notes.some((m) => m.p === n.p && m.alter === n.alter)) ?? []; if (!same.length) { app.status.set('A tie goes to the same note after it: write that one first'); return false; } const on = same.every((n) => n.tie); for (const n of same) if (on) delete n.tie; else n.tie = true; });
    else if (what === 'slur' || what === 'hair') { const to = anchor ? sel : edit.step(score, sel, 1); if (!to || !act(what, () => (what === 'slur' ? edit.slur(score, a, to) : edit.hairpin(score, a, to, how)))) app.status.set('Choose where it ends too: click its first note, then its last with Shift held'); }
    else if (what === 'mark') act('Mark', () => { if (!notes.length) return false; const on = notes.every((q) => q.marks?.includes(how)); for (const q of notes) { q.marks = (q.marks ?? []).filter((m) => m !== how); if (!on) q.marks.push(how); if (!q.marks.length) delete q.marks; } });
    else if (what === 'loud') act('Loudness', () => { if (!e) return false; if (e.loud === how) delete e.loud; else e.loud = how; });
    else if (what === 'pedal') act('Pedal', () => { if (!e) return false; const last = es.at(-1); if (e.pedal === 'down') { delete e.pedal; if (last !== e) delete last.pedal; } else { e.pedal = 'down'; if (last !== e) last.pedal = 'up'; } });
    else if (what === 'voice') { second = !second; const v = sel.v.slice(0, 2) + (second ? '2' : ''); sel = { b: sel.b, v, t: sel.t }; anchor = null; caret = { ...sel }; marks(); show(); }
}

// --- the keys -----------------------------------------------------------------------

const KEY = { 1: 'len:1', 2: 'len:2', 3: 'len:4', 4: 'len:8', 5: 'len:16', 6: 'len:32', '.': 'dot', k: 'triplet', r: 'rest', '-': 'alter:-1', '+': 'alter:1', '=': 'alter:1', n: 'alter:0', t: 'tie', s: 'slur', ',': 'mark:staccato', _: 'mark:tenuto', '>': 'mark:accent', '@': 'mark:fermata', '[': 'hair:<', ']': 'hair:>', p: 'pedal', v: 'voice' };
document.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || /INPUT|SELECT|TEXTAREA/.test(e.target?.tagName ?? '')) return; const k = e.key, low = k.toLowerCase(); let done = true;
    if (k === ' ') toggle(); else if (/^[a-g]$/.test(low)) letter('cdefgab'.indexOf(low), e.shiftKey);
    else if (k === 'ArrowLeft' || k === 'ArrowRight') { stop(); const by = k === 'ArrowRight' ? 1 : -1, to = !e.shiftKey && by < 0 && apart() ? sel : !e.shiftKey && by > 0 && apart() ? caret : edit.step(score, sel, by); if (to) { choose(to, e.shiftKey ? anchor ?? { ...sel } : null); const q = edit.at(score, to)?.e; if (q && !anchor) { pick(q); if (q.notes.length) { lastP = q.notes.at(-1).p; hear(q); } } } }
    else if (k === 'ArrowUp' || k === 'ArrowDown') shift((k === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 7 : 1));
    else if (k === 'Backspace' || k === 'Delete') { const at = { ...sel }; act('Remove', () => { if (!anchor) return edit.remove(score, sel, head); const places = edit.between(score, anchor, sel).filter((q) => q.notes.length).map(placeOf); for (const q of places) edit.remove(score, q); return places.length > 0; }); choose(at); }
    else if (k === 'Escape') { stop(); choose(sel); } else if (KEY[k] ?? KEY[low]) sign(KEY[k] ?? KEY[low]); else done = false; if (done) e.preventDefault();
});

// --- playing -------------------------------------------------------------------------

function toggle() {
    if (sound.playing) { stop(); return; } played ??= perform(score); const from = sel.b === 0 && sel.t < 1 ? 0 : Math.max(0, played.when(sel.b, sel.t) - 0.05); ghost = null; el.play.textContent = 'Stop'; sound.play(played, from, stop); let shown = -1;
    const frame = () => { if (!sound.playing) return; const t = sound.time; if (t !== null) { marks(t); const bar = played.bars.findIndex((q) => t < q.end); if (bar >= 0 && bar !== shown) { shown = bar; revealBar(played.bars[bar].b); } } requestAnimationFrame(frame); }; requestAnimationFrame(frame);
}
function stop() { const was = el.play.textContent === 'Stop'; sound.stop(); if (was) { el.play.textContent = 'Play'; marks(); } }

// --- round the page --------------------------------------------------------------------

function revealBar(b) { const c = acrossAt(b, 0); if (!c) return; const V = views[c.n], top = V.box.offsetTop + (c.S.Y[0] - 8) * V.scale, end = V.box.offsetTop + (c.S.Y[1] + 8) * V.scale; if (top < el.desk.scrollTop) el.desk.scrollTop = Math.max(0, top); else if (end > el.desk.scrollTop + el.desk.clientHeight) el.desk.scrollTop = Math.min(top, end - el.desk.clientHeight + 40); }
const reveal = () => revealBar(caret.b);
const signs = palette(document.querySelector('#palette'), sign), app = boot({ menu: false });
for (let k = -7; k <= 7; k++) el.key.appendChild(h('option', { value: String(k) }, KEYS[k + 7] + (k ? ` (${Math.abs(k)}${k > 0 ? '\u266f' : '\u266d'})` : '')));
function show() {
    const es = range(), e = es[0], on = new Set(['len:' + pen.base]); if (pen.dots) on.add('dot'); if (pen.rest) on.add('rest'); if (second) on.add('voice'); if (pen.alter !== null) on.add('alter:' + pen.alter);
    if (e) { for (const m of e.marks ?? []) on.add('mark:' + m); if (e.loud) on.add('loud:' + e.loud); if (e.hair) on.add('hair:' + e.hair); if (e.pedal === 'down') on.add('pedal'); if (e.notes.some((n) => n.tie)) on.add('tie'); if (e.tuplet) on.add('triplet'); if (e.notes.length === 1 && e.notes[0].alter) on.add('alter:' + Math.sign(e.notes[0].alter)); } signs.light(on);
    for (const k of ['title', 'subtitle', 'by']) if (document.activeElement !== el[k]) el[k].value = score[k]; if (document.activeElement !== el.words) el.words.value = score.tempo.words; if (document.activeElement !== el.bpm) el.bpm.value = score.tempo.bpm; el.key.value = String(score.bars[sel.b].key); if (document.activeElement !== el.noteWords) el.noteWords.value = e?.words ?? '';
    const hand = STAFF[sel.v] ? 'left' : 'right', bar = sel.b + (score.bars[0].pickup ? 0 : 1); el.where.textContent = `Bar ${bar || 'before the first'}, ${hand} hand${second ? ', second voice' : ''}: ${es.length > 1 ? `${es.length} chosen` : e?.notes.length ? e.notes.map((n) => nameOf(n).replace('##', '\u{1d12a}').replace('#', '\u266f').replace(/(?<=.)b/, '\u266d')).join(' ') : 'a rest'}. Click the staff or type A to G to write.`;
}
const field = (id, label, fn) => el[id].addEventListener('change', () => act(label, () => fn(el[id].value)));
field('title', 'Title', (x) => { score.title = x; }); field('subtitle', 'Subtitle', (x) => { score.subtitle = x; }); field('by', 'By', (x) => { score.by = x; }); field('words', 'Tempo', (x) => { score.tempo.words = x; }); field('bpm', 'Tempo', (x) => { const n = Number(x); if (!(n >= 20 && n <= 300)) return false; score.tempo.bpm = n; score.tempo.shown = true; });
field('key', 'Key', (x) => edit.setKey(score, sel.b, Number(x))); field('noteWords', 'Words', (x) => { const e = edit.at(score, sel)?.e; if (!e) return false; if (x) e.words = x; else delete e.words; });
el.more.addEventListener('click', () => { act('Add a bar', () => { edit.addBar(score, sel.b); }); choose({ b: sel.b + 1, v: sel.v, t: 0 }); }); el.less.addEventListener('click', () => { if (act('Remove a bar', () => edit.removeBar(score, sel.b))) choose({ b: Math.min(sel.b, score.bars.length - 1), v: sel.v, t: 0 }); }); el.play.addEventListener('click', () => { el.play.blur(); toggle(); });
const project = new Project({ app: 'score', schema: 1, history, serialize: () => ({ text: print(score) }), deserialize: (d) => { set(parse(d.text)); choose({ b: 0, v: 'rh', t: 0 }); }, onNew: () => { set(edit.blank()); choose({ b: 0, v: 'rh', t: 0 }); } });
const doc = documentCommands({ history, project, undoButton: '#undo', redoButton: '#redo' });
async function exportSound() { app.status.set('Playing it into a file...'); const { l, r } = await sound.whole(perform(score)), both = new Float32Array(l.length * 2); for (let i = 0; i < l.length; i++) { both[2 * i] = l[i]; both[2 * i + 1] = r[i]; } const path = saveWav(both, RATE, { channels: 2, defaultName: `${score.title || 'score'}.wav` }); app.status.set(path ? `Saved ${path}` : ''); }
boot({ menu: { file: [...doc.menu.file, { id: 'file.sound', label: 'Export Sound...' }], handlers: { ...doc.menu.handlers, 'file.sound': exportSound } } });
new ResizeObserver(() => { if (page) size(); }).observe(el.desk);
lay(); choose({ b: 1, v: 'rh', t: 0 }); pick(edit.at(score, sel).e); app.status.set('');
globalThis.scoreApp = { get score() { return score; }, get text() { return print(score); }, get page() { return page; }, get sel() { return sel; }, get caret() { return caret; }, views, sound, barTicks, exportSound };
