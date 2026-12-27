// main.js — Coat or No Coat: a weather page that is one picture. The road is the day from now on; whoever stands on it wears what you should.
import { clear, h } from '/lib/kit/dom.js';
import { readForecast } from '/lib/forecast/day.js';
import { drawPeg } from '/lib/forecast/dressed.js';
import { createRoad } from '/lib/forecast/road.js';
import { week, WEEKS } from './weeks.js';

document.fonts.add(await new FontFace('Hearth', 'url(/lib/type/hearth/Hearth-Regular.ttf)').load());
const NAMES = Object.keys(WEEKS), DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], stage = document.getElementById('road'), words = document.getElementById('words'), marks = document.getElementById('marks'), pegs = document.getElementById('pegs');
let name = 'tuesday', data, f, now, road, frozen = null;
const deg = (v) => `${Math.round(v) || 0}°`.replace('-', '−'), clock = (x) => { const q = Math.round((((x % 24) + 24) % 24) * 2) / 2 % 24; return `${Math.floor(q)}:${q % 1 ? '30' : '00'}`; };

function lay() {
    const W = innerWidth, H = innerHeight, u = Math.min(H / 100, W / 62), wide = W / H > 1.15, hall = Math.round(H * (wide ? 0.2 : 0.185)), P = H - hall, foot = Math.round(H * (wide ? 0.095 : 0.09)), top = Math.round(P * (wide ? 0.35 : 0.3)); document.documentElement.style.setProperty('--u', u + 'px');
    road = createRoad(f, { now, width: W, height: P, top, foot }); const dpr = devicePixelRatio || 1; stage.width = Math.round(W * dpr); stage.height = Math.round(P * dpr); stage.style.width = W + 'px'; stage.style.height = P + 'px';
    const plan = road.plan, here = f.at(now), day = DAYS[new Date(f.moment(now) + f.zone * 3600e3).getUTCDay()], hot = Math.floor(now / 24);
    words.className = wide ? 'wide' : ''; words.style.color = road.ink(W * 0.35, top * 0.45); clear(words); words.append(h('p.where', null, h('span', null, `${f.place.name}, ${day} ${clock(now)}`)), h('h1', null, h('span', null, plan.says[0])), h('p.then', null, plan.says[1].split(/(?<=\.) /).flatMap((q) => [h('span', null, q), ' '])));
    // The numbers stand on the ground under their hours.
    clear(marks); const fig = road.figure, y0 = Math.min(P - foot * 0.93, 1e9), lay1 = (x, big, small, cls = '') => { const m = h('div.mark' + cls, null, h('b', null, big), h('span', null, small)); m.style.left = x + 'px'; m.style.top = y0 + 'px'; m.style.color = road.ink(x, P - foot * 0.5, u * (cls ? 11 : 6)); marks.append(m); };
    const felt = Math.round(here.felt) < Math.round(here.temp) - 1 ? `feels ${deg(here.felt)}` : 'now'; lay1(fig.x, deg(here.temp), felt, '.now'); const every = 3; for (let q = Math.ceil(now / every) * every; q < now + road.hours; q += every) { const x = road.x(q); if (x < fig.x + u * 11 || x > W - u * 3.2) continue; lay1(x, deg(f.at(q).temp), clock(q)); }
    // The picture makes room for its words.
    const box = (e, ink) => { const { x, y, width, height } = e.getBoundingClientRect(); return { x, y, width, height, ink }; }; road.keep([...[...words.querySelectorAll('span')].map((e) => box(e)), ...[...marks.children].map((e) => box(e, e.style.color.startsWith('rgb(23') || e.style.color === '#17202b' ? '#17202b' : '#fff8ea'))]);
    // The days to come, each on its peg.
    clear(pegs); pegs.style.height = hall + 'px'; const late = here.sun < -4; document.body.className = late ? 'late' : ''; for (let n = Math.floor(plan.from / 24) + (plan.asleep ? 0 : 1), k = 0; k < 6 && n < f.days; n++, k++) {
        const what = f.peg(n); if (!what) break; const w = W / 6, ph = hall, c = h('canvas', { width: Math.round(w * dpr), height: Math.round(ph * dpr) }), g = c.getContext('2d'); g.scale(dpr, dpr); const tall = wide ? ph * 0.76 : Math.min(ph * 0.56, w * 1.3), px = w * (wide ? 0.24 : 0.44); g.fillStyle = late ? '#6b5341' : '#a87a4e'; g.beginPath(); g.arc(px, ph * 0.105, ph * 0.026, 0, 7); g.fill(); drawPeg(g, what, { x: px, y: ph * 0.12, tall, night: late ? 0.25 : 0 });
        const date = DAYS[what.day.getUTCDay()], said = `${date}: ${what.body}${what.umbrella ? ' and umbrella' : ''}${what.hat ? ' and hat' : ''}, ${what.low} to ${what.high} degrees`; const b = h('button.peg', { 'aria-label': said, onclick: () => { now = n * 24 + 7.5; lay(); } }, c, h('span.day', null, (plan.asleep && k === 0 && wide ? 'Tomorrow' : date.slice(0, 3))), h('span.temp', null, h('b', null, deg(what.high)), ` ${deg(what.low)}`)); pegs.append(b);
    }
    paint(frozen ?? performance.now() / 1000);
}
function paint(s) { const g = stage.getContext('2d'), k = stage.width / innerWidth; g.setTransform(k, 0, 0, k, 0, 0); road.draw(g, s); }
export function show(which, at) { name = which; data = week(name); f = readForecast(data); now = at ?? data.now; lay(); return road; }
/** For a film: the picture at a second, and nothing moves by itself any more. */
export function hold(s) { frozen = s; paint(s); }
globalThis.page = { show, hold, names: NAMES, get road() { return road; }, get now() { return now; } };
addEventListener('resize', lay); addEventListener('keydown', (e) => { const i = NAMES.indexOf(name); if (e.key === 'ArrowRight') show(NAMES[(i + 1) % NAMES.length]); else if (e.key === 'ArrowLeft') show(NAMES[(i + NAMES.length - 1) % NAMES.length]); else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { now = Math.max(0, now + (e.key === 'ArrowUp' ? 0.5 : -0.5)); lay(); } else if (e.key === 'Escape') show(name); });
show(name); let before = 0; const turn = (t) => { if (frozen === null && t - before > 30) { before = t; paint(t / 1000); } requestAnimationFrame(turn); }; requestAnimationFrame(turn);
