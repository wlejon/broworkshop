// tale.js — what the game is, on its first page: four small scenes that play by
// themselves. Gold bears gold, thieves go for the tallest pile, a floor breaks under
// too much, and a pile smashed into a guard makes it hit harder.
import { slab, hole, stack, guard, thief, coin } from "./shapes.js";
import { line } from "./signs.js";

const WIDE = 190, HIGH = 132, GAP = 14, U = 88, ROUND = 260;
const soft = (f) => { f = Math.max(0, Math.min(1, f)); return f * f * (3 - 2 * f); };
const SAYS = ['Tall piles bear more', 'Thieves want the tallest', 'Too heavy: it breaks', 'Smashed gold makes a guard stronger'];
export function createTale(canvas) {
    const k = globalThis.devicePixelRatio || 1, w = WIDE * 4 + GAP * 3, g = canvas.getContext('2d'); let t = 0;
    canvas.width = w * k; canvas.height = HIGH * k; canvas.style.width = `${w}px`; canvas.style.height = `${HIGH}px`; canvas.setAttribute('aria-label', SAYS.join('. '));
    const floor = (x, y, cracks = 0, seed = 1) => slab(g, x, y, U, { light: seed % 2 === 0, open: true, cracks, seed, ground: 0 });
    const number = (s, x, y, colour) => { g.font = '800 20px system-ui, sans-serif'; line(g, s, x, y, 20, { colour, align: 'center', edge: '#17131dcc' }); };
    const scenes = [
        (x, y, f) => { const n = f < 0.3 ? 12 : f < 0.62 ? 14 : 17; for (const d of [-0.5, 0.5]) floor(x + d * U, y, 0, d + 2.5); stack(g, x, y + 10, U * 1.25, n); if (f > 0.3 && f < 0.52) number('{ring} +2', x + 58, y - 52 - f * 20, '#8fe0a8'); if (f > 0.62 && f < 0.86) number('{ring} +3', x + 58, y - 46 - f * 20, '#8fe0a8'); },
        (x, y, f) => { for (const d of [-0.5, 0.5]) floor(x + d * U, y, 0, d + 3.5); const go = soft((f - 0.1) / 0.35), away = soft((f - 0.55) / 0.35), had = f > 0.5; stack(g, x - 62, y + 12, U, 3); stack(g, x + 30, y + 6, U, had ? 5 : 14); thief(g, x - 100 + 98 * go - 0 * away + 110 * away, y + 18, U * 1.05, 0, { sack: had ? 12 : 0, hop: f * 12 % 1 }); },
        (x, y, f) => { const c = f < 0.25 ? 0 : f < 0.42 ? 1 : f < 0.58 ? 2 : 3; floor(x - U, y, 0, 3); floor(x + U, y, 0, 5); if (c < 3) floor(x, y, c, 4); else hole(g, x, y, U, 4); if (c < 3) stack(g, x, y + 10, U * 1.1, 24); else for (let i = 0; i < 9; i++) { const q = (f - 0.58) * 6 - i * 0.05; if (q < 1 && q > 0) { g.globalAlpha = 1 - q; coin(g, x + ((i * 7) % 5 - 2) * 9, y - 30 + ((i * 3) % 4) * 9 + q * 40, 11, i, true); g.globalAlpha = 1; } } },
        (x, y, f) => { for (const d of [-0.5, 0.5]) floor(x + d * U, y, 0, d + 6.5); const go = (f - 0.2) / 0.22, hit = f > 0.42; guard(g, x + 42, y + 22, U * (hit ? 1.22 : 0.95), { kind: 1, grown: 0 }, f > 0.62 && f < 0.8 ? (f - 0.62) / 0.18 : 0); if (go <= 0) stack(g, x - 46, y + 12, U, 8); else if (go < 1) for (let i = 0; i < 8; i++) coin(g, x - 46 + 88 * go + Math.sin(i * 2.4) * 14 * Math.sin(go * 3.1), y - i * 4 - Math.sin(go * 3.1) * 34, 11, i, true); number(`{hits} ${hit ? 8 : 2}`, x + 42, y + 34, '#fff'); },
    ];
    return function draw() {
        t++; g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, w, HIGH);
        scenes.forEach((scene, i) => { const x = i * (WIDE + GAP); g.save(); g.beginPath(); g.roundRect(x, 0, WIDE, HIGH, 12); g.clip(); g.fillStyle = '#2a2331'; g.fillRect(x, 0, WIDE, HIGH); scene(x + WIDE / 2, 84, ((t + ROUND - i * 25) % ROUND) / ROUND); g.restore(); });
    };
}
export { SAYS };
