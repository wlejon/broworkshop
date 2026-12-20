// flows.js — two more of what a thing gives off, beside its smokes and flames
// (airs.js): water that is thrown up or runs over an edge, as the sheet it
// falls along (shaders/fall.bk) and the drops that come off it; and the veil of
// light that hangs in a portal (shaders/veil.bk).
import { hook } from "/lib/nature/build.js";

const FALLS = 9.8, TURN = 2 * Math.PI;
/** How bright a veil is, and drops are, by the sun and by the moon. */
const VEIL = [26000, 420], DROPS = [24000, 12];
/** Candela of the light a veil gives, for each m² of it. */
const CANDELA = 900;

/** How water of `air` ({ wide, tall, falls, round, out }) goes: { up, away: m/s as it leaves, takes: s till it is down, from: m off the middle it leaves }. */
function flightOf({ wide, tall, falls, round, out }) {
    const up = Math.sqrt(2 * FALLS * tall), takes = Math.max(0.05, (up + Math.sqrt(2 * FALLS * (tall + falls))) / FALLS);
    return { up, takes, away: out / takes, from: round || 0.22 * wide };
}

/** The sheet it falls along, round its middle: uv are how far round, and s under way. */
function sheetOf({ up, takes, away, from }) {
    const many = Math.round(Math.min(72, 14 + 22 * from)), rows = 22, p = [], n = [], uv = [], at = [];
    for (let j = 0; j <= rows; j++) {
        const t = takes * j / rows, r = from + away * t, y = up * t - FALLS * t * t / 2, vy = up - FALLS * t, l = Math.hypot(vy, away) || 1;
        for (let i = 0; i <= many; i++) { const a = TURN * i / many, c = Math.cos(a), s = Math.sin(a); p.push(r * c, y, r * s); n.push(-vy / l * c, away / l, -vy / l * s); uv.push(i / many, t); }
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < many; i++) { const a = j * (many + 1) + i, b = a + many + 1; at.push(a, b, a + 1, a + 1, b, b + 1); }
    return new Mesh({ positions: new Float32Array(p), normals: new Float32Array(n), uvs: new Float32Array(uv), indices: new Uint32Array(at) });
}

/** Water of `air` ({ at, wide, tall, falls, round, out }, make/kit.js) in the scene. */
export async function createWater(scene, air, own, field) {
    const { at, wide, tall, falls, round, out } = air, goes = flightOf(air), { up, takes, away, from } = goes;
    const node = scene.createMesh({ name: 'running water', data: sheetOf(goes), color: [1, 1, 1, 0.5], doubleSided: true, castsShadow: false });
    node.probed = false;
    node.visible = false;
    await hook(node, 'fall', { t: own, takes, around: TURN * from, runs: 0, whole: round ? 0.75 : 1 }, { field });
    const many = Math.min(260, 50 + 110 * (from + out)), drops = scene.createParticles3D({ name: 'drops', rate: 0, softness: 0.02, shape: { type: 'point' }, gravity: [0, -FALLS, 0], drag: 0, maxParticles: Math.ceil(1.6 * many * takes) + 220, lifetime: { min: 0.94 * takes, max: takes }, size: { start: 0.012, end: 0.012 }, color: { start: [1, 1, 1, 0.8], end: [1, 1, 1, 0.6] } });
    let t = own, runs = 0, owed = 0;
    return {
        kind: 'water', at, wide, tall, part: air.part, node, foot: [0, 0, 0],
        get burns() { return runs; },
        /** As airs.js has it. */
        update(dt, foot, full, { way, strength }, _, dark) {
            t += dt;
            this.foot = foot;
            runs += (full - runs) * (1 - Math.exp(-dt / 0.5));
            node.visible = runs > 0.02;
            if (!node.visible) return;
            node.setPosition(...foot);
            for (const [k, v] of Object.entries({ t, runs })) node.setShaderUniform(k, v);
            owed = Math.min(30, owed + runs * many * Math.min(dt, 0.1));
            const lit = DROPS[0] * (DROPS[1] / DROPS[0]) ** dark, tint = [1.1 * lit, 1.2 * lit, 1.25 * lit, 1], drift = 0.12 * Math.min(3, strength);
            for (; owed >= 1; owed--) {
                const a = TURN * Math.random(), c = Math.cos(a), s = Math.sin(a), o = away * (0.6 + 0.8 * Math.random()), v = [o * c + drift * way[0], up * (0.92 + 0.12 * Math.random()), o * s + drift * way[1]], l = Math.hypot(...v), position = [foot[0] + from * c, foot[1], foot[2] + from * s];
                drops.emit({ count: 1, position, direction: l > 0.01 ? v.map((x) => x / l) : [0, -1, 0], spread: 4, speed: l, speedSpread: 0.05 * l, sizeScale: 0.6 + Math.random(), lifeScale: 1, tint });
                // (Where it comes down it leaps a little.)
                drops.emit({ count: 1, position: [position[0] + v[0] * takes, foot[1] - falls + 0.01, position[2] + v[2] * takes], direction: [0, 1, 0], spread: 110, speed: 0.8, speedSpread: 0.5, sizeScale: 0.5 + 0.5 * Math.random(), lifeScale: Math.min(1, 0.18 / takes), tint });
            }
        },
        destroy() { node.destroy(); drops.destroy(); },
    };
}

/** The veil of `air` ({ at: its middle, wide, tall, way, color }) in the scene. */
export async function createVeil(scene, air, own, field) {
    const { at, wide, tall, way, color } = air, big = Math.max(wide, tall) + 0.2, node = scene.createMesh({ name: 'veil', mesh: 'box', color: [0, 0, 0, 0.5], castsShadow: false, scale: [big, big, big] });
    node.probed = false;
    node.visible = false;
    await hook(node, 'veil', { mid: [0, 0, 0], t: own, face: [0, 0, 1], lit: 0, half: [wide / 2, tall / 2], bright: 0, hue: color }, { field });
    const light = scene.createLight({ type: 'point', color, intensity: 0, range: Math.min(30, 4 + 4 * big), radius: 0.2, castsShadow: false });
    let t = own, open = 0;
    return {
        kind: 'veil', at, wide, tall, way, part: air.part, node, foot: [0, 0, 0],
        get burns() { return open; },
        /** As airs.js has it, `out` being the way it faces. */
        update(dt, foot, full, _, grey, dark, out) {
            t += dt;
            this.foot = foot;
            open += (full - open) * (1 - Math.exp(-dt / 0.5));
            node.visible = open > 0.01;
            light.intensity = CANDELA * wide * tall * open * (0.85 + 0.15 * Math.sin(2.1 * t));
            light.setPosition(...foot.map((v, i) => v + 0.7 * out[i]));
            if (!node.visible) return;
            node.setPosition(...foot);
            for (const [k, v] of Object.entries({ mid: foot, t, face: out, lit: open, bright: VEIL[0] * (VEIL[1] / VEIL[0]) ** dark })) node.setShaderUniform(k, v);
        },
        destroy() { node.destroy(); light.destroy(); },
    };
}
