// stage.js — the room in the round: a hall of marble under one lamp, benches, the
// pieces on them, the gold, the warden and the people. It is seen from a slant and
// without perspective, so that a place of the room is always the same place on the
// screen: view.js says where on the screen each piece lies, and writes over it all.
import { PIECES, DRILL, BRACE, LURE, kindOf } from './sets.js';
import { WIDE, DEEP, BENCHES, EXIT, EXIT_R, SWEEP, QUIET, LEAD, BEAT, foresee } from './rules.js';
import { block, blend, clamp, ease, mix, noise, shape } from '/lib/together/forms.js';
import { apart } from './houses.js';
import { PARTS, warden, hammer, thief, sack, coin, marble, bench, hatch, door, wheel } from './figures.js';

const SLANT = 50 * Math.PI / 180, S = Math.sin(SLANT), K = Math.cos(SLANT), TAU = Math.PI * 2;
const PEOPLE = [[0.86, 0.5, 0.08], [0.09, 0.5, 0.68], [0.8, 0.2, 0.32], [0.3, 0.55, 0.1]], GLOW = [[1, 0.4, 0.15], [0.3, 0.6, 1], [1, 0.4, 1], [0.3, 1, 0.5]];
const quat = (pitch, yaw, roll = 0) => { const a = Math.sin(pitch / 2), b = Math.cos(pitch / 2), c = Math.sin(yaw / 2), d = Math.cos(yaw / 2), e = Math.sin(roll / 2), f = Math.cos(roll / 2); return [a * d * f + b * c * e, b * c * f - a * d * e, b * d * e - a * c * f, b * d * f + a * c * e]; };
/** Turned by `yaw`, then tipped towards the eye by `tip`. */
const matrix = (x, y, z, yaw, sx, sy = sx, sz = sx, tip = 0) => { const c = Math.cos(yaw), s = Math.sin(yaw), p = Math.cos(tip), q = Math.sin(tip); return [c * sx, q * s * sx, -p * s * sx, 0, 0, p * sy, q * sy, 0, s * sz, -q * c * sz, p * c * sz, 0, x, y, z, 1]; };
const rows = (list) => { const out = new Float32Array(list.length * 16); list.forEach(([m, c = [1, 1, 1, 0]], i) => out.set([m[0], m[4], m[8], m[12], m[1], m[5], m[9], m[13], m[2], m[6], m[10], m[14], ...c], i * 16)); return out; };
const NONE = matrix(0, -60, 0, 0, 0.0001);
const chance = (seed) => { let s = seed; return () => { s = s * 48271 % 2147483647; return s / 2147483647; }; };

export async function createStage(canvas) {
    const scene = canvas.getContext('scene'), rnd = chance(77);
    if (!scene) return null;
    const part = await (await fetch('/app/shaders/part.bk')).text();
    // (Between two shapes the page has its turn.)
    const made = async (f) => { const m = f(); await new Promise((r) => setTimeout(r)); return m; };
    const lit = (node, one = 1, shine = 1, own = 0) => { node.setShader({ module: part, file: 'part.bk', uniforms: { shine, own, one } }); return node; };
    const many = (mesh, list, o = {}) => lit(scene.createInstancedMesh({ mesh, instances: rows(list), roughness: 0.45, ...o }), 0);
    const single = (mesh, o = {}, own = 0) => lit(scene.createMesh({ mesh, roughness: 0.42, metallic: 0.3, ...o }), 1, 1, own);
    scene.setTemporalAA({ sharpness: 0.45 });
    scene.setSSAO({ radius: 0.35, intensity: 1.3, bias: 0.004 });
    scene.setBloom({ threshold: 1.3, intensity: 0.3, radius: 1.1 });
    scene.setAmbient({ color: [0.05, 0.062, 0.078], intensity: 1 });
    // One lamp hangs over the middle of the room; it alone throws shadows.
    // (It shines downwards only: a shadow all round it would cost six times this one.)
    scene.createLight({ type: 'spot', position: [WIDE / 2, 8.4, (DEEP / 2 - 0.3) / S], direction: [0, -1, 0], innerAngle: 0.72, outerAngle: 1.02, color: [1, 0.8, 0.54], intensity: 230, range: 26, castsShadow: true });
    scene.createLight({ type: 'directional', direction: [0.3, -0.7, -0.62], color: [0.55, 0.7, 1], intensity: 0.5 });

    // --- the room ------------------------------------------------------------------------------------
    const tiles = [];
    for (let i = 0; i < 6; i++) tiles.push({ mesh: await made(() => marble([3, 8, 14, 21, 37, 52][i], i % 2 === 0)), list: [] });
    for (let x = -7; x < WIDE + 7; x++) for (let y = 0; y < DEEP + 5; y++) {
        const out = x < 0 || x >= WIDE || y >= DEEP, c = (out ? 0.34 : 1) * (0.88 + 0.24 * rnd());
        tiles[Math.floor(rnd() * 3) * 2 + ((x + y) & 1)].list.push([matrix(x + 0.5, out ? -0.12 : 0, (y + 0.5) / S, 0, rnd() < 0.5 ? 1 : -1, 1, (rnd() < 0.5 ? 1 : -1) / S), [c, c, c, 0]]);
    }
    // (A tile that is turned about for another look is turned about both ways, so that it keeps its face.)
    for (const t of tiles) { for (const o of t.list) if (o[0][0] * o[0][10] < 0) o[0][10] *= -1; many(t.mesh, t.list, { roughness: 0.5, castsShadow: false }); }
    const rail = shape((x, y, z) => block(x, y, z, [0, 0, 0], [0.5, 0.07, 0.06], 0.03), { from: [-0.54, -0.1, -0.1], to: [0.54, 0.1, 0.1], cell: 0.025, paint: () => [0.6, 0.37, 0.11] }), edge = [];
    for (let x = 0; x < WIDE; x++) edge.push([matrix(x + 0.5, 0, DEEP / S + 0.04, 0, 1.01, 1, 1)]);
    for (let i = 0; i < 12; i++) for (const x of [-0.05, WIDE + 0.05]) edge.push([matrix(x, 0, (i + 0.5) * DEEP / S / 12, Math.PI / 2, DEEP / S / 12, 1, 1)]);
    many(rail, edge, { metallic: 0.5 });
    // The wall behind: small safes, a number of them left open by a crack.
    const safe = await made(() => shape((x, y, z) => { const d = block(x, y, z, [0, 0, -0.1], [0.485, 0.235, 0.1], 0.02), rim = Math.max(Math.abs(x) - 0.42, Math.abs(y) - 0.175), knob = Math.min(Math.hypot(Math.hypot(x - 0.25, y) - 0.05, z - 0.045) - 0.014, Math.hypot(x - 0.25, y, z - 0.02) - 0.03); return Math.min(d + 0.018 * ease(0.02, 0, Math.abs(rim)), knob, Math.max(Math.abs(x + 0.2) - 0.13, Math.abs(y) - 0.05, Math.abs(z) - 0.012)); }, { from: [-0.54, -0.29, -0.06], to: [0.54, 0.29, 0.09], cell: 0.03, paint: ([x, y, z]) => (z > 0.012 || (Math.abs(x + 0.2) < 0.135 && Math.abs(y) < 0.055 && z > 0.004) ? [0.62, 0.38, 0.11] : blend([0.055, 0.07, 0.075], [0.12, 0.14, 0.145], 0.5 + 0.5 * noise(x * 3, y * 14, 5))) }));
    const wall = [];
    for (let x = -7; x < WIDE + 7; x++) for (let j = 0; j < 9; j++) { const c = 0.72 + 0.5 * rnd(); wall.push([matrix(x + 0.5, 0.25 + j * 0.5, rnd() < 0.08 ? 0.07 : 0, 0, 1), [c, c, c, 0]]); }
    many(safe, wall, { roughness: 0.4, metallic: 0.4 });
    const table = await made(() => bench(3.42, 1.4));
    many(table, BENCHES.map(([x, y]) => [matrix(x, 0, y / S, 0, 1)]), { roughness: 0.7 });
    const tray = single(await made(() => bench(12, 1.7)), { roughness: 0.7, metallic: 0 }), pit = single(await made(() => bench(2, 1.7)), { roughness: 0.7, metallic: 0 });
    const bank = single(await made(hatch), { position: [EXIT[0], 0.02, EXIT[1] / S], scale: [EXIT_R, 1, EXIT_R / S], metallic: 0.5 }), glory = scene.createLight({ type: 'point', position: [EXIT[0], 0.7, EXIT[1] / S], color: [1, 0.72, 0.25], intensity: 0, range: 4 });

    // --- what moves ------------------------------------------------------------------------------------
    const parts = [], order = [], given = [0, 0, 0, 0];
    for (let id = 0; id < PIECES; id++) order.push(given[kindOf(id)]++);
    for (let k = 0; k < 4; k++) parts.push(many(await made(PARTS[k]), Array.from({ length: given[k] }, () => [NONE]), { metallic: [0.35, 0.3, 0.2, 0.3][k], roughness: 0.36 }));
    const wanted = Array(PIECES).fill(null), was = Array(PIECES).fill('');
    const guard = single(await made(warden), { metallic: 0.45 }), club = single(await made(hammer), { metallic: 0.45 }), stare = scene.createLight({ type: 'point', color: [1, 0.22, 0.1], intensity: 0, range: 3.4 });
    const bag = await made(sack), people = [];
    for (const c of PEOPLE) people.push({ node: single(await made(() => thief(c)), { roughness: 0.7, metallic: 0 }), sack: single(bag, { roughness: 0.85, metallic: 0 }), x: 0, y: 0, yaw: 0, seen: false, hop: 0, big: 0 });
    const COINS = 160, disc = coin(), gold = many(disc, Array.from({ length: COINS }, () => [NONE]), { metallic: 0.7, roughness: 0.3 }), born = new Map();
    const vault = single(await made(door), { metallic: 0.5 }), helm = single(await made(wheel), { metallic: 0.5 }), behind = single(disc, { castsShadow: false }, 0.9), lamp = scene.createLight({ type: 'point', color: [1, 0.82, 0.58], intensity: 9, range: 4 });
    const SPARKS = 200, sparks = [], swarm = many(shape((x, y, z) => Math.hypot(x, y, z) - 0.06, { from: [-0.09, -0.09, -0.09], to: [0.09, 0.09, 0.09], cell: 0.03, paint: () => [1, 1, 1] }), Array.from({ length: SPARKS }, () => [NONE]), { castsShadow: false }), flash = scene.createLight({ type: 'point', color: [1, 0.35, 0.15], intensity: 0, range: 6 });
    const burst = (x, y, n, tint, fast = 2.6, up = 0.4) => { for (let i = 0; i < n && sparks.length < SPARKS; i++) { const a = rnd() * TAU, v = fast * (0.3 + rnd()); sparks.push({ x, y: up, z: y / S, vx: Math.cos(a) * v, vy: 1.6 + rnd() * 3, vz: Math.sin(a) * v, tint, t: 0, long: 0.4 + rnd() * 0.6, big: 0.5 + rnd() * 0.9 }); } };
    /** The heap: of each coin where it lies about the middle, how far out, how it is turned and tipped. */
    const pile = Array.from({ length: COINS }, () => [rnd() * TAU, 1.35 * Math.sqrt(rnd()) * (0.35 + 0.65 * rnd()), rnd() * TAU, rnd()]);
    let clock = 0, slam = 9, light = 0, ajar = 0, turned = 0, open = 0, face = 0, u = 60, ox = 0, oy = 0, lay = null, frames = 0;
    const last = { x: 8, y: 0.4 };
    /** The place in the world, `up` over the floor, that is seen at a point of the screen. */
    const spot = (px, py, up = 0) => [(px - ox) / u, up, ((py - oy) / u + up * K) / S];
    const turn = (o, to, k) => o + (((to - o) % TAU + TAU * 1.5) % TAU - Math.PI) * k;

    return {
        scene,
        /** The screen as view.js has divided it. */
        layout(l) {
            lay = l; ({ u, ox, oy } = l);
            const k = Math.min(globalThis.devicePixelRatio || 1, 2), mid = spot(l.W / 2, l.H / 2);
            canvas.width = Math.round(l.W * k); canvas.height = Math.round(l.H * k); canvas.style.width = l.W + 'px'; canvas.style.height = l.H + 'px';
            scene.setCamera({ mode: 'orthographic', size: l.H / u, aspect: l.W / l.H, eye: [mid[0], 30 * S, mid[2] + 30 * K], target: mid, near: 1, far: 70 });
            for (const [node, b, w] of [[tray, l.hand, 12], [pit, l.chute, 2]]) { node.position = spot(b.x + b.w / 2, b.y + b.h / 2); node.scale = [(b.w + 14) / u / w, 1, (b.h + 6) / u / S / 1.7]; }
        },
        /** A piece is seen at (x, y) of the screen, `size` as large as on a bench; `glow` as it goes off. */
        piece(id, x, y, size, { lift = 0.075, glow = 0, tip = 0 } = {}) { wanted[id] = [x, y, size, lift, glow, tip]; },
        fresh() { born.clear(); sparks.length = 0; for (const p of people) p.seen = false; ajar = open = 0; },
        /** Something has happened, as rules.js tells it. */
        happen(e, state) {
            if (e.what === 'fire') for (const id of e.ids) if (kindOf(id) === DRILL && wanted[id]) { const [x, , z] = spot(wanted[id][0], wanted[id][1]); burst(x, z * S, 4, GLOW[0], 1.6, 0.6); }
            if (e.what === 'held' || e.what === 'struck') { slam = 0; light = 1; flash.color = e.what === 'held' ? [0.3, 0.6, 1] : [1, 0.35, 0.15]; flash.position = [e.x, 1, e.y / S]; burst(e.x, e.y, e.what === 'held' ? 14 : 34, e.what === 'held' ? GLOW[1] : [1, 0.5, 0.2], e.what === 'held' ? 2 : 3.6); }
            if (e.what === 'grab') burst(e.x, e.y, 4, [1, 0.75, 0.2], 1.2, 0.3);
            if (e.what === 'hit') { const p = state.players[e.p]; burst(p.x, p.y, 12, [1, 0.8, 0.5], 2); }
            if (e.what === 'banked') { burst(EXIT[0], EXIT[1], 30, [1, 0.75, 0.2], 2.6, 0.2); open = 1; }
        },
        /** The room as it is now. */
        show(state, dt, me = -1) {
            clock += dt; frames++;
            const quick = 1 - Math.exp(-dt * 12), sweep = state.phase === SWEEP;
            for (let id = 0; id < PIECES; id++) {
                const o = wanted[id], k = kindOf(id); wanted[id] = null;
                if (!o && was[id] === '') continue;
                if (!o) { was[id] = ''; parts[k].setInstanceTransform(order[id], NONE); continue; }
                const [px, py, size, lift, glow, tip] = o, key = o.join();
                if (key === was[id]) continue;
                was[id] = key;
                const at = spot(px, py, lift), s = size * lay.tw / u / 0.62, beat = glow * Math.abs(Math.sin(clock * 21));
                parts[k].setInstanceTransform(order[id], matrix(...at, k === DRILL ? glow * clock * 30 : k === LURE ? glow * Math.sin(clock * 30) * 0.5 : 0, s, s * (1 + (k === BRACE ? 0.4 * glow : 0.3 * beat)), s, tip));
                parts[k].setInstanceColor(order[id], [1, 1, 1, glow * 0.9]);
            }

            // The gold leaps from its bench to where it comes to lie.
            const lying = new Set();
            state.coins.slice(0, COINS).forEach((c, i) => {
                lying.add(c.id);
                if (!born.has(c.id)) { const b = state.flood ? EXIT : BENCHES.reduce((a, q) => (Math.hypot(q[0] - c.x, q[1] - c.y) < Math.hypot(a[0] - c.x, a[1] - c.y) ? q : a)); born.set(c.id, { t: 0, x: b[0], y: b[1], turn: rnd() * TAU }); }
                const o = born.get(c.id), t = o.t = Math.min(1, o.t + dt * 2.6), r = (0.3 + Math.min(0.2, c.v * 0.015)) * (c.left < 50 ? 0.4 + 0.6 * Math.abs(Math.sin(clock * 9)) : 1);
                gold.setInstanceTransform(i, matrix(mix(o.x, c.x, t), 0.06 + 4 * t * (1 - t) * 1.1 + 0.03 * Math.sin(clock * 3 + o.turn), mix(o.y, c.y, t) / S, o.turn + clock * 1.6 + (1 - t) * 9, r, r, r, 0.35 + (1 - t) * 6));
                gold.setInstanceColor(i, [1, 1, 1, 0.16 + 0.3 * (1 - t)]);
            });
            // (After a night that was won it lies on the bank in a heap, and rains down for a while until it does.)
            const heap = state.hoard ? COINS : 0;
            for (let i = 0; i < heap; i++) {
                const t = clamp((state.hoard - 20 - i * 1.1) / 34), [a, r, spin, c] = pile[i], z = EXIT[1] / S;
                gold.setInstanceTransform(i, t ? matrix(EXIT[0] + Math.sin(a) * r, 0.1 + 1.05 * (1 - r / 1.45) * (i / COINS) + 5 * (1 - t) * (1 - t), z + Math.cos(a) * r, spin + (1 - t) * 9, 0.42, 0.42, 0.42, 0.6 * (c - 0.3) + (1 - t) * 5) : NONE);
                // (Each a little darker or lighter than the next, and now and then one glints.)
                const k = 0.42 + 0.4 * c; gold.setInstanceColor(i, [k, k * 0.93, k * 0.8, 0.3 * (1 - t) + 4 * Math.max(0, Math.sin(clock * 1.3 + spin * 5) - 0.93)]);
            }
            const lies = heap || Math.min(COINS, state.coins.length);
            for (let i = lies; i < (gold.used || 0); i++) gold.setInstanceTransform(i, NONE);
            gold.used = lies;
            for (const id of born.keys()) if (!lying.has(id)) born.delete(id);

            // The warden looks at what it is after, lifts its hammer as the beat comes near, and lets it fall.
            const w = state.warden, next = state.strikes.find((s) => !s.done), to = next && (next.locked ? next : foresee(state, next)), dx = w.x - last.x, dy = w.y - last.y, going = Math.hypot(dx, dy) / Math.max(dt, 0.001);
            last.x = w.x; last.y = w.y;
            face = turn(face, to && to.x >= 0 ? Math.atan2(to.x - w.x, (to.y - w.y) / S) : 0, quick * 0.5);
            slam += dt;
            const near = sweep && next && next.locked ? clamp(1 - (LEAD + (next.beat - 1) * BEAT - state.t) / BEAT) : 0, fall = slam < 0.7 ? ease(0, 0.09, slam) * ease(0.7, 0.35, slam) : 0, arm = mix(-1.75 * ease(0.15, 0.9, near) * (slam < 0.35 ? 0 : 1), 0.55, fall) + 0.04 * Math.sin(clock * 1.6);
            const step = Math.min(1, going / 2), high = 0.05 * Math.abs(Math.sin(clock * 8)) * step, sway = 0.07 * Math.sin(clock * 8) * step, c = Math.cos(face), s = Math.sin(face), big = 1.02;
            guard.position = [w.x, high, w.y / S]; guard.rotation = quat(0.16 * fall, face, sway); guard.scale = [big, big * (1 + 0.012 * Math.sin(clock * 2)), big];
            club.position = [w.x + c * 0.43 * big, high + 0.98 * big, w.y / S - s * 0.43 * big]; club.scale = [big, big, big];
            { const a = quat(arm, 0), b = quat(0, face); club.rotation = [b[3] * a[0], b[1] * a[3], -b[1] * a[0], b[3] * a[3]]; }
            stare.position = [w.x + s * 0.7, 1.2, w.y / S + c * 0.7]; stare.intensity = sweep ? 5 + 7 * near : 2.4;
            guard.setShaderUniform('shine', sweep ? 1.1 + near : 0.55);

            const drawn = apart(state.players, me);
            for (const p of state.players) {
                const q = people[p.i]; q.node.visible = p.on; q.sack.visible = p.on && p.haul > 0;
                if (!p.on) { q.seen = false; continue; }
                if (!q.seen) { q.seen = true; q.x = p.x; q.y = p.y; q.yaw = 0; }
                const vx = p.x - q.x, vy = (p.y - q.y) / S, fast = Math.hypot(vx, vy) / Math.max(dt, 0.001);
                q.x = p.x; q.y = p.y;
                q.yaw = turn(q.yaw, fast > 0.3 ? Math.atan2(vx, vy) : sweep ? q.yaw : 0, quick);
                q.hop += (Math.min(1, fast / 3) - q.hop) * quick; q.big += (0.5 + Math.min(1, Math.sqrt(p.haul) / 17) - q.big) * quick * 0.4;
                const up = 0.14 * Math.abs(Math.sin(clock * 13 + p.i)) * q.hop, dizzy = p.stun ? 0.5 * Math.sin(clock * 12) : 0, k = 1.4, yaw = q.yaw + (p.stun ? clock * 7 : 0), x = drawn[p.i].x, z = drawn[p.i].y / S;
                q.node.position = [x, up, z]; q.node.rotation = quat(0.2 * q.hop, yaw, dizzy + 0.09 * Math.sin(clock * 13 + p.i) * q.hop); q.node.scale = [k, k * (1 + 0.015 * Math.sin(clock * 2.1 + p.i)), k];
                q.sack.position = [x - Math.sin(yaw) * 0.22, up + 0.7, z - Math.cos(yaw) * 0.22]; q.sack.rotation = quat(0.12 * Math.sin(clock * 13) * q.hop, yaw); q.sack.scale = [q.big, q.big, q.big];
            }

            // The bank's hatch shines for whoever banks, and the vault's gold springs out of it. The lock's wheel turns with the gold; then the door swings.
            const banking = state.phase === QUIET && state.players.some((p) => p.on && p.banking); open = Math.max(state.flood ? 1 : state.hoard ? 0.12 : banking ? 0.35 : 0, open - dt * 0.7);
            if (state.flood > 40 && frames % 9 === 0) burst(EXIT[0], EXIT[1], 9, [1, 0.75, 0.2], 3, 0.2);
            glory.intensity = 26 * open; bank.setShaderUniform('own', open * 0.5);
            const { got, need, open: free } = state.lock, d = lay.door, r = d.r / u;
            ajar += ((free ? 1 : 0) - ajar) * (1 - Math.exp(-dt * 2.4)); turned += (Math.min(1, got / need) * TAU * 1.5 - turned) * quick * 0.3;
            const swing = -1.9 * ease(0, 1, ajar), at = spot(d.x, d.y, 2.2), out = [1 - Math.cos(swing), -Math.sin(swing)], tilt = quat(-SLANT, 0), hung = [at[0] - r * out[0], at[1] + r * out[1] * S, at[2] + r * out[1] * K];
            const hang = (roll) => { const b = quat(0, swing, 0), z = Math.sin(roll / 2), q = Math.cos(roll / 2), e = [b[1] * z, b[1] * q, b[3] * z, b[3] * q], [m, , , n] = tilt; return [n * e[0] + m * e[3], n * e[1] - m * e[2], n * e[2] + m * e[1], n * e[3] - m * e[0]]; };
            vault.position = helm.position = hung; vault.rotation = hang(0); helm.rotation = hang(-turned); vault.scale = helm.scale = [r, r, r];
            { const [x, y, z] = spot(d.x, d.y, 2.2); lamp.position = [x - 0.6, y + 1.9, z + 1.1]; }
            behind.position = spot(d.x, d.y, 1.8); behind.rotation = quat(Math.PI / 2 - SLANT, 0); behind.scale = [r * 1.7, 0.1, r * 1.7]; behind.visible = ajar > 0.03;

            light = Math.max(0, light - dt * 3.2); flash.intensity = 40 * light;
            for (let i = 0; i < SPARKS; i++) {
                const o = sparks[i];
                if (!o) { if (i < (swarm.used || 0)) swarm.setInstanceTransform(i, NONE); continue; }
                o.t += dt; o.vy -= dt * 9; o.x += o.vx * dt; o.z += o.vz * dt; o.y += o.vy * dt; if (o.y < 0.05) { o.y = 0.05; o.vy *= -0.4; }
                swarm.setInstanceTransform(i, matrix(o.x, o.y, o.z, 0, o.big * Math.max(0.001, 1 - o.t / o.long))); swarm.setInstanceColor(i, [...o.tint, 1.6]);
            }
            swarm.used = sparks.length;
            for (let i = sparks.length - 1; i >= 0; i--) if (sparks[i].t >= sparks[i].long) sparks.splice(i, 1);
        },
    };
}
