// stairs.js: a stair from the height it has to climb: how many steps, how high and deep, and where each lies.

import { areaOf, clamp, dist, turned } from './plane.js';

export const MOST_RISER = 0.19;
const LEAST_GOING = 0.24, STEP = 0.63;   // 2 risers and a going are a pace

/** The steps for a height: { risers, rise, going, pace }. `riser` is the most one may rise. */
export function stepsFor(height, { riser = MOST_RISER, going } = {}) {
    if (!(height > 0)) throw new RangeError('building: a stair climbs more than nothing');
    const risers = Math.max(2, Math.ceil(height / riser - 1e-9)), rise = height / risers;
    const deep = going || clamp(Math.ceil((STEP - 2 * rise) * 200 - 1e-9) / 200, LEAST_GOING, 0.32);
    return { risers, rise, going: deep, pace: 2 * rise + deep };
}

/** How long and wide a stair of a kind is on the ground: [along its first flight, across]. */
export function sizeOfStair(height, { kind = 'straight', width = 0.95, gap = 0.1, ...rest } = {}) {
    const { risers, going } = stepsFor(height, rest), treads = risers - 1;
    if (kind === 'straight') return [treads * going, width];
    const first = Math.ceil((treads - 1) / 2), second = treads - 1 - first;
    if (kind === 'u') return [first * going + width, width * 2 + gap];
    if (kind === 'l') return [first * going + width, second * going + width];
    throw new RangeError(`building: '${kind}' is not a stair: straight, l, u`);
}

/**
 * A stair laid out: `at` is the corner of its first step, `angle` the way it sets out (0 is east, 90 north),
 * and it lies to the left of that line, or with `turn: 'right'` to its right. Gives its steps from below,
 * each { ring, z } with z over the floor, the ring it stands on, and the line a walker takes.
 */
export function layStair(stair, height) {
    const { at, angle = 0, kind = 'straight', width = 0.95, gap = 0.1, turn = 'left' } = stair, steps = stepsFor(height, stair);
    const { risers, rise, going } = steps, u = turned(angle), side = turn === 'right' ? -1 : 1, v = [-u[1] * side, u[0] * side];
    const place = ([x, y]) => [at[0] + u[0] * x + v[0] * y, at[1] + u[1] * x + v[1] * y];
    const ringOf = (x0, y0, x1, y1) => { const r = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(place); return areaOf(r) < 0 ? r.reverse() : r; };
    const treads = [], line = [], treadsAll = risers - 1;
    const step = (...box) => treads.push({ ring: ringOf(...box), z: (treads.length + 1) * rise });
    const walk = (x, y, z) => line.push([...place([x, y]), z]);
    let ground, head;
    if (kind === 'straight') {
        const l = treadsAll * going;
        for (let i = 0; i < treadsAll; i++) step(i * going, 0, (i + 1) * going, width);
        walk(0, width / 2, 0); walk(l, width / 2, height);
        ground = [ringOf(0, 0, l, width)];
        head = u;
    } else {
        const first = Math.ceil((treadsAll - 1) / 2), second = treadsAll - 1 - first, l = first * going, z = (first + 1) * rise;
        for (let i = 0; i < first; i++) step(i * going, 0, (i + 1) * going, width);
        walk(0, width / 2, 0); walk(l, width / 2, z); walk(l + width / 2, width / 2, z);
        if (kind === 'u') {
            const y0 = width + gap, y1 = y0 + width;
            step(l, 0, l + width, y1);
            for (let i = 0; i < second; i++) step(l - (i + 1) * going, y0, l - i * going, y1);
            walk(l + width / 2, y0 + width / 2, z); walk(l, y0 + width / 2, z); walk(l - second * going, y0 + width / 2, height);
            ground = [ringOf(Math.min(0, l - second * going), 0, l + width, y1)];
            head = [-u[0], -u[1]];
        } else if (kind === 'l') {
            step(l, 0, l + width, width);
            for (let i = 0; i < second; i++) step(l, width + i * going, l + width, width + (i + 1) * going);
            walk(l + width / 2, width, z); walk(l + width / 2, width + second * going, height);
            ground = [ringOf(0, 0, l + width, width), ...(second ? [ringOf(l, width, l + width, width + second * going)] : [])];
            head = v;
        } else throw new RangeError(`building: '${kind}' is not a stair: straight, l, u`);
    }
    const foot = line[0].slice(0, 2), top = line[line.length - 1].slice(0, 2);
    const long = line.reduce((n, p, i) => (i ? n + Math.hypot(dist(p, line[i - 1]), p[2] - line[i - 1][2]) : 0), 0);
    // `rings` is all it takes of the floor above, `stands` what it takes of its own.
    const under = kind === 'straight' ? stair.under || 0 : 0, stands = under ? [ringOf(0, 0, treadsAll * going - under, width)] : ground;
    return { ...steps, kind, width, height, treads, rings: ground, stands, line, foot, top, out: u, head, length: long };
}
