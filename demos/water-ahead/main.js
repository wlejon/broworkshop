// main.js — Water Ahead: an instrument for a small boat at night. It shows what will matter before it does, and says one thing to do. A night in three minutes; left and right steer.
import { clink } from '/lib/foley/things.js';
import { steps } from '/lib/kit/steps.js';
import { createHelm } from '/lib/passage/helm.js';
import { createPassage, hour } from '/lib/passage/plan.js';
import { createBox } from './box.js';
import { BOAT, HOME, LAND, LIGHTS, START, bed, stream, tide, wind } from './night.js';
const canvas = document.getElementById('box'), said = document.getElementById('said'), PACE = 1 / 3, RAD = Math.PI / 180, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const run = steps();
let passage, boat, box, helm, glass, k, view, later = 0, wants = 0, lamp = 1, steer = 0, mine = 0, held = null, last = null, line = '';
/** A small brass bell when there is something new to do: once, or twice if at once. (Not before somebody has touched the box: until then a page may make no sound.) */
const CALLS = { turn: 1, wind: 1, wait: 1, home: 1, ground: 2 }; let sound = null, kind = '';
function ring(times) { if (!sound || held === 'film') return; const x = clink({ of: 'brass', size: 2.6, loud: 0.5, seed: 5 }), b = sound.createBuffer(1, x.length, 48000); b.copyToChannel(x, 0); for (let i = 0; i < times; i++) { const n = sound.createBufferSource(); n.buffer = b; n.connect(sound.destination); n.start(sound.currentTime + i * 0.35); } }
for (const what of ['pointerdown', 'keydown']) addEventListener(what, () => { sound ??= new AudioContext(); }, { once: true });
function begin() { passage = createPassage({ bed, tide, stream, wind, home: HOME, land: LAND }, BOAT); boat = { ...START }; }
function lay() {
    const W = innerWidth, H = innerHeight, wide = W / H > 1.05, w = Math.min(W * 0.955, wide ? H * 1.62 : H * 0.62), h = Math.min(H * 0.9, wide ? w / 1.62 : w / 0.6); k = devicePixelRatio || 1; canvas.width = Math.round(w * k); canvas.height = Math.round(h * k); canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    const by = held === 'film' ? null : run; box = createBox({ width: canvas.width, height: canvas.height, run: by }); glass = document.createElement('canvas'); glass.width = Math.round(box.glass.w); glass.height = Math.round(box.glass.h); helm = createHelm(passage, { width: glass.width, height: glass.height, lights: LIGHTS, lamp, run: by });
}
/** The boat as it will be so many minutes from now, if it goes the way. */
function thenOf(v, m) { const t = boat.t + m, i = v.way ? v.way.findIndex((p) => p.t > t) : -1; if (i < 1) { const p = v.track.at(clamp(Math.round(m * 2), 0, v.track.length - 1)); return { x: p.x, y: p.y, heading: boat.heading, t }; } const a = v.way[i - 1], b = v.way[i], u = (t - a.t) / (b.t - a.t || 1), c = v.way[Math.min(v.way.length - 1, i + 3)], d = v.way[Math.max(0, i - 3)]; return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, heading: Math.atan2(c.x - d.x, c.y - d.y) / RAD, t }; }
/** One picture: `at` is where the boat is, `ahead` how many minutes the knob is turned. */
function show(at, seconds, { ahead = 0, roll = 0 } = {}) {
    boat = at; view = passage.look(boat); let v = view, b = boat; if (ahead > 0.3) { b = thenOf(view, ahead); const track = passage.ahead(b); v = { ...view, says: [hour(b.t), `In ${Math.round(ahead)} minutes, on the way.`], track, hit: null, under: passage.clear(b.x, b.y, b.t), wind: wind(b.t, b.x, b.y), turning: 0, turn: 0, weight: 0.8, kind: 'then' }; }
    helm.draw(glass.getContext('2d'), v, b, { seconds, roll, now: ahead > 0.3 ? boat.t : null }); const g = canvas.getContext('2d'); g.clearRect(0, 0, canvas.width, canvas.height); box.draw(g, glass, { turn: ahead / 60, lamp, glow: lamp * (0.2 + 0.4 * v.weight) }); const now = v.says.join('. '); if (now !== line) { line = now; said.textContent = now; } if (v.kind !== kind) { kind = v.kind; if (CALLS[kind]) ring(CALLS[kind]); } return view;
}
function sail(minutes) { const h = minutes, v = view; if (steer) { boat.heading += steer * 14 * h * 3; mine = 6; } else if (mine <= 0 && v?.turning) boat.heading += Math.sign(v.turn) * Math.min(Math.abs(v.turn), 22 * h); const [a, c] = stream(boat.t, boat.x, boat.y), go = v?.kind === 'home' || passage.clear(boat.x, boat.y, boat.t) < 0 ? 0 : 1; return { x: boat.x + go * h * (BOAT.speed * Math.sin(boat.heading * RAD) + a), y: boat.y + go * h * (BOAT.speed * Math.cos(boat.heading * RAD) + c), heading: boat.heading, t: boat.t + h }; }
const done = () => { if (view?.kind === 'wind') passage.reefed(); else if (view?.kind === 'home') begin(); }, near = (e, q) => { const r = canvas.getBoundingClientRect(), x = (e.clientX - r.left) * k - q.x, y = (e.clientY - r.top) * k - q.y; return Math.hypot(x, y) < q.r * 1.35 ? Math.atan2(y, x) : null; };
canvas.addEventListener('pointerdown', (e) => { for (const name of ['big', 'small']) { const a = near(e, box[name]); if (a !== null) { held = { name, a, moved: 0 }; canvas.setPointerCapture?.(e.pointerId); } } });
canvas.addEventListener('pointermove', (e) => { if (!held) return; const q = box[held.name], r = canvas.getBoundingClientRect(), a = Math.atan2((e.clientY - r.top) * k - q.y, (e.clientX - r.left) * k - q.x), d = ((a - held.a + 3 * Math.PI) % (2 * Math.PI)) - Math.PI; held.a = a; held.moved += Math.abs(d); if (held.name === 'big') wants = clamp(wants + d / (1.5 * Math.PI) * 60, 0, 60); else helm.lamp = lamp = clamp(lamp + d / (1.5 * Math.PI), 0.08, 1); });
addEventListener('pointerup', () => { if (held?.name === 'big' && held.moved < 0.08) done(); held = null; wants = 0; });          // let go, and it is now again
addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') steer = -1; else if (e.key === 'ArrowRight') steer = 1; else if (e.key === 'ArrowUp') wants = clamp(wants + 5, 0, 60); else if (e.key === 'ArrowDown') wants = clamp(wants - 5, 0, 60); else if (e.key === 'Enter' || e.key === ' ') done(); else if (e.key === '-' || e.key === '+' || e.key === '=') helm.lamp = lamp = clamp(lamp + (e.key === '-' ? -0.1 : 0.1), 0.08, 1); else return; e.preventDefault(); });
addEventListener('keyup', (e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') steer = 0; });
addEventListener('resize', lay);
/** For a film: somebody else has the helm and the clock. */
globalThis.page = { hold() { held = 'film'; begin(); lay(); return { passage, boat: { ...boat }, canvas, get glass() { return glass; } }; }, show, lamp(v) { helm.lamp = lamp = v; } };
begin(); lay(); const turn = (ms) => { if (held !== 'film') { const s = ms / 1000, dt = last === null ? 0 : Math.min(0.1, s - last); if (last === null || dt > 0.03) { last = s; mine -= dt; later += (wants - later) * (1 - Math.exp(-dt / 0.12)); show(sail(dt * PACE), s, { ahead: later, roll: 0.03 * Math.sin(s * 0.9) + 0.015 * Math.sin(s * 1.7) }); } } requestAnimationFrame(turn); }; requestAnimationFrame(turn);
