// flock.js — some hundreds of birds that do as the story says, and one of them that does otherwise.
//
//   import { createFlock, cloth } from '/lib/draw/flock.js';
//   const way = cloth({ path: glide([[0, [-3000, -700, -900]], [6, [0, -900, -300]]]), size: keys([[0, [900, 160, 200]], [6, [300, 260, 200]]]) });
//   const flock = createFlock({ count: 460, until: 30, perches: tree, way, acts: [
//       { at: 6, over: 3, does: 'settle' },                       // they come down, each to its own place
//       { at: 18, does: 'rise', from: [120, -300, 0] },           // one is startled there, and it goes through them all
//   ], solos: [{ who: 0, legs: [{ at: 0, from: [-2000, -500, 0] }, { at: 9, perch: 31 }, { at: 12, go: [200, -900, 0] }] }], seed: 3 });
//   for (const b of flock.at(7.5)) drawFlying(ctx, b, { x, y, scale });      // lib/draw/bird.js; a sitting one: drawSmall()
//   flock.heard;                                                  // [{ at, who, does: 'lands' | 'leaves', x, y, z }]
//
// A crowd left to steer by its neighbours makes no shape anybody chose, so here the crowd has one: `way([a, b, c], t)` is
// where the bird goes whose place in it is a, b, c (each -1 to 1, thicker in the middle). It is a wish: a bird has a
// top speed, turns only so hard, must go on to stay up, keeps off its neighbours and has a mind of its own, and so
// the shape is late, frays and closes again. A way slower than about half of `fast` cannot be kept: they fly past it. cloth() makes such a way: a body of a size, carried along a path without turning
// with it (a flock turns each bird for itself), with waves going through it, whose folds are the dark bands one sees.
//
// `perches` is a tree (tree.js) or anything with perches, perch(k), step(dt, loads, t), keep(). `acts` are the crowd's, in order: 'settle'
// from `at` on, all within `over` s; 'rise', by a fright that goes out `from` a place at `fast` a second. A solo's legs, in order: `from`
// a place it is at, `go` a place it is to be at then (`stops`: and hang there, beating its wings), `perch` the one it lands on then. Between them it flies as a bird does, and
// sits until it must leave. `keeps`: true, and it does not rise with the others.
//
// All is stepped once, from the seed, and written down `rate` times a second: at(t) is what was written.
import { chance, waver } from '/lib/draw/line.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), len = (v) => Math.hypot(v[0], v[1], v[2]);
/** Where a bird is u (0 to 1) of the way from a to b, leaving as fast as `va` and arriving as `vb` over `long` s; its speed; what turns it. */
function hop(a, va, b, vb, long, u) {
    const p = [0, 0, 0], v = [0, 0, 0], c = [0, 0, 0]; for (let k = 0; k < 3; k++) { const m = va[k] * long, n = vb[k] * long, A = 2 * a[k] - 2 * b[k] + m + n, B = -3 * a[k] + 3 * b[k] - 2 * m - n; p[k] = ((A * u + B) * u + m) * u + a[k]; v[k] = ((3 * A * u + 2 * B) * u + m) / long; c[k] = (6 * A * u + 2 * B) / long / long; }
    return [p, v, c];
}

/** A way for a crowd: `path(t)` its middle, `size(t)` its half lengths, `turn(t)` how it is turned [about the upright, in the page], `fold(t)` how deep its waves are, `waves` how many, going through it `quick`. */
export function cloth({ path, size, turn = () => [0, 0], fold = () => 60, waves = 1.3, quick = 1.6 }) {
    return ([a, b, c], t) => {
        const [x, y, z] = path(t), [l, h, d] = size(t), [yaw, roll] = turn(t), f = fold(t), w = waves * Math.PI * a - quick * t;
        const p = l * a, q = h * b * (1 + 0.25 * Math.sin(w * 0.7 + 1)) + f * Math.sin(w), r = d * c + 0.9 * f * Math.cos(w * 0.83 + b), cy = Math.cos(yaw), sy = Math.sin(yaw), cr = Math.cos(roll), sr = Math.sin(roll), u = p * cr - q * sr, v = p * sr + q * cr;
        return [x + u * cy + r * sy, y + v, z - u * sy + r * cy];
    };
}

export function createFlock({ count, until, way, perches, acts = [], solos = [], size = 18, fast = 760, hard = 2600, apart = 30, down = 1400, weight = 1, rate = 24, steps = 2, seed = 1 }) {
    const n = count, frames = Math.ceil(until * rate) + 1, K = 12, book = new Float32Array(frames * n * K), heard = [], dt = 1 / rate / steps, own = new Map(solos.map((s) => [s.who, s]));
    const birds = Array.from({ length: n }, (_, i) => {
        const r = (k) => chance(seed, i, k), a = r(1) * 6.283, h = r(2) * 2 - 1, d = r(3) ** 0.45, g = Math.sqrt(1 - h * h), place = [d * g * Math.cos(a), d * h, d * g * Math.sin(a)], p = own.has(i) ? [...own.get(i).legs[0].from] : way(place, 0), q = way(place, 0.05), o = way(place, 0);
        return { i, place, p, v: own.has(i) ? [1, 0, 0] : q.map((c, k) => (c - o[k]) / 0.05), up: [0, -1, 0], to: [1, 0, 0], beat: r(4), rate: 5.4 + 1.5 * r(5), work: 0.5, bout: r(6), fold: 0, does: 'fly', perch: -1, face: r(7) < 0.5 ? -1 : 1, brake: 0, leg: 0 };
    });
    const taken = new Map(), loads = new Float64Array(perches ? perches.perches.length : 0), many = loads.length;
    const lands = (b, k, t) => { b.does = 'sit'; b.perch = k; b.landed = t; b.v = [0, 0, 0]; loads[k] += weight; heard.push({ at: t, who: b.i, does: 'lands', x: b.p[0], y: b.p[1], z: b.p[2] }); };
    const leaves = (b, t) => { if (b.does !== 'sit') return; loads[b.perch] -= weight; if (taken.get(b.perch) === b.i) taken.delete(b.perch); heard.push({ at: t, who: b.i, does: 'leaves', x: b.p[0], y: b.p[1], z: b.p[2] }); b.left = t; b.perch = -1; b.does = 'fly'; };
    const aim = (b, k, t, T, more = {}) => { b.does = 'come'; b.hop = { a: [...b.p], va: [...b.v], k, t, T, ...more }; };
    // Who lands where: places kept for the solos first.
    const kept = new Set(solos.flatMap((s) => s.legs.map((l) => l.perch).filter((p) => p >= 0)));
    function assign(act, t) {
        const free = [...Array(many).keys()].filter((k) => !taken.has(k) && !kept.has(k) && !(perches.perches[k].gone <= t)), come = birds.filter((b) => !own.has(b.i) && b.does === 'fly'), order = come.map((b) => [b, chance(seed, b.i, 11)]).sort((a, b) => a[1] - b[1]);
        // The first take the top and the outside, from where one sees.
        const best = free.map((k) => [k, perches.perches[k].y + 160 * chance(seed, k, 12)]).sort((a, b) => a[1] - b[1]).map((q) => q[0]);
        if (best.length < come.length) throw new Error(`${come.length} birds are to settle and there are ${best.length} places`);
        order.forEach(([b, u], i) => { const from = Math.floor(i / Math.max(1, order.length) * best.length * 0.999), k = best[order.length === best.length ? i : from]; b.next = { k, at: t + act.over * (0.03 + 0.97 * ((i + 0.5 * u) / order.length) ** 0.8) * 0.72 }; taken.set(k, b.i); });
    }

    function solo(b, s, t) {
        const l = s.legs[b.leg + 1]; if (!l) return; const T = l.at - t;
        if (b.does === 'sit') { if (T > (l.takes ?? 0.9)) return; leaves(b, t); b.v = [0, -220, 0]; }
        if (b.does !== 'come') { const after = s.legs[b.leg + 2], to = l.go ?? perches.perch(l.perch); let vb = [0, 0, 0]; if (l.stops) vb = [0, 0, 0]; else if (l.go && after) { const q = after.go ?? perches.perch(after.perch); vb = q.map((c, k) => (c - b.p[k]) / (after.at - t) * 0.9); } else if (l.go) vb = to.map((c, k) => (c - b.p[k]) / T); aim(b, l.perch ?? -1, t, T, { to: l.go, vb, stops: l.stops }); if (len(b.v) < 2) b.v = b.hop.va = to.map((c, k) => (c - b.p[k]) / T); }
    }

    const cell = new Map(), key = (x, y, z) => (x * 73856093 ^ y * 19349663 ^ z * 83492791) | 0;
    function step(t) {
        for (const a of acts) {
            if (!a.done && t >= a.at) { a.done = true; if (a.does === 'settle') assign(a, t); else if (a.does === 'rise') { const go = a.fast ?? 1500; for (const b of birds) { if (own.get(b.i)?.keeps) continue; const d = len(b.p.map((c, k) => (c - a.from[k]) * (k === 2 ? 0.5 : 1))); b.up_at = a.at + d / go + 0.05 + 0.13 * chance(seed, b.i, 21); b.away = b.p.map((c, k) => (c - a.from[k]) / (d + 60)); b.next = null; } } else throw new Error(`no act '${a.does}': settle, rise`); }
        }
        cell.clear(); for (const b of birds) if (b.does === 'fly') { const k = key(Math.floor(b.p[0] / apart), Math.floor(b.p[1] / apart), Math.floor(b.p[2] / apart)), l = cell.get(k); if (l) l.push(b); else cell.set(k, [b]); }
        for (const b of birds) {
            const s = own.get(b.i); if (s) solo(b, s, t);
            if (b.up_at && t >= b.up_at) { b.up_at = 0; if (b.does === 'come') { b.does = 'fly'; b.left = t; if (b.hop.k >= 0 && taken.get(b.hop.k) === b.i) taken.delete(b.hop.k); } leaves(b, t); b.v = [420 * b.away[0] + 90 * (chance(seed, b.i, 22) - 0.5), -330 - 190 * chance(seed, b.i, 23) + 160 * Math.min(0, b.away[1]), 300 * (chance(seed, b.i, 24) - 0.5)]; }
            if (b.next && t >= b.next.at && b.does === 'fly') { const to = perches.perch(b.next.k), d = len(to.map((c, k) => c - b.p[k])); if (d < 620 || t > b.next.at + 0.9) { aim(b, b.next.k, t, Math.max(0.75, 2.05 * d / (len(b.v) + fast * 0.55))); b.next = null; } }
            let pull = [0, 0, 0]; b.brake += (0 - b.brake) * 0.12;
            if (b.does === 'sit') { const p = perches.perch(b.perch); b.p = p; const since = t - b.landed; b.fold = Math.min(1, since / 0.22); b.work = Math.max(0, 1 - since / 0.2); b.beat += b.rate * 1.3 * dt * (b.work > 0 ? 1 : 0); b.brake = 0.75 * Math.max(0, 1 - since / 0.25); b.up = [0, -1, 0]; b.to = [b.face, 0, 0]; continue; }
            if (b.does === 'come') {
                const h = b.hop, u = Math.min(1, (t - h.t) / h.T), end = h.to ?? perches.perch(h.k), vb = h.to ? h.vb : [0, 26, 0], [p, v, c] = hop(h.a, h.va, end, vb, h.T, u); b.p = p; b.v = v; pull = c;
                if (!h.to || h.stops) b.brake = Math.max(b.brake, clamp((u - 0.62) / 0.3, 0, 1)); if (u >= 1) { b.leg++; if (h.to) b.does = 'fly'; else { b.face = Math.abs(h.va[0]) > 30 ? Math.sign(h.va[0]) : b.face; lands(b, h.k, t); } }
            } else {
                // Where its place in the crowd is, and goes.
                const now = way(b.place, t), then = way(b.place, t + 0.08), late = b.left === undefined ? 1 : clamp((t - b.left) / 1.5, 0, 1);
                for (let k = 0; k < 3; k++) { const v = (then[k] - now[k]) / 0.08, mind = 170 * waver(t * 0.8 + 9 * k, seed + b.i * 3 + k); pull[k] = late * (3.4 * (now[k] + 0.35 * mind - b.p[k]) + 2.9 * (v - b.v[k])) + mind; }
                const X = Math.floor(b.p[0] / apart), Y = Math.floor(b.p[1] / apart), Z = Math.floor(b.p[2] / apart);
                for (let x = X - 1; x <= X + 1; x++) for (let y = Y - 1; y <= Y + 1; y++) for (let z = Z - 1; z <= Z + 1; z++) for (const o of cell.get(key(x, y, z)) ?? []) { if (o === b) continue; const dx = b.p[0] - o.p[0], dy = b.p[1] - o.p[1], dz = b.p[2] - o.p[2], e = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1; if (e < apart) { const f = 1900 * (1 - e / apart) / e; pull[0] += f * dx; pull[1] += f * dy; pull[2] += f * dz; } }
                const m = len(pull); if (m > hard) pull = pull.map((c) => c * hard / m);
                for (let k = 0; k < 3; k++) b.v[k] += pull[k] * dt; const v = len(b.v) || 1, most = fast * 1.7, least = late * fast * 0.42; if (v > most || v < least) { const f = (v > most ? most : least) / v; b.v = b.v.map((c) => c * f); }
                for (let k = 0; k < 3; k++) b.p[k] += b.v[k] * dt;
            }
            // It is held up, and turned, by its wings: they lean the way it is pulled.
            const v = len(b.v) || 1; let up = [pull[0], pull[1] - down, pull[2]]; const g = len(up) || 1; b.up = b.up.map((c, k) => c + (up[k] / g - c) * Math.min(1, dt * 9)); const f = b.v.map((c) => c / v); b.to = b.to.map((c, k) => c + (f[k] - c) * Math.min(1, dt * 14 * Math.min(1, v / 120)));
            // It works to climb, to turn and to stop, and between bouts it glides.
            const need = clamp(0.35 + 0.00052 * (-b.v[1]) + 0.00026 * (g - down) + b.brake + (b.left !== undefined && t - b.left < 0.8 ? 0.8 : 0), 0, 1); b.bout = (b.bout + dt * (0.55 + 0.4 * need)) % 1; const at = b.bout < 0.45 + 0.75 * need ? 0.45 + 0.55 * need : 0.06; b.work += (at - b.work) * Math.min(1, dt * 14); b.fold += ((at < 0.1 ? 0.22 : 0) - b.fold) * Math.min(1, dt * 9); b.beat += dt * b.rate * (0.8 + 0.5 * need);
        }
        if (perches) perches.step(dt, loads, t);
    }
    for (let i = 0; i < frames; i++) {
        for (const b of birds) { const o = (i * n + b.i) * K; book.set(b.p, o); book.set(b.to, o + 3); book.set(b.up, o + 6); book[o + 9] = b.work * Math.sin(6.2832 * b.beat); book[o + 10] = b.fold; book[o + 11] = b.does === 'sit' ? 2 : b.brake; }
        perches?.keep?.(); if (i < frames - 1) for (let k = 0; k < steps; k++) step(i / rate + k * dt);
    }
    return {
        count: n, heard, size,
        /** All of them at `t`: { i, p, to (the way it faces), up, wing (-1 down to 1 up), fold (0 open to 1 shut), brake, sits }. */
        at(t) { const f = clamp(Math.round(t * rate), 0, frames - 1) * n; return birds.map(({ i }) => { const o = (f + i) * K, s = book[o + 11]; return { i, p: [book[o], book[o + 1], book[o + 2]], to: [book[o + 3], book[o + 4], book[o + 5]], up: [book[o + 6], book[o + 7], book[o + 8]], wing: book[o + 9], fold: book[o + 10], brake: s >= 2 ? 0 : s, sits: s >= 2 }; }); },
    };
}
