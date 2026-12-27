// tale.js — what the game is, on its first page: four small scenes that play by
// themselves. A mask turned away from a lantern strikes another mask; one pushed
// against a wall loses a heart; several at one bell bring far more; the lanterns.
import { line, mark } from "./marks.js";

const WIDE = 214, HIGH = 146, GAP = 14, U = 42, ROUND = 280, RED = '#d8432e';
const soft = (f) => { f = Math.max(0, Math.min(1, f)); return f * f * (3 - 2 * f); };
export const SAYS = ['Turn a mask, and it strikes another', 'Push it against something: a heart less', 'More at one bell bring far more', 'The last lantern out ends the run'];
export function createTale(canvas) {
    const k = globalThis.devicePixelRatio || 1, w = WIDE * 4 + GAP * 3, g = canvas.getContext('2d'); let t = 0;
    canvas.width = w * k; canvas.height = HIGH * k; canvas.style.width = `${w}px`; canvas.style.height = `${HIGH}px`; canvas.setAttribute('aria-label', SAYS.join('. '));
    const stone = (x, y, colour = '#877d8b') => { g.fillStyle = '#4b4450'; g.beginPath(); g.roundRect(x - U / 2 + 1, y - U / 2 + 2, U - 2, U - 1, 6); g.fill(); g.fillStyle = colour; g.beginPath(); g.roundRect(x - U / 2 + 1, y - U / 2 + 1, U - 2, U - 4, 6); g.fill(); };
    const number = (s, x, y, colour = '#fff', px = 20) => { g.font = `800 ${px}px system-ui, sans-serif`; line(g, s, x, y, px, { colour, align: 'center', edge: '#17131dcc' }); };
    /** A mask from above; its nose or its fan says where it looks: -1 left, 1 right. */
    const looks = (id, x, y, way, r = 19) => { g.save(); g.translate(x, y); g.scale(way < 0 ? -1 : 1, 1); mark(g, id, 0, 0, r); g.restore(); };
    const press = (id, x, y, f) => { const r = 15 * (1 + 0.12 * Math.sin(f * 30)); g.fillStyle = '#ecdca9'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); mark(g, id, x, y, r * 0.72, '#2a2110'); };
    const pops = (f, from, s, x, y, colour) => { const q = (f - from) / 0.16; if (q > 0 && q < 1) { g.globalAlpha = 1 - q ** 3; number(s, x, y - q * 16, colour); g.globalAlpha = 1; } };
    const scenes = [
        // Turned round: what was meant for the lantern takes the other mask.
        (x, y, f) => {
            const away = f > 0.34, struck = f > 0.58, red = (n) => !struck && (away ? n > 0 : n < 0);
            for (const n of [-2, -1, 0, 1, 2]) stone(x + n * U, y, red(n) ? RED : undefined);
            mark(g, 'lantern', x - 2 * U, y - 6, 19); looks('pike', x, y - 4, away ? 1 : -1, 21);
            if (!struck) looks('fan', x + 2 * U, y - 4, -1); else if (f < 0.86) { g.globalAlpha = 1 - soft((f - 0.72) / 0.14); mark(g, 'broken', x + 2 * U, y - 4, 20); g.globalAlpha = 1; }
            if (f > 0.14 && f < 0.36) press('round', x, y - 46, f); if (f > 0.46 && f < 0.64) mark(g, 'bell', x, y - 46 + Math.sin(f * 90) * 2, 18); pops(f, 0.6, '+10', x + 2 * U, y - 34, '#ffe08a');
        },
        // Against the wall.
        (x, y, f) => {
            const go = soft((f - 0.34) / 0.12), back = f > 0.46 && f < 0.56 ? Math.sin((f - 0.46) * 31) * 5 : 0;
            for (const n of [-2, -1, 0, 1]) stone(x + n * U, y); g.fillStyle = '#a79dae'; g.beginPath(); g.roundRect(x + 1.55 * U, y - U * 0.85, U * 0.75, U * 1.5, 7); g.fill(); g.fillStyle = '#7d7480'; g.fillRect(x + 1.55 * U + 5, y - U * 0.1, U * 0.75 - 10, 3);
            mark(g, 'p0', x - U, y - 6, 20); mark(g, 'fan', x + go * U - back, y - 4, 20); if (f > 0.14 && f < 0.36) press('e', x, y - 46, f);
            for (let i = 0; i < 3; i++) { g.globalAlpha = i === 2 && f > 0.47 ? 0.18 : 1; mark(g, 'heart', x + go * U + (i - 1) * 15, y + 27, 7.5); } g.globalAlpha = 1; pops(f, 0.47, '\u22121{heart}', x + U, y - 34, '#ffd0c4');
        },
        // One, two, three at a bell.
        (x, y, f) => {
            const n = f < 0.34 ? 1 : f < 0.67 ? 2 : 3, q = (f * 3) % 1; for (const d of [-2, -1, 0, 1, 2]) stone(x + d * U, y);
            for (let i = 0; i < n; i++) { const X = x + (i - (n - 1) / 2) * U * 1.25; if (q < 0.4) mark(g, ['fan', 'pike', 'sling'][i], X, y - 4, 20); else { g.globalAlpha = 1 - soft((q - 0.8) / 0.2); mark(g, 'broken', X, y - 4, 20); } }
            g.globalAlpha = 1; if (q > 0.26 && q < 0.46) mark(g, 'bell', x, y - 46, 17); else if (q >= 0.46) number(`+${n * n * 10}`, x, y - 46, '#ffe08a', 18 + n * 6);
        },
        // The lanterns, one after another.
        (x, y, f) => { const lit = 4 - Math.min(4, Math.floor(f / 0.19)); for (const d of [-1.5, -0.5, 0.5, 1.5]) stone(x + d * U, y); for (let i = 0; i < 4; i++) { const on = i < lit; mark(g, on ? 'lantern' : 'dark', x + (i - 1.5) * U, y - 7, 20); } if (f > 0.8) { g.fillStyle = `rgba(12, 9, 15, ${0.62 * soft((f - 0.8) / 0.1)})`; g.fillRect(x - WIDE / 2, 0, WIDE, HIGH); } },
    ];
    return function draw() {
        t++; g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, w, HIGH);
        scenes.forEach((scene, i) => { const x = i * (WIDE + GAP); g.save(); g.beginPath(); g.roundRect(x, 0, WIDE, HIGH, 12); g.clip(); g.fillStyle = '#342c3b'; g.fillRect(x, 0, WIDE, HIGH); scene(x + WIDE / 2, 88, ((t + ROUND - i * 25) % ROUND) / ROUND); g.restore(); });
    };
}
