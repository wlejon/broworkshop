// meter.js — what a fire's gas (gas.js meter()) did over a run, set beside
// what fires are measured to do. Q is in kW and heights in m throughout.
//   Heskestad:  mean flame height L = 0.235 Q^0.4 - 1.02 D
//   Cetegen and Ahmed:  it puffs at f = 1.5 / sqrt(D) Hz
//   McCaffrey:  on its centre line, at z* = z / Q^0.4, its heat over the air's
//     and its speed up: in the flame (z* < 0.08) 853 K and 6.8 z*^0.5 Q^0.2;
//     where it comes and goes (to 0.2) 66.6 / z* K and 1.9 Q^0.2; in the
//     plume above, 22.3 z*^(-5/3) K and 1.1 z*^(-1/3) Q^0.2.
//   Wood and its like radiate 20 to 35 % of their heat.

export const heskestad = (kW, D) => 0.235 * kW ** 0.4 - 1.02 * D;
export const puffing = (D) => 1.5 / Math.sqrt(D);
export function mcCaffrey(z, kW) {
    const s = z / kW ** 0.4, q = kW ** 0.2;
    if (s < 0.08) return { dT: 853, up: 6.8 * Math.sqrt(s) * q, zone: 'flame' };
    if (s < 0.2) return { dT: 66.6 / s, up: 1.9 * q, zone: 'intermittent' };
    return { dT: 22.3 * s ** (-5 / 3), up: 1.1 * s ** (-1 / 3) * q, zone: 'plume' };
}

const mean = (xs) => xs.reduce((a, b) => a + b, 0) / Math.max(xs.length, 1);
const sum = (xs) => xs.reduce((a, b) => a + b, 0);

/** The strongest frequency (Hz) in a series sampled every dt s, between lo and hi Hz, and how far it stands out. */
export function peakFrequency(series, dt, lo = 0.4, hi = 12) {
    const m = mean(series), n = series.length, T = n * dt;
    let best = 0, bestP = 0, total = 0, bins = 0;
    for (let f = lo; f <= hi; f += 1 / T / 2) {
        let re = 0, im = 0;
        for (let i = 0; i < n; i++) {
            const a = 2 * Math.PI * f * i * dt, v = series[i] - m;
            re += v * Math.cos(a); im += v * Math.sin(a);
        }
        const p = re * re + im * im;
        total += p; bins++;
        if (p > bestP) { bestP = p; best = f; }
    }
    return { f: best, standsOut: bestP / (total / bins) };
}

/** The measures of a run, as numbers: samples are meter()s taken every dt s. */
export function measure(samples, { kW, D, cell, dt }) {
    const ny = samples[0].heat.length, at = (y) => (y + 0.5) * cell;
    const row = (key) => Float64Array.from({ length: ny }, (_, y) => mean(samples.map((s) => s[key][y])));
    const heat = row('heat'), light = row('light'), centre = row('centre'), up = row('up'), seen = row('seen');
    const Q = sum(heat) / 1000, radiated = sum(light) / 1000;
    // Flame height: where 99 % of the heat has been given (as fire models are checked), and where
    // the glow is there half the time.
    let cum = 0, L99 = 0;
    for (let y = 0; y < ny; y++) { cum += heat[y]; if (cum >= 0.99 * sum(heat)) { L99 = at(y); break; } }
    // (A moment's flame reaches as high as its burning is a tenth of the
    // most it burns at in the mean at any height: the rest is what burns out
    // in the plume.)
    const heatPeak = Math.max(...heat);
    const tips = samples.map((s) => { let top = 0; for (let y = 0; y < ny; y++) if (s.heat[y] > 0.1 * heatPeak) top = at(y); return top; });
    const sorted = [...tips].sort((a, b) => a - b), L50 = sorted[Math.floor(sorted.length / 2)];
    // Puffing: how the glow above the flame's mid height comes and goes.
    const from = Math.floor(0.5 * L50 / cell);
    const upper = samples.map((s) => sum(Array.from(s.seen).slice(from)));
    const puff = peakFrequency(upper, dt);
    const tipPuff = peakFrequency(tips, dt);
    const line = [];
    for (const frac of [0.1, 0.25, 0.5, 0.75, 1, 1.5, 2, 3]) {
        const z = frac * Math.max(L50, 0.1), y = Math.min(ny - 1, Math.round(z / cell - 0.5));
        line.push({ z: at(y), dT: centre[y], up: up[y], want: mcCaffrey(at(y), Q > 0 ? Q : kW) });
    }
    return {
        Q, given: kW, efficiency: Q / kW, radiantShare: radiated / Math.max(Q, 1e-9),
        L99, L50, Lwant: heskestad(Q > 0 ? Q : kW, D), puff: puff.f, puffStandsOut: puff.standsOut, tipPuff: tipPuff.f,
        puffWant: puffing(D), tipSpread: sorted[Math.floor(0.9 * sorted.length)] - sorted[Math.floor(0.1 * sorted.length)],
        line, soot: mean(samples.map((s) => sum(s.soot))) * 1000, sootLeaving: mean(samples.map((s) => sum(Array.from(s.soot).slice(ny - 8)))) * 1000,
    };
}

/** The measures of a run, as a table to read. */
export function meterReport(samples, opts) {
    const m = measure(samples, opts), p = (x, d = 2) => x.toFixed(d).padStart(7);
    const lines = [
        `burner ${opts.D} m across, ${opts.kW} kW given, cells ${opts.cell} m, ${samples.length} samples`,
        `heat given by burning   ${p(m.Q, 1)} kW  (${(100 * m.efficiency).toFixed(0)} % of the fuel's)`,
        `radiated                ${p(100 * m.radiantShare, 1)} %   (wood-like flames: 20-35 %)`,
        `flame height, 99% heat  ${p(m.L99)} m   Heskestad ${m.Lwant.toFixed(2)} m`,
        `flame height, tip 50%   ${p(m.L50)} m   (tip wanders ${m.tipSpread.toFixed(2)} m, 10-90 %)`,
        `puffing, upper glow     ${p(m.puff)} Hz  (stands out ${m.puffStandsOut.toFixed(1)}x)   Cetegen-Ahmed ${m.puffWant.toFixed(2)} Hz`,
        `puffing, flame tip      ${p(m.tipPuff)} Hz`,
        `soot in the grid ${m.soot.toFixed(3)} g, near its top ${m.sootLeaving.toFixed(4)} g`,
        `centre line:      z      dT K   McCaffrey    up m/s  McCaffrey`,
        ...m.line.map((l) => `   ${l.want.zone.padEnd(13)}${p(l.z)} ${p(l.dT, 0)}  ${p(l.want.dT, 0)}   ${p(l.up)}  ${p(l.want.up)}`),
    ];
    return lines.join('\n');
}
