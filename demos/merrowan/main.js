// Merrowan: a country that is not anywhere, on one sheet, from the whole of it down to the houses.
import { way } from '/lib/atlas/routes.js';
import { keeper } from './keep.js';
import { raise, settle } from './make.js';
import { steps } from '/lib/kit/steps.js';
import { view, FROM, TO } from './view.js';

const $ = id => document.getElementById(id), ground = $('ground'), ink = $('ink'), frame = () => new Promise(requestAnimationFrame);
const say = what => { $('doing').textContent = what; };
document.fonts.add(await new FontFace('Hearth', 'url(/lib/type/hearth/Hearth-Regular.ttf)').load());

// The land and its roads take a while to make, and come out the same each time: they come with the app. The rest is made
// while the sheet lies open: it can be moved from the first, and what is made comes on it as it is.
const keep = await keeper(), run = steps(() => drag || flight || Math.abs(Math.log(want.per / now.per)) > 1e-3);
const M = await raise({ keep }), V = await view(M, { run, say }), { P } = M, g = ink.getContext('2d');
let wide = 0, high = 0, dirty = true, shown = null, flight = null; const now = { x: 0, y: 0, per: FROM }, want = { ...now }, least = () => Math.min(TO, Math.min((wide - 60) / M.WIDE, (high - 60) / M.HIGH)), held = () => { want.per = Math.max(least(), Math.min(TO, want.per)); want.x = Math.max(0, Math.min(M.WIDE, want.x)); want.y = Math.max(0, Math.min(M.HIGH, want.y)); };
function fit() { const d = devicePixelRatio; wide = innerWidth; high = innerHeight; for (const c of [ground, ink]) { c.width = Math.round(wide * d); c.height = Math.round(high * d); } g.setTransform(d, 0, 0, d, 0, 0); held(); dirty = true; }
addEventListener('resize', fit); fit(); Object.assign(want, { x: M.WIDE / 2, y: M.HIGH / 2, per: least() }); Object.assign(now, want);
const corner = (v = now) => ({ x: v.x - wide / 2 / v.per, y: v.y - high / 2 / v.per, per: v.per }), under = (e, v = now) => { const c = corner(v); return [c.x + e.clientX / v.per, c.y + e.clientY / v.per]; };

/** There as one would fly: up until both ends could be seen, over, and down (van Wijk and Nuij 2003). */
function fly(x, y, per) {
    const a = { ...now }, u = Math.hypot(x - a.x, y - a.y), w0 = wide / a.per, w1 = wide / per, r = 1.35;
    if (u < 1e-3) { const S = Math.abs(Math.log(w1 / w0)) / r; flight = { t: 0, long: Math.max(0.5, S * 0.75), at: s => ({ x, y, per: a.per * (per / a.per) ** s }) }; return; }
    const b = i => { const w = i ? w1 : w0, q = (w1 * w1 - w0 * w0 + (i ? -1 : 1) * r ** 4 * u * u) / (2 * w * r * r * u); return Math.log(Math.sqrt(q * q + 1) - q); }, r0 = b(0), S = (b(1) - r0) / r;
    flight = { t: 0, long: Math.max(0.8, S * 0.75), at: s => { if (s >= 1) return { x, y, per }; const q = s * S, k = w0 / (r * r) * (Math.cosh(r0) * Math.tanh(r * q + r0) - Math.sinh(r0)) / u; return { x: a.x + (x - a.x) * k, y: a.y + (y - a.y) * k, per: wide / (w0 * Math.cosh(r0) / Math.cosh(r * q + r0)) }; } };
}
function step(dt) {
    if (flight) { flight.t += dt / flight.long; const s = Math.min(1, flight.t), e = s * s * (3 - 2 * s); Object.assign(now, flight.at(e)); Object.assign(want, now); if (s >= 1) flight = null; return true; }
    const k = 1 - Math.exp(-dt * 14), z = Math.log(want.per / now.per), far = Math.hypot(want.x - now.x, want.y - now.y) * now.per; if (Math.abs(z) < 1e-4 && far < 0.05) { if (far || z) { Object.assign(now, want); return true; } return false; }
    // About the pointer: what is under it stays there while the scale changes.
    if (hold && Math.abs(z) > 1e-4) { now.per *= Math.exp(z * k); now.x = hold.at[0] + (wide / 2 - hold.x) / now.per; now.y = hold.at[1] + (high / 2 - hold.y) / now.per; want.x = hold.at[0] + (wide / 2 - hold.x) / want.per; want.y = hold.at[1] + (high / 2 - hold.y) / want.per; return true; }
    now.per *= Math.exp(z * k); now.x += (want.x - now.x) * k; now.y += (want.y - now.y) * k; return true;
}
let hold = null, drag = null, last = 0;
ink.addEventListener('wheel', e => { e.preventDefault(); flight = null; const at = under(e); hold = { x: e.clientX, y: e.clientY, at }; want.per = Math.max(least(), Math.min(TO, want.per * Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.002)))); }, { passive: false });
ink.addEventListener('pointerdown', e => { flight = hold = null; ink.setPointerCapture(e.pointerId); ink.classList.add('held'); drag = under(e); document.activeElement?.blur(); });
ink.addEventListener('pointermove', e => { const [x, y] = under(e); if (drag) { want.x = now.x += drag[0] - x; want.y = now.y += drag[1] - y; held(); dirty = true; } tell(x, y); });
ink.addEventListener('pointerup', () => { drag = null; ink.classList.remove('held'); });
ink.addEventListener('dblclick', e => { const [x, y] = under(e); fly(x, y, Math.min(TO, now.per * 3)); });
addEventListener('keydown', e => { if (e.target.matches?.('input')) return; const k = 120 / now.per, d = { ArrowLeft: [-k, 0], ArrowRight: [k, 0], ArrowUp: [0, -k], ArrowDown: [0, k] }[e.key]; if (d) { hold = null; want.x += d[0]; want.y += d[1]; } else if (e.key === '+' || e.key === '=') { hold = null; want.per *= 1.6; } else if (e.key === '-') { hold = null; want.per /= 1.6; } else if (e.key === '0' || e.key === 'Home') fly(M.WIDE / 2, M.HIGH / 2, least()); else return; held(); e.preventDefault(); });

/** What is under the pointer: the place nearest, and how high it is. */
function tell(x, y) {
    if (x < 0 || y < 0 || x > M.WIDE || y > M.HIGH) { $('here').textContent = ''; return; }
    const h = M.L.height(x, y); let best = 14 / now.per + 0.2, at = null; for (const p of P) { const d = Math.hypot(p.x - x, p.y - y) - (now.per > 40 ? p.radius : 0); if (d < best) { best = d; at = p; } }
    $('here').textContent = (at ? `${at.name}, ${at.people.toLocaleString()} people · ` : '') + (h > 0 ? `${Math.round(h)} m` : `sea, ${Math.round(-h)} m deep`);
}
const offer = () => $('names').append(...P.slice().sort((a, b) => a.name.localeCompare(b.name)).map(p => Object.assign(document.createElement('option'), { value: p.name })));
const placed = t => { t = t.trim().toLowerCase(); return t ? P.findIndex(p => p.name.toLowerCase() === t) >= 0 ? P.findIndex(p => p.name.toLowerCase() === t) : t.length > 2 ? P.findIndex(p => p.name.toLowerCase().startsWith(t)) : -1 : -1; };
function find(from, to) {
    const a = placed(from), b = placed(to), said = $('answer'); shown = null; said.textContent = '';
    if (from.trim() && a < 0) said.textContent = `There is no ${from.trim()} on this map.`; else if (to.trim() && b < 0) said.textContent = `There is no ${to.trim()} on this map.`;
    else if (a >= 0 && b >= 0 && a !== b) {
        const w = way(M.L, M.roads, P, a, b); if (!w) said.textContent = `No road goes from ${P[a].name} to ${P[b].name}: there is water between.`;
        else { const by = w.through.map(i => P[i]).filter(p => p.rank < 3).slice(0, 5).map(p => p.name), h = Math.floor(w.hours), m = Math.round((w.hours - h) * 60); said.textContent = `${Math.round(w.km)} km, ${h ? h + ' h ' : ''}${m} min${by.length ? ', by ' + by.join(', ') : ''}`; shown = w.line; const X = w.line.map(q => q[0]), Y = w.line.map(q => q[1]), x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y), y1 = Math.max(...Y); fly((x0 + x1) / 2, (y0 + y1) / 2, Math.min(200, 0.78 * Math.min(wide / (x1 - x0 + 1), high / (y1 - y0 + 1)))); }
    } else if (a >= 0 || b >= 0) { const p = P[a >= 0 ? a : b]; fly(p.x, p.y, [150, 170, 220, 300, 420][p.rank]); }
    dirty = true;
}
for (const id of ['from', 'to']) $(id).addEventListener('change', () => find($('from').value, $('to').value));
$('ask').addEventListener('submit', e => { e.preventDefault(); find($('from').value, $('to').value); });

function rule() { let km = 100; for (const k of [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50]) if (k * now.per > 90) { km = k; break; } $('scale').querySelector('i').style.width = km * now.per + 'px'; $('scale').querySelector('b').textContent = km < 1 ? `${km * 1000} m` : `${km} km`; }
function draw() { V.draw(ground, g, corner(), wide, high, shown); rule(); dirty = false; }
function tick(t) { const dt = Math.min(0.05, (t - last) / 1000); last = t; if (step(dt) || dirty || V.changing()) draw(); requestAnimationFrame(tick); }
draw(); await frame(); $('cover').classList.add('gone'); $('foot').hidden = false; requestAnimationFrame(t => { last = t; tick(t); });
const open = globalThis.merrowan = { M, V, now, want, fly, find, busy: () => !!flight, whole: false };
(async () => {
    await frame(); await settle(M, { keep, run, say, add: (kind, things) => { const added = V.add(kind, things); if (kind === 'ferries') { offer(); $('ask').hidden = false; } return added; } });
    await V.write(); open.whole = true; $('doing').classList.add('gone');
})();
