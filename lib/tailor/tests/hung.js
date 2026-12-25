// What the tests in the round share. Not a test.
import { check } from '/lib/kit/test.js';
import { writePng } from '/lib/tailor/picture.js';

export const SHOTS = 'tests/out/shots';
require('fs').mkdirSync(SHOTS, { recursive: true });

/** Seams closed, nothing lost, out of the dummy, and most of the cloth as long as it was cut. */
export function kept(d, n) {
    check(d.gap < 1.5, `${n}: seams close to ${d.gap}`);
    const x = d.sim.x, o = [0, 0, 0, 0];
    check(x.every(Number.isFinite), `${n}: finite`);
    if (d.figure) { let deep = 0; for (let i = 0; i < d.sim.n; i++) deep = Math.min(deep, d.figure.sample(x[3 * i], x[3 * i + 1], x[3 * i + 2], o)[0]); check(deep > -0.8, `${n}: ${deep} cm within the dummy`); }
    const s = d.strain.flat().map(Math.abs).sort((a, b) => a - b);
    check(s[Math.floor(s.length / 2)] < 0.05, `${n}: half of it is stretched less than ${s[Math.floor(s.length / 2)]}`);
}
/** Hangs a garment, says how long it took and what was seen, and takes its picture. */
export function hung(g, key, { strain = false } = {}) {
    const t = Date.now(), d = g.hang();
    console.log(`    ${g.name}: ${d.sim.n} points, ${d.steps} steps, ${Date.now() - t} ms; ${g.hanging}`);
    console.log(`    ${d.report.levels.map((l) => `${l.name} ${(l.across * 100).toFixed(1)} % across, ${(l.along * 100).toFixed(1)} % along, ${l.off.toFixed(1)} cm off`).join('; ')}`);
    writePng(`${SHOTS}/tailor-${key}.png`, g.picture());
    if (strain) writePng(`${SHOTS}/tailor-${key}-strain.png`, g.picture({ strain: true }));
    kept(d, g.name);
    return d;
}
/** The share of a garment's own picture where the dummy is in front of it. Its outline, mixed with what is behind it, is left out. */
export function covered(g, view) {
    const one = g.picture({ views: [view], figure: false }), two = g.picture({ views: [view] }), W = one.width;
    const off = (p, i, q, j) => Math.abs(p.data[i] - q.data[j]) + Math.abs(p.data[i + 1] - q.data[j + 1]) + Math.abs(p.data[i + 2] - q.data[j + 2]);
    // The first pixel of each row is bare paper.
    const cloth = (x, y) => off(one, 4 * (y * W + x), one, 4 * y * W) >= 12;
    let all = 0, lost = 0;
    for (let y = 2; y < one.height - 2; y++) for (let x = 2; x < W - 2; x++) {
        if (!cloth(x, y) || !cloth(x - 2, y) || !cloth(x + 2, y) || !cloth(x, y - 2) || !cloth(x, y + 2)) continue;
        all++;
        const o = 4 * (y * W + x);
        if (off(one, o, two, o) > 24) lost++;
    }
    return lost / all;
}
