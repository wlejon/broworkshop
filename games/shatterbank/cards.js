// cards.js — the small pictures on the pages between and after: what a gift is, and
// how the gold went up and down through the night.
import { TAU, GUARD_COLOURS, guard, stack } from "./shapes.js";
import { GUARDS, near, WIDE } from "./floor.js";
import { FLOORS, line as signs } from "./signs.js";

const sheet = (canvas, w, h) => {
    const k = globalThis.devicePixelRatio || 1;
    canvas.width = w * k; canvas.height = h * k; canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
    const g = canvas.getContext('2d'); g.scale(k, k); return g;
};

/** The guard that joins, a pile of coins, or the whetstone all guards grow by. */
export function portrait(canvas, gift) {
    const w = 130, h = 104, g = sheet(canvas, w, h), y = h - 12;
    if (gift.kind !== undefined) { guard(g, w / 2, y, 120, { kind: gift.kind, grown: 2 }); return; }
    if (gift.id === 'gold') { stack(g, w / 2, y - 6, 130, 15); return; }
    // A whetstone on its trestle, and sparks from it.
    g.strokeStyle = '#7a5a3a'; g.lineWidth = 7; g.lineCap = 'round';
    for (const d of [-1, 1]) { g.beginPath(); g.moveTo(w / 2, y - 42); g.lineTo(w / 2 + d * 32, y); g.stroke(); }
    const s = g.createRadialGradient(w / 2 - 10, y - 54, 4, w / 2, y - 44, 34); s.addColorStop(0, '#d3d6df'); s.addColorStop(1, '#7f8391');
    g.fillStyle = s; g.beginPath(); g.arc(w / 2, y - 44, 32, 0, TAU); g.fill();
    g.fillStyle = '#4b4650'; g.beginPath(); g.arc(w / 2, y - 44, 6, 0, TAU); g.fill();
    g.strokeStyle = '#ffd166'; g.lineWidth = 3;
    for (const [a, from, to] of [[-0.95, 38, 50], [-0.7, 38, 56], [-0.45, 38, 48]]) { g.beginPath(); g.moveTo(w / 2 + Math.cos(a) * from, y - 44 + Math.sin(a) * from); g.lineTo(w / 2 + Math.cos(a) * to, y - 44 + Math.sin(a) * to); g.stroke(); }
}

/** Which tiles about it a guard reaches: it stands in the middle. */
export function reachOf(canvas, kind) {
    const a = 17, g = sheet(canvas, a * 5, a * 5), at = 3 * WIDE + 4;
    for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) { const d = near((y + 1) * WIDE + x + 2, at); g.fillStyle = !d ? '#fff' : d <= GUARDS[kind].reach ? GUARD_COLOURS[kind] : '#ffffff14'; g.beginPath(); g.roundRect(x * a + 1, y * a + 1, a - 2, a - 2, 3); g.fill(); }
}

/**
 * The gold after each bell. `marks`: the sums a night is measured by; `they`: the
 * other house's, if there is one, and `names` who lives there. What was lost at a bell is red.
 */
export function course(canvas, sums, { marks = [], they = null, names = '', bells = 12, floor = 4, wide: w = 700 } = {}) {
    const h = 190, left = 14, right = 64, top = 24, low = h - 26, g = sheet(canvas, w, h);
    const most = Math.max(10, ...sums, ...(they || [])), high = Math.max(most, marks.find((n) => n > most && n < most * 1.5) || 0) * 1.05;
    const x = (bell) => left + (w - left - right) * (bell - 1) / (bells - 1), y = (n) => low - (low - top) * n / high;
    g.font = '14px sans-serif'; g.textBaseline = 'middle'; g.lineCap = g.lineJoin = 'round';
    // The floors, one beside the other, and the marks that are near.
    for (let k = 0; k * floor < bells; k++) {
        const a = k ? x(k * floor + 0.5) : x(1) - 14, b = (k + 1) * floor < bells ? x((k + 1) * floor + 0.5) : x(bells) + 14;
        g.fillStyle = k % 2 ? '#ffffff08' : '#ffffff12'; g.fillRect(a, top - 12, b - a, low - top + 20);
        signs(g, `{${FLOORS[k]}}`, (a + b) / 2, h - 9, 13, { align: 'center' });
    }
    g.textAlign = 'left';
    for (const n of marks) if (n <= high) {
        g.strokeStyle = '#8f8797'; g.lineWidth = 1; g.setLineDash([4, 5]); g.beginPath(); g.moveTo(x(1) - 14, y(n)); g.lineTo(x(bells) + 14, y(n)); g.stroke(); g.setLineDash([]);
        signs(g, `${(sums.at(-1) ?? 0) >= n ? '{marked}' : '{mark}'}${n}`, x(bells) + 17, y(n), 14, { colour: '#a79fae' });
    }
    const line = (all, colour, fall, wide) => {
        g.lineWidth = wide;
        for (let i = 1; i < all.length; i++) { g.strokeStyle = all[i] < all[i - 1] ? fall : colour; g.beginPath(); g.moveTo(x(i), y(all[i - 1])); g.lineTo(x(i + 1), y(all[i])); g.stroke(); }
        all.forEach((n, i) => { g.fillStyle = i && n < all[i - 1] ? fall : colour; g.beginPath(); g.arc(x(i + 1), y(n), wide, 0, TAU); g.fill(); });
    };
    if (they && they.length) {
        line(they, '#8fc4f2', '#8fc4f2', 2);
        // (Their name stands where the two lines are farthest apart, on the side away from one's own.)
        const own = (i) => sums[Math.min(i, sums.length - 1)] || 0, k = they.reduce((a, n, i) => (i > 1 && i < bells - 1 && Math.abs(n - own(i)) >= Math.abs(they[a] - own(a)) ? i : a), Math.min(2, they.length - 1));
        g.textAlign = 'center'; g.fillStyle = '#8fc4f2'; g.fillText(names, x(k + 1), y(they[k]) + (they[k] >= own(k) || y(they[k]) > low - 26 ? -16 : 18));
    }
    line(sums, '#ffd166', '#ff7a66', 4);
    // The most there was, said at its place.
    const peak = sums.indexOf(Math.max(...sums));
    if (peak >= 0) { g.fillStyle = '#ffe9a6'; g.font = 'bold 16px sans-serif'; g.textAlign = 'center'; g.fillText(String(sums[peak]), x(peak + 1), Math.max(10, y(sums[peak]) - 15)); }
}
