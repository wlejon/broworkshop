// lib/model/fem/heat3.js — heat in solid bodies, at rest and in time.
//
//   const t = heat3({ mesh: bar, k: 45, value: { left: 100 }, convection: { right: { h: 10, T: 20 } } });
//   t.at(1, 0.5, 0.5); t.flux(1, 0.5, 0.5); t.through.left;      // watts into the body by each face
//   const w = heating3({ mesh: bar, k: { body: 45, core: 400 }, capacity: 3.6e6, start: 20, end: 600, value: { left: 100 } });
//   w.states; w.when(60).at(1, 0.5, 0.5);
//
// A constant is a number, a function of x, y and z, or { region: either }. SI units.

import { fail, only, show } from "../errors.js";
import { ode } from "../num/ode.js";
import { Blocks, Field3, INSIDE, body, constant, massMatrix, smooth, spot, unheld } from "./solid.js";
import { System, value } from "./solve.js";

export class Heat3 extends Field3 {
    at(x, y, z) { return this.mix(x, y, z, this.u, 1)[0]; }
    /** -k grad T, smoothed within each region. */
    flux(x, y, z) { return this.mix(x, y, z, this.smoothed.nodal, 3, this.mesh.slots); }
}

/** The equations K u = b of what is given, with what is held. */
function equations(what, { mesh, k = 1, source = 0, value: fixed = {}, flux = {}, convection = {} }) {
    const b = body(mesh, what), E = b.elements, kAt = constant(k, b, `${what}: k`), fAt = constant(source, b, `${what}: the source`), S = new System(b.n), B = new Blocks(b, 1), Ke = new Float64Array(100), g = new Float64Array(30), x = [0, 0, 0], through = {}, cool = {};
    for (const by of [fixed, flux, convection]) b.checkNames(what, by);
    let given = 0;
    for (let t = 0; t < b.count; t++) {
        Ke.fill(0);
        for (const P of INSIDE) {
            b.gradients(t, P.C, g); b.point(t, P.L, x);
            const kk = kAt(t, ...x), w = b.volume[t] / 4, f = w * fAt(t, ...x);
            if (!(kk > 0)) fail('input', `${what}: k is ${kk} at ${x.map(show).join(', ')}; it must be above 0`);
            given += f;
            for (let a = 0; a < 10; a++) {
                S.b[E[10 * t + a]] += f * P.N[a];
                for (let c = 0; c < 10; c++) Ke[10 * a + c] += w * kk * (g[3 * a] * g[3 * c] + g[3 * a + 1] * g[3 * c + 1] + g[3 * a + 2] * g[3 * c + 2]);
            }
        }
        B.add(t, Ke);
    }
    for (const name in convection) { only(`${what}: convection of ${name}`, convection[name], ['h', 'T']); cool[name] = []; }
    for (const name of [...Object.keys(fixed), ...Object.keys(flux), ...Object.keys(convection)]) through[name] = 0;
    b.over(flux, (f, name, px, py, pz, w, N) => { const v = w * value(flux[name], px, py, pz); given += v; through[name] += v; for (let a = 0; a < 6; a++) S.b[b.triangles[6 * f + a]] += v * N[a]; });
    b.over(convection, (f, name, px, py, pz, w, N) => {
        const c = convection[name], h = w * value(c.h, px, py, pz), T = value(c.T, px, py, pz);
        for (let a = 0; a < 6; a++) {
            const i = b.triangles[6 * f + a];
            S.b[i] += h * T * N[a];
            cool[name].push([i, h * N[a], h * N[a] * T]);
            for (let q = 0; q < 6; q++) B.put(i, b.triangles[6 * f + q], h * N[a] * N[q]);
        }
    });
    const owner = new Map();
    for (const name in fixed) for (const i of b.nodes(name)) { S.held.set(i, value(fixed[name], ...b.positions.subarray(3 * i, 3 * i + 3))); if (!owner.has(i)) owner.set(i, name); }
    return { b, S, K: B.matrix(), kAt, given, through, cool, owner };
}
function field(b, u, kAt) {
    const F = new Heat3(b, u, 1), E = b.elements;
    F.smoothed = smooth(b, 3, (t, s, p) => { const q = -kAt(t, ...p), out = [0, 0, 0]; for (let a = 0; a < 10; a++) for (let d = 0; d < 3; d++) out[d] += q * s[3 * a + d] * u[E[10 * t + a]]; return out; }, (t, x, y, z, v) => (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) / kAt(t, x, y, z));
    return F;
}
const GIVEN = ['mesh', 'k', 'source', 'value', 'flux', 'convection'];

/**
 * Steady heat: k in W/mK, source in W/m3, and by face: value in degrees, flux in
 * W/m2 into the body, convection { h, T } in W/m2K. `through` is what goes in by
 * each face, in watts. It is as well any -div(k grad u) = source.
 */
export function heat3(o) {
    only('heat3', o, GIVEN);
    const { b, S, K, kAt, given, through, cool, owner } = equations('heat3', o);
    S.ready((i) => fail('singular', S.held.size || Object.keys(cool).length ? `heat3: nothing fixes the value near ${spot(b, i)}` : `heat3: the field is fixed nowhere, so any constant could be added: give a value or convection on some face (${b.names.join(', ')})`), K);
    const { u, reaction, residual } = S.solve(), F = field(b, u, kAt);
    let sum = given, size = Math.abs(given);
    for (const [i, name] of owner) { through[name] += reaction[i]; sum += reaction[i]; size += Math.abs(reaction[i]); }
    for (const name in cool) { let s = 0; for (const [i, h, T] of cool[name]) s += T - h * u[i]; through[name] += s; sum += s; size += Math.abs(s); }
    F.through = through;
    F.trust = { balance: size > 0 ? Math.abs(sum) / size : 0, residual, error: F.smoothed.error, condition: S.condition, digits: S.digits(residual) };
    return F;
}

/**
 * Heat in time from `start` (degrees, a number or a function of place) until `end`,
 * with what heat3 takes, none of it changing: capacity is density times specific
 * heat, in J/m3K. The steps are chosen to keep `rtol` (1e-5) of the spread of
 * temperatures. `save` is the times to keep, or how many (20). The result is the
 * field at the end, with `states` [{ t, u }] and `when(t)`, the field at a time
 * that was kept. `check: true` runs it again, finer, and `trust.time` is what
 * that changed, beside the largest value. A sudden change at a face is followed only once it has
 * gone an element deep; until then values near it may overshoot.
 */
export function heating3({ start = 0, end, capacity, save = 20, rtol = 1e-5, check = false, ...o }) {
    only('heating3', o, GIVEN);
    if (!(end > 0) || capacity === undefined) fail('input', 'heating3: an end above 0 and a capacity are wanted');
    const { b, S, K, kAt } = equations('heating3', o), held = S.held, M = unheld(massMatrix(b, constant(capacity, b, 'heating3: the capacity'), 1), held).A, { A, free } = unheld(K, held);
    if (!free.length) fail('input', 'heating3: every node is held');
    const u = new Float64Array(b.n), r = new Float64Array(b.n), times = typeof save === 'number' ? Array.from({ length: save }, (_, k) => (end * (k + 1)) / save) : save;
    for (let i = 0; i < b.n; i++) u[i] = held.has(i) ? held.get(i) : value(start, ...b.positions.subarray(3 * i, 3 * i + 3));
    const known = [...u, ...Object.values(o.convection || {}).map((c) => c.T).filter((T) => typeof T === 'number')], spread = known.reduce((a, v) => Math.max(a, v), -Infinity) - known.reduce((a, v) => Math.min(a, v), Infinity);
    const run = ode((t, y, d) => { free.forEach((i, k) => { u[i] = y[k]; }); K.mul(u, r); free.forEach((i, k) => { d[k] = S.b[i] - r[i]; }); }, [0, end], Float64Array.from(free, (i) => u[i]), { mass: M, jacobian: new A.constructor(A.m, A.n, A.p, A.i, A.x.map((v) => -v)), rtol, atol: rtol * (spread || 1), save: times, check });
    const whole = (y) => { const v = u.slice(); free.forEach((i, k) => { v[i] = y[k]; }); return v; };
    const states = run.t.map((t, k) => ({ t, u: whole(run.y[k]) })), F = field(b, states[states.length - 1].u, kAt);
    F.states = states;
    F.when = (t) => { const s = states.find((q) => Math.abs(q.t - t) <= 1e-9 * end); return s ? field(b, s.u, kAt) : fail('input', `heating3: t = ${show(t)} was not kept; there are ${states.map((q) => show(q.t)).join(', ')}`); };
    const largest = states.reduce((a, s) => s.u.reduce((q, v) => Math.max(q, Math.abs(v)), a), 0);
    F.trust = { time: check ? run.trust.checked.absolute.reduce((a, v) => Math.max(a, v), 0) / (largest || 1) : null,steps: run.trust.steps, error: F.smoothed.error };
    return F;
}
