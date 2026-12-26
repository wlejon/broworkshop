// main.js — Thistle Halt: the timetable on its wall and on a telephone, one clock for both. Click the sheet to be there at that minute; click a half of the telephone to have it alone.
// Left and right a minute (with shift ten), up and down how far off you are, D the day, space lets the day run, N is now, S turns a narrow window over to the sheet, P prints it.
import { createPocket } from '/lib/timetable/pocket.js';
import { createSheet } from '/lib/timetable/sheet.js';
import { clock } from '/lib/timetable/service.js';
import { SAYS, service } from './trains.js';
const wall = document.getElementById('wall'), phone = document.getElementById('phone'), said = document.getElementById('said'), sheet = createSheet(service, SAYS), pocket = createPocket(service);
let now = service.when(new Date()), pace = 1 / 60, away = 3, only = null, shown = null, much = 0, turned = false, last = null, still = null, drawn = '', held = false;

function lay() {
    const k = devicePixelRatio || 1, W = innerWidth, H = innerHeight, narrow = W < H * 0.8; document.body.className = narrow ? (turned ? 'sheet' : 'pocket') : 'both'; const tall = narrow ? Math.min(H, W * sheet.height / sheet.width) : H * 0.94, ph = narrow ? H : Math.min(H * 0.8, 844), pw = narrow ? W : ph * 390 / 844;
    const size = (c, w, h) => { c.width = Math.round(w * k); c.height = Math.round(h * k); c.style.width = `${w}px`; c.style.height = `${h}px`; }; size(wall, tall * sheet.width / sheet.height, tall); size(phone, pw, ph);
    still = document.createElement('canvas'); still.width = wall.width; still.height = wall.height; const g = still.getContext('2d'); g.scale(wall.width / sheet.width, wall.width / sheet.width); sheet.draw(g); drawn = '';
}
function show() {
    const key = `${now.day} ${now.minute.toFixed(2)} ${away.toFixed(2)} ${only} ${much.toFixed(3)}`; if (key === drawn) return; drawn = key; const g = wall.getContext('2d'), s = wall.width / sheet.width; g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(still, 0, 0); g.setTransform(s, 0, 0, s, 0, 0); for (const q of sheet.hand(now)) { g.fillStyle = q.fill; g.beginPath(); for (const c of q.contours) { c.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); } g.fill(); }
    const walk = Object.fromEntries(service.ways.map((w) => [w.key, away ? away + Math.max(0, w.run - service.ways[0].run) : 0])), says = pocket.draw(phone.getContext('2d'), { width: phone.width, height: phone.height, now, walk, only: shown, much }), line = service.ways.filter((w) => !only || only === w.key).map((w) => `To ${w.name}: ${says[w.key].word}. ${clock(says[w.key].train.at)}. ${says[w.key].line}`).join(' '); if (said.dataset.of !== Object.values(says).map((q) => q.word + q.train.at).join()) { said.dataset.of = Object.values(says).map((q) => q.word + q.train.at).join(); said.textContent = line; }
    return says;
}
/** The same clock a while later; at the turn of the day it is the next day. */
function pass(minutes) { const m = now.minute + minutes, d = now.date; const day = (n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12); if (m >= 1620) now = service.when(new Date(day(1).setHours(0, m - 1440, 0))); else if (m < 180) now = service.when(new Date(day(0).setHours(0, m, 0))); else now = { ...now, minute: m }; }
function go(day, minute) { let d = now.date; for (let i = 0; i < 9 && service.when(d).day !== day; i++) d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 12); now = { ...service.when(new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12)), minute }; pace = 1 / 60; }
function choose(k) { only = only === k ? null : k; if (only) shown = only; }

const minuteAt = (e) => { const r = wall.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * sheet.width, y = (e.clientY - r.top) / r.height * sheet.height; for (const [day, f] of Object.entries(sheet.fields)) if (y >= f.top && y < f.bottom && x >= sheet.left && x < sheet.left + 60 * sheet.per) return [day, (f.h0 + Math.floor((y - f.top) / (f.bottom - f.top) * (f.h1 - f.h0 + 1))) * 60 + (x - sheet.left) / sheet.per]; return null; };
let down = false; wall.addEventListener('pointerdown', (e) => { const p = minuteAt(e); if (p) { down = true; go(...p); } }); addEventListener('pointermove', (e) => { const p = down && minuteAt(e); if (p) go(...p); }); addEventListener('pointerup', () => { down = false; });
phone.addEventListener('click', (e) => { const r = phone.getBoundingClientRect(), k = pocket.at((e.clientX - r.left) / r.width * phone.width, (e.clientY - r.top) / r.height * phone.height); if (k) choose(k); });
/** The sheet to its size, a metre broad, as a PDF; gives its path. */
function print(folder = bro.app.dataDir) { const page = document.createElement('div'), px = 96 / 25.4; page.innerHTML = sheet.svg; const s = page.firstElementChild; s.setAttribute('width', sheet.width * px); s.setAttribute('height', sheet.height * px); s.style.display = 'block'; page.style.cssText = `position:absolute;left:-99999px;top:0;width:${sheet.width * px}px`; document.body.append(page); const path = `${folder}/thistle-halt.pdf`; try { bro.pdf.print(page, { size: { width: sheet.width * px, height: sheet.height * px }, margins: 0, path }); } finally { page.remove(); } return path; }
addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 10 : 1; if (e.key === 'ArrowRight') pass(step); else if (e.key === 'ArrowLeft') pass(-step); else if (e.key === 'ArrowUp') away = Math.min(30, away + 1); else if (e.key === 'ArrowDown') away = Math.max(0, away - 1); else if (e.key === ' ') pace = pace > 0.1 ? 1 / 60 : 6; else if (e.key === 'n') { now = service.when(new Date()); pace = 1 / 60; }
    else if (e.key === 'd') { const i = service.days.findIndex((d) => d.key === now.day); go(service.days[(i + 1) % service.days.length].key, now.minute); } else if (e.key === 's') { turned = !turned; lay(); } else if (e.key === 'p') document.title = `Thistle Halt, printed: ${print()}`; else if (e.key === 'Escape') only = null; else return; e.preventDefault();
});
addEventListener('resize', lay);
/** For a film: somebody else has the clock. */
globalThis.page = { hold() { held = true; }, set(day, minute, o = {}) { go(day, minute); away = o.away ?? away; if ('only' in o) { only = o.only; if (only) shown = only; } much = o.much ?? (only ? 1 : 0); return show(); }, print, sheet, service };
lay(); const turn = (ms) => { const dt = last === null ? 0 : Math.min(0.1, (ms - last) / 1000); last = ms; if (!held) { pass(dt * pace); much += ((only ? 1 : 0) - much) * (1 - Math.exp(-dt / 0.09)); if (Math.abs(much - (only ? 1 : 0)) < 0.002) much = only ? 1 : 0; show(); } requestAnimationFrame(turn); }; requestAnimationFrame(turn); show();
