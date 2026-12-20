// spells.js — what is cast in a place, as it is seen and heard: the world's
// casts (world/spells.js), each gone through once by the time here, out of
// pools of what they are drawn with, so that none makes anything anew. What a
// spell does to a thing is only in how the thing is drawn.
import { hook } from "/lib/nature/build.js";
import { FALLS, SPELLS, arcOf, flightOf, movedBy } from "/app/world/spells.js";
import { turnOf } from "/app/world/turns.js";

/** Balls (shaders/spell.bk) and lights there are for all at once. */
const BALLS = 10, LIGHTS = 4;
/** How bright a ball and a spark are by the sun and by the moon, as the scene's lights go; and a bolt of lightning. */
const BALL = [30000, 520], SPARK = [52000, 190], FLASH = [90000, 1800];
/** How bright white smoke is, lit by them. */
const FUME = [24000, 12];
/** A light's intensity close to a bolt of power 1. */
const CANDELA = 5200;
/** s in which a cast that was not seen to begin is still shown from its beginning. */
const FRESH = 3;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), WHITE = [1, 1, 1];
const anyWay = () => { const u = 2 * Math.random() - 1, a = 2 * Math.PI * Math.random(), s = Math.sqrt(1 - u * u); return [s * Math.cos(a), u, s * Math.sin(a)]; };

/** A spear along z, its head's point a little past 0 and its shaft behind that. */
function spearMesh() {
    const line = [[0, -1.5], [0.03, -1.5], [0.022, -1.44], [0.022, -0.22], [0.07, -0.2], [0.045, -0.06], [0, 0.12]], N = 8, positions = [], normals = [], indices = [];
    for (let j = 0; j + 1 < line.length; j++) {
        const [[r0, z0], [r1, z1]] = [line[j], line[j + 1]], l = Math.hypot(z1 - z0, r1 - r0), out = (z1 - z0) / l, along = (r0 - r1) / l, base = positions.length / 3;
        for (let i = 0; i <= N; i++) { const a = 2 * Math.PI * i / N, c = Math.cos(a), s = Math.sin(a); positions.push(r0 * c, r0 * s, z0, r1 * c, r1 * s, z1); normals.push(out * c, out * s, along, out * c, out * s, along); }
        for (let i = 0; i < N; i++) { const b = base + 2 * i; indices.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
    }
    return new Mesh({ positions: new Float32Array(positions), normals: new Float32Array(normals), indices: new Uint32Array(indices) });
}

/** The spells of the world of `host` in `scene`, among `things` (things.js), on `land`; `field` is the noise its balls are torn by. */
export async function createSpells(scene, { host, things, field, land = null }) {
    const going = new Map(), seen = new Set(), sounds = [], shake = [0, 0, 0];
    let bright = BALL[0], spark = SPARK[0], flash = FLASH[0], grey = FUME[0], shaken = 0, clock = 0, told = null, since = 0, eye = [0, 0, 0];

    const balls = await Promise.all(Array.from({ length: BALLS }, async () => {
        const node = scene.createMesh({ name: 'spell', mesh: 'box', color: [0, 0, 0, 0.5], unlit: true, castsShadow: false });
        node.probed = false;
        node.visible = false;
        await hook(node, 'spell', { mid: [0, 0, 0], t: 0, r: 1, hollow: 0, torn: 0.5, thick: 4, hot: [1, 1, 1], bright: 0, cool: [1, 1, 1], streams: 1, hit: [0, 1, 0], rings: -1 }, { field });
        return { node, by: null, within: false };
    }));
    const lights = Array.from({ length: LIGHTS }, () => ({ node: scene.createLight({ type: 'point', color: [1, 1, 1], intensity: 0, range: 20, radius: 0.1, castsShadow: false }), by: null }));
    const system = (name, o) => scene.createParticles3D({ name, rate: 0, softness: 0.05, shape: { type: 'point' }, ...o });
    const glows = { blend: 'additive', color: { start: [1, 1, 1, 1], end: [1, 1, 1, 0] } };
    const sparks = system('sparks', { ...glows, maxParticles: 1600, lifetime: { min: 0.35, max: 1 }, size: { start: 0.05, end: 0.012 }, gravity: [0, -7, 0], drag: 0.35 });
    const motes = system('charms', { ...glows, maxParticles: 1400, lifetime: { min: 0.7, max: 1.9 }, size: { start: 0.06, end: 0.01 }, gravity: [0, 0.25, 0], drag: 0.5 });
    const stars = system('stars', { ...glows, maxParticles: 1200, lifetime: { min: 1.3, max: 2.4 }, size: { start: 0.42, end: 0.08 }, gravity: [0, -2.1, 0], drag: 0.28 });
    const smoke = system('spell smoke', { maxParticles: 260, lifetime: { min: 1.1, max: 2.6 }, size: { start: 0.35, end: 1.7 }, color: { start: [0.32, 0.31, 0.3, 0.42], end: [0.4, 0.39, 0.38, 0] }, gravity: [0, 0.7, 0], drag: 0.35, softness: 0.4 });

    const spray = system('spray', { maxParticles: 1800, lifetime: { min: 0.7, max: 1.5 }, size: { start: 0.03, end: 0.022 }, color: { start: [1, 1, 1, 0.7], end: [1, 1, 1, 0.1] }, gravity: [0, -FALLS, 0], drag: 0.12 });
    const foam = system('foam', { maxParticles: 240, lifetime: { min: 0.6, max: 1.3 }, size: { start: 0.16, end: 0.6 }, color: { start: [1, 1, 1, 0.5], end: [1, 1, 1, 0] }, gravity: [0, -0.85 * FALLS, 0], drag: 0.3, softness: 0.2 });

    /** `count` of `pool` from `at`, in `color` so many times as bright. */
    const throwOut = (pool, count, at, { way = [0, 1, 0], spread = 360, speed = 3, color = WHITE, gain = 1, size = 1, life = 1 } = {}) => { if (count > 0) pool.emit({ count: Math.floor(count + Math.random()), position: at, direction: way, spread, speed, speedSpread: 0.6 * speed, sizeScale: size, lifeScale: life, tint: [...color.map((c) => c * spark * gain), 1] }); };
    const fume = (count, at, size = 1, speed = 0.8) => smoke.emit({ count, position: at, direction: [0, 1, 0], spread: 300, speed, speedSpread: 0.5 * speed, sizeScale: size, lifeScale: 1, tint: [grey, grey, grey, 1] });
    const taken = (pool, r) => { const free = pool.find((p) => p.by === r) ?? pool.find((p) => !p.by); if (free) free.by = r; return free; };
    /** r's `n`th ball, at `at` and `size` m to its edge: `gain` times as bright as is usual. */
    const ball = (r, n, at, size, { gain = 1, hot = mix(r.c.color, WHITE, 0.65), cool = r.c.color, torn = 0.5, thick = 4, hollow = 0, streams = 1, hit = null, rings = -1 } = {}) => {
        const key = r.keys[n] ??= { r, n }, b = taken(balls, key);
        if (!b) return;
        // (What flies is small as it leaves the hand.)
        if (r.landed === null) size *= 0.12 + 0.88 * smooth(0, 0.22, r.t);
        const { node } = b, up = gain > 0.002 && size > 0.01;
        node.visible = up;
        if (!up) return;
        node.setPosition(...at);
        node.setScale(2.02 * size, 2.02 * size, 2.02 * size);
        // (Its near faces are drawn, or from within it its far ones.)
        const within = at.every((v, i) => Math.abs(v - eye[i]) < 1.01 * size + 0.08);
        if (within !== b.within) node.setCullMode((b.within = within) ? 'front' : 'back');
        for (const [k, v] of Object.entries({ mid: at, t: r.own + clock, r: size, hollow, torn, thick, hot, bright: bright * gain, cool, streams, hit: hit ?? [0, 1, 0], rings })) node.setShaderUniform(k, v);
    };
    const shine = (r, at, power, color = r.c.color) => {
        const l = taken(lights, r);
        if (!l) return;
        l.node.color = color;
        l.node.range = Math.min(40, 10 + 8 * Math.sqrt(power));
        l.node.intensity = CANDELA * power;
        l.node.setPosition(...at);
    };
    const hear = (voice, at, gain, near = 4, rate = 1) => sounds.push({ voice, at, gain, near, rate });
    const jolt = (at, hard) => { shaken = Math.min(0.12, Math.max(shaken, 0.11 * hard / (1 + (Math.hypot(...at.map((v, i) => v - eye[i])) / 7) ** 2))); };
    const free = (r) => {
        for (const b of balls) if (b.by === r || b.by?.r === r) { b.by = null; b.node.visible = false; }
        for (const l of lights) if (l.by === r) { l.by = null; l.node.intensity = 0; }
        for (const n of r.nodes) n.destroy();
        r.nodes = [];
    };
    const sizeOf = (id) => { const b = things.shown.get(id)?.body?.box; return b && Number.isFinite(b[0]) ? [b[3] - b[0], b[4] - b[1], b[5] - b[2]] : [1, 1, 1]; };
    const bodyOf = (id) => things.shown.get(id)?.body ?? null;
    /** Where `c` comes to now: the middle of what it is on; a light hangs over it. */
    const aimOf = (c) => { const b = c.on && bodyOf(c.on), hangs = c.spell === 'light'; return b ? [b.at[0], b.at[1] + (hangs ? sizeOf(c.on)[1] + 0.45 : 0.5 * sizeOf(c.on)[1]), b.at[2]] : hangs ? [c.at[0], c.at[1] + 1.3, c.at[2]] : c.at; };

    /** The way of a bolt of lightning from `a` to `b`, as thin tubes of three sides: the mesh of it. */
    const jagged = (a, b, wide) => {
        const positions = [], normals = [], indices = [];
        const limb = (from, to, w, rough, n) => {
            // (Each half is bent about its own middle, and each half of that.)
            let line = [from, to];
            for (let d = rough * Math.hypot(...to.map((v, k) => v - from[k])); line.length <= n; d *= 0.55) line = line.flatMap((p, i) => (i ? [line[i - 1].map((v, k) => (v + p[k]) / 2 + (Math.random() - 0.5) * 2 * d), p] : [p]));
            n = line.length - 1;
            for (let i = 0; i < n; i++) {
                const base = positions.length / 3, thin = w * (1 - 0.5 * i / n) * clamp(Math.hypot(...line[i + 1].map((v, k) => v - eye[k])) / 6, 0.1, 1.5), [x, y, z] = line[i + 1].map((v, k) => v - line[i][k]), l = Math.hypot(x, y, z) || 1, flat = Math.hypot(x, z) || 1e-6;
                // (Two ways square to it: one level, and one square to both.)
                const s = [z / flat, 0, -x / flat], u = [-y * x / (flat * l), flat / l, -y * z / (flat * l)];
                for (const p of [line[i], line[i + 1]]) for (let k = 0; k < 3; k++) { const q = 2 * Math.PI * k / 3, o = s.map((v, j) => v * Math.cos(q) + u[j] * Math.sin(q)); positions.push(p[0] + thin * o[0], p[1] + thin * o[1], p[2] + thin * o[2]); normals.push(...o); }
                for (let k = 0; k < 3; k++) { const l = (k + 1) % 3; indices.push(base + k, base + 3 + k, base + l, base + l, base + 3 + k, base + 3 + l); }
            }
            return line;
        };
        const main = limb(a, b, wide, 0.07, 32);
        for (let k = 0; k < 5; k++) { const p = main[4 + Math.floor(Math.random() * 0.6 * main.length)], h = Math.hypot(...p.map((v, j) => v - b[j])), o = anyWay(); limb(p, p.map((v, j) => v + 0.5 * (b[j] - v) + 0.32 * h * o[j]), 0.4 * wide, 0.11, 8); }
        return new Mesh({ positions: new Float32Array(positions), normals: new Float32Array(normals), indices: new Uint32Array(indices) });
    };
    const strike = (r, a, b, wide) => { for (const n of r.nodes) n.destroy(); r.nodes = [scene.createMesh({ name: 'lightning', data: jagged(a, b, wide), color: r.c.color, emissive: flash, emissiveColor: mix(r.c.color, WHITE, 0.5), castsShadow: false, doubleSided: true })]; };

    /** What a spell that flies looks like on its way: r, where it is, and which way it goes; dt. */
    const FLIES = {
        shot(r, at, way, dt) {
            if (!r.nodes.length) {
                r.nodes = [scene.createMesh({ name: 'shot', mesh: 'sphere', color: [0.03, 0.03, 0.035, 1], roughness: 0.5, metallic: 0.8 })];
                r.nodes[0].setScale(0.2, 0.2, 0.2);
                // (Out of the muzzle: flame, and smoke that goes a little way with it.)
                const a = r.c.from, up = 0.5 * FALLS * r.c.lands, out = r.c.at.map((v, i) => (v - a[i]) / r.c.lands + (i === 1 ? up : 0)), l = Math.hypot(...out) || 1, along = out.map((v) => v / l), p = r.c.power;
                r.muzzle = { at: a.map((v, i) => v + 0.35 * along[i]), along };
                throwOut(sparks, 60 * p, a, { way: along, spread: 26, speed: 13, color: r.c.color, gain: 1.2, life: 0.5 });
                for (let k = 0; k < 9; k++) smoke.emit({ count: 2, position: a.map((v, i) => v + 0.22 * k * along[i]), direction: along, spread: 40, speed: 3.5 - 0.25 * k, speedSpread: 1.5, sizeScale: 0.8 + 0.07 * k, lifeScale: 1.3, tint: [2 * grey, 2 * grey, 2 * grey, 1] });
                jolt(a, 0.8 * p);
            }
            r.nodes[0].setPosition(...at);
            const f = r.t / 0.13;
            if (f < 1) { ball(r, 1, r.muzzle.at.map((v, i) => v + 0.6 * f * r.muzzle.along[i]), 0.75 * (0.5 + 0.5 * f) / (0.12 + 0.88 * smooth(0, 0.22, r.t)), { gain: 1.8 * (1 - f), hot: [1, 0.85, 0.5], torn: 0.9, thick: 7 }); shine(r, r.muzzle.at, 5 * (1 - f)); } else if (r.keys[1]) { ball(r, 1, at, 0, { gain: 0 }); shine(r, at, 0); }
            if (Math.random() < 26 * dt) fume(1, at, 0.22, 0.2);
        },
        stone(r, at, way, dt) {
            if (!r.nodes.length) { r.nodes = [scene.createMesh({ name: 'stone', mesh: 'sphere', color: [0.035, 0.032, 0.027, 1], roughness: 1 })]; r.nodes[0].setScale(0.5, 0.42, 0.46); }
            r.nodes[0].setPosition(...at);
            r.nodes[0].setRotation(...turnOf({ tilt: 7 * r.t, yaw: 2 * r.t }));
        },
        spear(r, at) {
            r.nodes[0] ??= scene.createMesh({ name: 'spear', data: spearMesh(), color: [0.06, 0.055, 0.05, 1], roughness: 0.45, metallic: 0.7 });
            // (It points the way that it goes, and stays so where it sticks.)
            const a = r.c.from, left = r.c.lands, v = r.c.at.map((c, i) => (c - a[i]) / left + (i === 1 ? FALLS * (0.5 * left - Math.min(r.t, left)) : 0)), l = Math.hypot(...v) || 1;
            r.nodes[0].setPosition(...at);
            r.nodes[0].setRotation(...turnOf({ yaw: Math.atan2(v[0], v[2]), tilt: r.t < left || r.c.met?.length ? -Math.asin(v[1] / l) : Math.max(0.5, -Math.asin(v[1] / l)) }));
        },
        bolt(r, at, way, dt) { ball(r, 0, at, 0.2 + 0.1 * r.c.power, { gain: 1.6, torn: 0.35, thick: 7 }); throwOut(sparks, 90 * dt, at, { way: way.map((v) => -v), spread: 50, speed: 2.5, color: r.c.color, life: 0.5 }); shine(r, at, 0.35 * r.c.power); },
        fire(r, at, way, dt) { ball(r, 0, at, 0.36 + 0.16 * r.c.power, { gain: 0.9, hot: [1, 0.72, 0.25], torn: 0.8, thick: 6, streams: 2.4 }); throwOut(sparks, 70 * dt, at, { spread: 90, way: [0, 1, 0], speed: 1.2, color: [1, 0.5, 0.15], life: 0.8 }); if (Math.random() < 14 * dt) fume(1, at, 0.45, 0.4); shine(r, at, 0.7 * r.c.power); },
        frost(r, at, way, dt) { ball(r, 0, at, 0.3 + 0.1 * r.c.power, { gain: 0.8, torn: 0.65, thick: 5 }); throwOut(motes, 110 * dt, at, { spread: 200, way: [0, -1, 0], speed: 0.5, color: r.c.color, gain: 0.6 }); shine(r, at, 0.3 * r.c.power); },
        gust(r, at, way, dt) { for (let k = 0; k < 3; k++) { const o = anyWay(); throwOut(motes, 60 * dt, at.map((v, i) => v + 0.7 * r.c.size * o[i] * (i === 1 ? 0.5 : 1)), { way, spread: 14, speed: 7, color: r.c.color, gain: 0.16, size: 0.8, life: 0.35 }); } if (Math.random() < 20 * dt) fume(1, at, 0.7, 1.2); },
        light(r, at) { ball(r, 0, at, 2.2 * r.c.size, { gain: 1.1, torn: 0.12, thick: 4, streams: 0.3 }); shine(r, at, 0.5 * r.c.power); },
        stars(r, at, way, dt) { throwOut(sparks, 160 * dt, at, { way: way.map((v) => -v), spread: 25, speed: 3, color: [1, 0.75, 0.4], gain: 0.8, life: 0.7 }); shine(r, at, 0.3); },
    };
    /** What flew is there no more; and earth thrown up at `at`. */
    const away = (r) => { for (const n of r.nodes) n.destroy(); r.nodes = []; };
    const clods = (at, count, speed, size) => smoke.emit({ count, position: at, direction: [0, 1, 0], spread: 110, speed, speedSpread: 0.6 * speed, sizeScale: size, lifeScale: 0.7, tint: [0.62 * grey, 0.45 * grey, 0.3 * grey, 1.6] });
    /** Whether `at` is the top of the stream. */
    const wet = ([x, y, z]) => y < 0.4 && land && land.landAt(x, z) < -0.08;
    /** Water thrown up at `at`, `hard` as it was struck: a ring of it outward, a column of it after, and the fine of it hanging. */
    const spout = (at, hard) => {
        const tint = [1.1 * grey, 1.2 * grey, 1.25 * grey, 1];
        // (Each few go their own way and as fast as they will: the fastest are the fewest, and go straightest up.)
        for (let k = 0; k < 46; k++) {
            const q = Math.random(), up = (1.2 + 7 * q ** 1.6) * Math.sqrt(hard), a = 2 * Math.PI * Math.random(), o = (0.75 - 0.6 * q) * Math.random(), way = [o * Math.cos(a), 1, o * Math.sin(a)], from = [at[0] + 0.25 * way[0], at[1] + 0.02, at[2] + 0.25 * way[2]];
            spray.emit({ count: Math.round(11 * hard), position: from, direction: way, spread: 13, speed: up, speedSpread: 0.3 * up, sizeScale: 0.6 + 0.8 * Math.random(), lifeScale: 1, tint });
            if (k % 2) foam.emit({ count: 2, position: from, direction: way, spread: 10, speed: 0.85 * up, speedSpread: 0.2 * up, sizeScale: 0.6 + 0.6 * Math.random(), lifeScale: 0.4 + 0.6 * q, tint });
        }
        smoke.emit({ count: Math.round(5 * hard), position: [at[0], at[1] + 0.3, at[2]], direction: [0, 1, 0], spread: 90, speed: 1.6, speedSpread: 1, sizeScale: 0.7, lifeScale: 0.6, tint: [2 * grey, 2.1 * grey, 2.2 * grey, 0.35] });
        hear('splash', at, 1.5 * hard, 8, 0.75);
    };
    /** What it is the moment it comes to where it goes. */
    const LANDS = {
        // (No spell, but a thing that is heard.)
        sound(r, at) { hear(r.c.what, at, 0.9 * r.c.power, ['gong', 'toll', 'horn', 'whistle', 'boom'].includes(r.c.what) ? 9 : 4, r.c.pitch); },
        shot(r, at) { away(r); if (wet(at)) { r.wet = true; spout(at, 1.2 * r.c.power); return; } throwOut(sparks, 120, at, { speed: 4 * r.c.size, color: r.c.color, gain: 1.2 }); clods(at, 26, 5.5, 0.8); fume(16, at, 0.5 * r.c.size, 2.4); hear('boom', at, 0.9 * r.c.power, 8, 1.25); jolt(at, 1.1 * r.c.power); },
        spear(r, at) { if (wet(at)) { away(r); spout(at, 0.35 * r.c.power); return; } FLIES.spear(r, at); hear('thud', at, 0.7 * r.c.power, 5, 1.6); hear('knock', at, 0.8 * r.c.power, 5, 0.8); if (!r.c.met?.length) clods(at, 8, 2.4, 0.35); },
        stone(r, at) { away(r); if (wet(at)) { spout(at, 1.5 * r.c.power); return; } clods(at, 22, 4, 0.7); fume(5, at, 0.6, 1.2); hear('thud', at, 1.6 * r.c.power, 8, 0.8); jolt(at, 0.7 * r.c.power); },
        bolt(r, at) { throwOut(sparks, 70 * r.c.power + 30, at, { speed: 5.5 * r.c.size, color: r.c.color }); hear('boom', at, 0.45 * r.c.power, 4, 1.5 / Math.sqrt(r.c.size)); jolt(at, 0.4 * r.c.power); },
        fire(r, at) { throwOut(sparks, 90 * r.c.power + 40, at, { speed: 4.5 * r.c.size, color: [1, 0.5, 0.15], gain: 1.2 }); fume(10, at, 0.7 * r.c.size, 1.4); hear('whoof', at, 1.1 * r.c.power, 5); hear('boom', at, 0.45 * r.c.power, 5, 1.2); jolt(at, 0.5 * r.c.power); },
        frost(r, at) { throwOut(motes, 160, at, { speed: 2.4 * r.c.size, color: r.c.color, gain: 0.7 }); hear('ice', at, 0.9, 4); },
        lightning(r, at) { throwOut(sparks, 130, at, { way: [0, 1, 0], spread: 170, speed: 7, color: mix(r.c.color, WHITE, 0.4), gain: 1.4 }); fume(5, at, 0.8); hear('thunder', at, 1.7, 11); jolt(at, 1); },
        burst(r, at) { throwOut(sparks, 160, at, { speed: 4.5 * Math.sqrt(r.c.size) * 1.6, color: r.c.color, gain: 1.2, life: 1.2 }); fume(22, at, 0.55 * r.c.size, 2.2); hear('boom', at, 1.1 * r.c.power, 7, 1.35 / Math.cbrt(r.c.size)); jolt(at, 1.1 * r.c.power); },
        gust(r, at) { for (let k = 0; k < 5; k++) throwOut(motes, 14, at, { way: r.way, spread: 70, speed: 6, color: r.c.color, gain: 0.18, life: 0.5 }); fume(6, at, 0.8 * Math.sqrt(r.c.size), 2); },
        lift(r, at) { hear('chime', at, 0.5, 3, 0.75); },
        vanish(r, at) { throwOut(motes, 170, at, { speed: 2, color: r.c.color }); hear('chime', at, 0.8, 3); },
        shield(r, at) { hear('chime', at, 0.45, 4, 0.5); r.rang = clock; r.hit = [0, 1, 0]; },
        light(r, at) { if (r.c.lands > 0) hear('chime', at, 0.3, 2, 1.5); },
        charm(r, at) { hear('chime', at, 0.8, 3); },
        stars(r, at) {
            const other = [r.c.color[2], r.c.color[0], r.c.color[1]];
            for (const [color, n, speed] of [[r.c.color, 230, 4.4], [other, 130, 2.7], [WHITE, 50, 5]]) for (let k = 0; k < n / 10; k++) throwOut(stars, 10, at, { speed: speed * r.c.size, color, gain: 1.1 * r.c.power });
            hear('stars', at, 1.5, 14);
        },
    };
    /** What it is `t` s after it came there, `left` s before it is over. */
    const LASTS = {
        shot(r, at, t) { if (r.wet) return; const f = t / 0.7; if (f < 1) ball(r, 0, [at[0], at[1] + 0.4 * f * r.c.size, at[2]], 0.75 * r.c.size * (0.25 + 0.75 * f ** 0.4), { gain: 1.1 * (1 - f) ** 2, hot: [1, 0.85, 0.55], cool: mix(r.c.color, [0.3, 0.05, 0.01], f), torn: 0.7 + 0.8 * f, thick: 8 * (1 - f) ** 1.5, streams: 2.5 }); shine(r, at, 3 * r.c.power * Math.exp(-6 * t)); },
        bolt(r, at, t) { const f = t / 0.5; if (f < 1) { ball(r, 0, at, r.c.size * (0.25 + 0.75 * Math.sqrt(f)), { gain: 1.5 * (1 - f) ** 2, torn: 0.7, thick: 5 * (1 - f), streams: 3 }); } shine(r, at, 1.6 * r.c.power * Math.exp(-7 * t)); },
        fire(r, at, t) { const f = t / 1.1; if (f < 1) ball(r, 0, [at[0], at[1] + 0.5 * f * r.c.size, at[2]], r.c.size * (0.35 + 0.65 * Math.sqrt(f)), { gain: 0.85 * (1 - f) ** 1.5, hot: [1, 0.72, 0.25], cool: mix(r.c.color, [0.5, 0.06, 0.01], f), torn: 0.75 + 0.5 * f, thick: 8 * (1 - f) ** 1.4, streams: 2 }); shine(r, at, 2.4 * r.c.power * Math.exp(-3.4 * t) * (0.85 + 0.15 * Math.sin(40 * t))); },
        frost(r, at, t, dt, left) {
            const own = r.c.met?.length ? Math.max(0.5, 0.62 * Math.hypot(...sizeOf(r.c.met[0]))) : r.c.size, up = smooth(0, 0.3, t) * smooth(0, 0.8, left);
            ball(r, 0, at, Math.min(6, own), { gain: 0.1 * up + 0.7 * Math.exp(-5 * t), torn: 0.95, thick: 0.45 + 1.2 * Math.exp(-5 * t), streams: 0.15 });
            throwOut(motes, 22 * up * dt + (Math.random() < 22 * up * dt ? 1 : 0), at.map((v) => v + (Math.random() - 0.5) * 1.5 * own), { way: [0, -1, 0], spread: 60, speed: 0.25, color: r.c.color, gain: 0.5, size: 0.7 });
            shine(r, at, 0.25 * up + 0.8 * Math.exp(-6 * t));
        },
        lightning(r, at, t) {
            const beat = Math.floor(t / 0.07), on = t < 0.42 && (beat !== 2 && beat !== 4);
            if (on && r.beat !== beat) { r.beat = beat; r.sky ??= [at[0] + 14 * (Math.random() - 0.5), at[1] + 46, at[2] + 14 * (Math.random() - 0.5)]; const hand = Math.hypot(...r.c.from.map((v, i) => v - at[i])) > 1; strike(r, hand ? r.c.from : r.sky, at, (hand ? 0.009 : 0.04) * (1 + 0.4 * r.c.power)); }
            for (const n of r.nodes) n.visible = on;
            const f = t / 0.5;
            if (f < 1) ball(r, 0, at, r.c.size * (0.3 + 0.7 * Math.sqrt(f)), { gain: 1.6 * (1 - f) ** 2, torn: 0.6, streams: 3 });
            shine(r, [at[0], at[1] + 1.5, at[2]], (on ? 14 : 3 * Math.exp(-5 * t)) * r.c.power);
        },
        burst(r, at, t) { const f = t / 1.3; if (f < 1) ball(r, 0, [at[0], at[1] + 0.35 * f * r.c.size, at[2]], r.c.size * (0.2 + 0.8 * f ** 0.4), { gain: 1.1 * (1 - f) ** 1.8, hot: mix(r.c.color, [1, 0.95, 0.7], 0.75), cool: mix(r.c.color, [0.35, 0.05, 0.01], f), torn: 0.6 + 0.8 * f, thick: 9 * (1 - f) ** 1.6, streams: 2.5 }); shine(r, at, 5 * r.c.power * Math.exp(-5 * t)); },
        gust() {},
        spear(r, at, t, dt, left) { if (r.nodes[0]) { const k = smooth(0, 1, left); r.nodes[0].setScale(k, k, k); } },
        lift(r, at, t, dt, left) {
            const b = r.c.met?.[0] && bodyOf(r.c.met[0]), own = b ? Math.min(6, 0.62 * Math.hypot(...sizeOf(r.c.met[0]))) : r.c.size, mid = b ? aimOf({ on: r.c.met[0] }) : at, up = smooth(0, 1, t) * smooth(0, 1.2, left);
            ball(r, 0, mid, own, { gain: 0.16 * up, hollow: 1, torn: 0.8, thick: 2, streams: 1.5 });
            for (let k = 0; k < 2; k++) if (Math.random() < 45 * up * dt) { const a = 2 * Math.PI * Math.random(), q = own * (0.4 + 0.6 * Math.random()); throwOut(motes, 1, [mid[0] + q * Math.cos(a), mid[1] - own, mid[2] + q * Math.sin(a)], { way: [0, 1, 0], spread: 10, speed: 1.6, color: r.c.color }); }
            shine(r, [mid[0], mid[1] - 0.6 * own, mid[2]], 0.4 * up);
        },
        vanish(r, at, t, dt, left) { const f = Math.min(t, Math.max(0, left)) / 0.6; if (f < 1) ball(r, 0, at, 0.6 * Math.hypot(...(r.c.met?.[0] ? sizeOf(r.c.met[0]) : [1, 1, 1])) * (0.6 + 0.5 * f), { gain: 0.7 * (1 - f), torn: 0.9, thick: 3 }); else ball(r, 0, at, 0, { gain: 0 }); if (left < 0.6 && !r.back) { r.back = true; throwOut(motes, 120, at, { speed: 1.6, color: r.c.color }); hear('chime', at, 0.6, 3, 0.9); } },
        shield(r, at, t, dt, left) {
            // (From within it is thinner, so that one sees out of it.)
            const up = smooth(0, 0.5, t) * smooth(0, 1, left), within = Math.hypot(...at.map((v, i) => v - eye[i])) < r.c.size;
            ball(r, 0, at, r.c.size, { gain: (within ? 0.2 : 0.42) * up, hollow: 1, torn: within ? 0.35 : 0.7, thick: within ? 0.5 : 3.2, streams: 1, hit: r.hit, rings: r.rang === undefined ? -1 : clock - r.rang < 2 ? clock - r.rang : -1 });
        },
        light(r, at, t, dt, left) { const up = smooth(0, 0.6, left); ball(r, 0, [at[0], at[1] + 0.05 * Math.sin(1.3 * t), at[2]], 2.2 * r.c.size, { gain: 1.1 * up, torn: 0.12, thick: 4, streams: 0.3 }); if (Math.random() < 3 * dt) throwOut(motes, 1, at, { speed: 0.3, color: r.c.color, gain: 0.5 }); shine(r, at, 0.55 * r.c.power * up * (0.96 + 0.04 * Math.sin(7 * t))); },
        charm(r, at, t, dt, left) {
            const up = smooth(0, 0.8, left), b = r.c.on && bodyOf(r.c.on), low = b ? b.at[1] : at[1], mid = b ? aimOf(r.c) : at, wide = Math.max(r.c.size, b ? 0.6 * Math.max(sizeOf(r.c.on)[0], sizeOf(r.c.on)[2]) : 0);
            for (let k = 0; k < 3; k++) if (Math.random() < 60 * up * dt) { const a = 3.1 * t + 2.0944 * k + 0.3 * Math.random(), q = wide * (0.75 + 0.25 * Math.random()); throwOut(motes, 1, [mid[0] + q * Math.cos(a), low + 0.1 + 0.35 * (t % 2), mid[2] + q * Math.sin(a)], { way: [-0.5 * Math.sin(a), 0.9, 0.5 * Math.cos(a)], spread: 8, speed: 1.1, color: mix(r.c.color, WHITE, 0.3 * Math.random()) }); }
            shine(r, mid, 0.45 * up * smooth(0, 0.5, t));
        },
        stars(r, at, t) { shine(r, at, 8 * r.c.power * Math.exp(-2.6 * t)); },
    };
    /** What is heard as it is let go of. */
    const LEAVES = { shot: ['boom', 1.2, 9, 1], stone: ['knock', 1.2, 5, 0.55], spear: ['knock', 1.1, 6, 0.8], bolt: ['cast', 0.6, 3, 1], fire: ['whoof', 0.6, 3, 1.5], frost: ['ice', 0.35, 2, 1.3], gust: ['gust', 1, 4, 1], light: ['cast', 0.25, 2, 1.5], stars: ['rise', 0.9, 6, 1] };

    const begin = (c, t = 0) => {
        if (going.has(c.id)) { going.get(c.id).c = c; return; }
        if (seen.has(c.id)) return;
        seen.add(c.id);
        if (seen.size > 400) seen.delete(seen.values().next().value);
        const d = c.at.map((v, i) => v - c.from[i]), l = Math.hypot(...d) || 1;
        going.set(c.id, { c, t, own: 40 * Math.random(), way: d.map((v) => v / l), landed: null, struck: null, keys: [], nodes: [], hit: null });
        if (t < 0.5 && c.lands > 0 && LEAVES[c.spell]) { const [voice, gain, near, rate] = LEAVES[c.spell]; hear(voice, c.from, gain * Math.sqrt(c.power), near, rate); }
    };

    const spells = {
        shake,
        /** What is to be heard once, since this was last asked: [{ voice, at, gain, near, rate }]. */
        heard: () => sounds.splice(0),
        /** What hums as long as it lasts: [{ id, at, gain, rate }]. */
        get hums() { return [...going.values()].filter((r) => r.landed !== null && (r.c.spell === 'shield' || r.c.spell === 'lift')).map((r) => { const left = r.c.lasts - r.landed; return { id: r.c.id, at: aimOf(r.c), gain: 0.5 * smooth(0, 0.6, r.landed) * smooth(0, 1, left), rate: r.c.spell === 'lift' ? 1.5 : 1 }; }); },
        get going() { return [...going.values()].map(({ c }) => c); },
        /** One here casts `c` (host.cast): what flies is seen to at once, before the world has it. */
        cast(c) {
            const key = `p${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
            host.cast({ ...c, key });
            const is = SPELLS[c.spell], at = typeof c.to === 'string' ? aimOf({ on: c.to, at: null }) : Array.isArray(c.to) ? c.to : null;
            if (is.flies && c.spell !== 'stars' && at && c.from) begin({ id: key, spell: c.spell, from: c.from, at, on: typeof c.to === 'string' ? c.to : null, by: c.by ?? 'visitor', lands: flightOf(c.spell, c.from, at, c.takes), lasts: c.lasts ?? is.lasts, size: c.size ?? is.size, power: c.power ?? 1, color: c.color ?? is.color, met: null });
        },
        /** One has gone from `from` through a portal and come out at `to`. */
        through(from, to, color = WHITE) { throwOut(motes, 140, to, { speed: 2.4, color }); for (const at of [from, to]) hear('chime', at, 0.8, 4, 0.7); hear('whoof', to, 0.5, 3, 0.7); },
        /** dt s of what is about to be cast, gathering at `at` in `color`: `share` of all there can be. */
        gather(at, color, dt, share) {
            for (let k = 0; k < 2; k++) { const o = anyWay(), q = 0.1 + 0.2 * share; throwOut(motes, (20 + 60 * share) * dt, at.map((v, i) => v + q * o[i]), { way: o.map((v) => -v), spread: 20, speed: 0.45 + 0.5 * share, color, gain: 0.5 + 0.7 * share, size: 0.3 + 0.4 * share, life: 0.3 }); }
        },
        /** `states`, of the things of the world, as the spells have them. */
        among(states) {
            let all = states;
            for (const r of going.values()) if (r.struck !== null) for (const id of r.c.met) {
                const me = all[id], by = me && movedBy(r.c, me, sizeOf(id), r.struck);
                if (!by) continue;
                if (all === states) all = { ...states };
                all[id] = by.shown === false ? { ...me, shown: false } : { ...me, x: me.x + by.x, y: me.y + by.y, z: me.z + by.z, tilt: (me.tilt ?? 0) + by.tilt, roll: (me.roll ?? 0) + by.roll, now: true };
            }
            return all;
        },
        /** dt s go by in `world`, as it was told `age` s ago; it is `dark`, 0 to 1, and one sees it `from` there. */
        update(dt, world, age, dark, from) {
            const t = clamp(dark, 0, 1), by = ([a, b]) => a * (b / a) ** t;
            [bright, spark, flash, grey] = [by(BALL), by(SPARK), by(FLASH), by(FUME)];
            eye = from;
            clock += dt;
            if (world !== told) {
                // (One come upon long after it began is shown as it is by now, and one that is over not at all.)
                const gap = told === null ? Infinity : clock - since;
                told = world;
                since = clock;
                for (const c of world.casts ?? []) {
                    const was = Math.max(0, world.time + age - c.time);
                    if (was < FRESH && gap < FRESH) begin(c); else if (was < c.lands + c.lasts) begin(c, was); else seen.add(c.id);
                }
                // (What the world has no more, hours having gone by, is over.)
                for (const [id, r] of going) if (r.c.time !== undefined && !(world.casts ?? []).some((c) => c.id === id)) { free(r); going.delete(id); }
            }
            for (const [id, r] of going) {
                const { c } = r;
                r.t += dt;
                const past = r.t - c.lands;
                if (past > c.lasts) { free(r); going.delete(id); continue; }
                const at = aimOf(c);
                if (past < 0) {
                    const f = r.t / c.lands, lob = arcOf({ ...c, at }, f);
                    FLIES[c.spell]?.(r, [0, 1, 2].map((i) => c.from[i] + (at[i] - c.from[i]) * f + (i === 1 ? lob : 0)), r.way, dt);
                    continue;
                }
                if (r.landed === null) {
                    // (Where it is stopped, the dome that stops it rings.)
                    const dome = c.stopped && going.get(c.stopped);
                    if (dome) { const m = aimOf(dome.c), d = at.map((v, i) => v - m[i]), l = Math.hypot(...d) || 1; dome.hit = d.map((v) => v / l); dome.rang = clock; hear('chime', at, 0.5, 4, 0.6); }
                    LANDS[c.spell]?.(r, at);
                }
                r.landed = past;
                if (c.met?.length) r.struck = r.struck === null ? 0 : r.struck + dt;
                LASTS[c.spell]?.(r, r.still ?? at, past, dt, c.lasts - past);
            }
            shaken *= Math.exp(-5 * dt);
            for (let i = 0; i < 3; i++) shake[i] = shaken > 0.0005 ? shaken * Math.sin(clock * (41 + 9 * i) + 2 * i) : 0;
        },
        /** One goes elsewhere: none of it is there when one is back but what still lasts. */
        rest() { for (const r of going.values()) { free(r); seen.delete(r.c.id); } going.clear(); told = null; sounds.length = 0; shake.fill(0); shaken = 0; },
    };
    return spells;
}
