// main.js — Nothing Till: a recipe that says one thing at a time. Two knocks on the table (or anywhere on the page, or Space) say it is done; three, or Backspace, that it was not.
import { listen } from '/lib/knock.js';
import { call } from '/lib/supper/call.js';
import { createCounter } from '/lib/supper/counter.js';
import { clock, createSupper } from '/lib/supper/plan.js';
import { SUPPER } from './supper.js';

document.fonts.add(await new FontFace('Hearth', 'url(/lib/type/hearth/Hearth-Regular.ttf)').load());
const stage = document.getElementById('table'), [big, small] = document.querySelector('#words').children, eat = document.getElementById('eat'), ear = document.getElementById('ear');
const wall = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60; };
// Opened at any other hour it shows an evening of its own, that begins at half past six.
const asked = wall(), offset = asked > 17 * 60 && asked < 20 * 60 ? 0 : 18 * 60 + 30 - asked, time = () => wall() + offset;
let supper = createSupper(SUPPER, { eat: Math.max(20 * 60, Math.ceil((time() + 90) / 5) * 5), now: time() }), table, held = null, said = '', calls = 0, stop = null, sound = null;

/** (A spoon tapped twice is two knocks too: while it calls, the page does not listen.) */
let deaf = 0;
function ring(thing) { if (!sound || held !== null) return; deaf = performance.now() + 2200; const x = call(thing), b = sound.createBuffer(1, x.length, 48000); b.copyToChannel(x, 0); const n = sound.createBufferSource(); n.buffer = b; n.connect(sound.destination); n.start(); }

function lay() {
    const W = innerWidth, H = innerHeight, k = devicePixelRatio || 1; table = createCounter({ width: W, height: H }); stage.width = Math.round(W * k); stage.height = Math.round(H * k); stage.style.width = W + 'px'; stage.style.height = H + 'px';
    document.documentElement.style.setProperty('--u', Math.min(H / 100, W / (table.wide ? 125 : 66)) + 'px'); document.body.className = table.wide ? '' : 'tall'; const w = table.window; eat.style.left = w.x + w.w / 2 + 'px'; eat.style.top = w.y + w.h * 0.09 + 'px'; said = '';
}
export function show(t, seconds) {
    const v = supper.at(t), key = [...v.says, v.eat, table.ink('window')].join('|'), g = stage.getContext('2d'), k = stage.width / innerWidth; g.setTransform(k, 0, 0, k, 0, 0); table.draw(g, v, { now: t, seconds });
    if (key !== said) { said = key; big.textContent = v.says[0]; small.textContent = v.moved && v.step ? `${v.says[1]} Supper is at ${clock(v.eat)} now.` : v.says[1]; eat.children[1].textContent = clock(v.eat); eat.children[0].textContent = v.moved ? 'supper now' : 'supper'; eat.style.color = table.ink('window'); }
    if (v.step && v.step.id !== calls) { calls = v.step.id; ring(v.step.thing); } if (!v.step) calls = 0; return v;
}
export function knocked(n, t = time(), seconds = performance.now() / 1000) { table.knocked(seconds, n); if (n === 2) supper.done(t); else supper.back(); }

ear.onclick = async (e) => { e.stopPropagation(); sound ??= new AudioContext(); if (stop) { stop(); stop = null; } else try { stop = await listen((n) => { if (performance.now() > deaf) knocked(n); }); } catch { ear.textContent = 'No microphone. Tap anywhere.'; return; } hears(!!stop); };
function hears(on) { ear.setAttribute('aria-pressed', on); ear.textContent = on ? 'Knock twice when it is done' : 'Listen for two knocks'; }
stage.parentElement.addEventListener('click', () => { sound ??= new AudioContext(); if (held === null) knocked(2); });
addEventListener('keydown', (e) => { if (e.target === ear) return; if (e.key === ' ' || e.key === 'Enter') knocked(2); else if (e.key === 'Backspace') knocked(3); else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') supper.wish(time(), supper.eat + (e.key === 'ArrowUp' ? 5 : -5)); else return; e.preventDefault(); });
addEventListener('resize', lay);
/** For a film: an evening of its own, that goes only when it is told to. */
globalThis.page = { show, knocked, call, hold(from, till) { held = from; supper = createSupper(SUPPER, { eat: till, now: from }); said = ''; hears(true); lay(); return supper; } };
lay(); let before = 0; const turn = (ms) => { if (held === null && ms - before > 30) { before = ms; show(time(), ms / 1000); } requestAnimationFrame(turn); }; requestAnimationFrame(turn);
