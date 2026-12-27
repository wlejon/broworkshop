// stage.js — the shore in depth: sand with its real height, the sea standing in it as high as the tide, and all who are on it. It reads the state and
// changes nothing. The eye is fixed, tilted and without perspective, and every place is put so that it is seen exactly where the map has it: what is
// written and ringed over the picture (draw.js) fits without being told.
import { H, HIGH, SURGES, W, WALL, groundOf, heightAt, levelAt, partOf, surgeAt, tideOf } from './shore.js';
import { LAMPS, headUp, litAt, onBack } from './rules.js';
import { chest, flame, greyOne, heron, lantern, linear, person, pieceShape, plank, post, seal, stoneBlock } from './figures.js';
import { COLOURS, KINDS } from './draw.js';
import { ASIDE, createWallStage } from './wallstage.js';

const TILT = 56 * Math.PI / 180, S = Math.sin(TILT), C = Math.cos(TILT), RISE = 1.25, STEP = 12, X0 = -720, X1 = W + 720, Y0 = -500, NONE = [0, -60, 0];
const text = async (name) => (await fetch('/app/shaders/' + name + '.bk')).text(), clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t, blend = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
/** Where a place on the map is, `lift` above its ground; `h` the ground's height if known. */
const spot = (x, y, h, lift = 0) => [(x - W / 2) / 100, h * RISE + lift, ((y - H / 2) / 100 + h * RISE * C) / S];
const quatY = (a) => [0, Math.sin(a / 2), 0, Math.cos(a / 2)], times = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]], quatX = (a) => [Math.sin(a / 2), 0, 0, Math.cos(a / 2)];

export async function createStage(canvas) {
    const scene = canvas.getContext('scene'), [sandShader, seaShader, glow] = await Promise.all(['sand', 'sea', 'glow'].map(text));
    scene.setTemporalAA({ sharpness: 0.4 }); scene.setSSAO({ radius: 0.35, intensity: 1.1, bias: 0.004 }); scene.setBloom({ threshold: 1.3, intensity: 0.35, radius: 1.1 });
    const sun = scene.createLight({ type: 'directional', direction: [0.5, -0.62, 0.35], color: [1, 0.8, 0.55], intensity: 3, castsShadow: true });
    const shine = (node, much, flicker = 0) => { node.setShader({ module: glow, file: 'glow.bk', uniforms: { shine: much, flicker, own: 1 } }); return node; };
    let seed = null, sand = null, sea = null, ground = null, clock = 0;

    /** A part of the map as a grid, its heights by `h`; or flat, and only knowing them (its colour), as the sea over them does. */
    function sheet(x0, x1, y0, y1, flat, h) {
        const nx = Math.round((x1 - x0) / STEP) + 1, ny = Math.round((y1 - y0) / STEP) + 1, n = nx * ny, high = new Float32Array(n); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) high[j * nx + i] = h(x0 + i * STEP, y0 + j * STEP);
        const positions = new Float32Array(n * 3), normals = new Float32Array(n * 3), colors = new Float32Array(n * 4), indices = new Uint32Array((nx - 1) * (ny - 1) * 6); let q = 0;
        for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
            const k = j * nx + i, v = high[k], sx = flat ? 0 : (high[j * nx + Math.min(nx - 1, i + 1)] - high[j * nx + Math.max(0, i - 1)]) * RISE / (STEP / 50), sz = flat ? 0 : (high[Math.min(ny - 1, j + 1) * nx + i] - high[Math.max(0, j - 1) * nx + i]) * RISE / (STEP / 50 / S), l = Math.hypot(sx, 1, sz);
            positions.set(spot(x0 + i * STEP, y0 + j * STEP, flat ? 0 : v), k * 3); normals.set([-sx / l, 1 / l, -sz / l], k * 3); colors.set([v, 0, 0, 1], k * 4); if (i < nx - 1 && j < ny - 1) { indices.set([k, k + nx, k + 1, k + 1, k + nx, k + nx + 1], q); q += 6; }
        }
        return new Mesh({ positions, normals, colors, indices });
    }
    /** The floor and the sea over it. */
    function lay(s) {
        seed = s; ground = groundOf(s); if (sand) { scene.destroyNode(sand); scene.destroyNode(sea); } const h = (x, y) => { let v = 0; for (const [a, b] of [[0, 0], [-9, 0], [9, 0], [0, -9], [0, 9]]) v += heightAt(ground, clamp(x + a, 0, W), Math.min(WALL - 1, y + b)); return v / 5 - Math.max(0, -y) * 0.0006; };
        sand = scene.createMesh({ mesh: sheet(X0, X1, Y0, WALL + 24, false, h), roughness: 0.9 }); sand.setShader({ module: sandShader, file: 'sand.bk', uniforms: { level: 0.8, next: -1, night: 0 } });
        sea = scene.createMesh({ mesh: sheet(X0, X1, Y0, WALL + 24, true, h), color: [1, 1, 1, 0.99], roughness: 0.1, castsShadow: false }); sea.setShader({ module: seaShader, file: 'sea.bk', uniforms: { level: 0.8, stir: 0, night: 0 } });
    }

    // --- the wall, in rows of stones, and its lanterns ---------------------------------------------
    const wallTop = spot(0, WALL + 30, 1.2)[1], chance = (() => { let v = 77; return () => { v = v * 48271 % 2147483647; return v / 2147483647; }; })(), stones = [1, 2, 3].map(stoneBlock), laid = [[], [], []];
    for (let r = 0; r < 5; r++) for (let i = -10; i < 32; i++) { const g = 0.75 + chance() * 0.45, p = spot((i + (r % 2) / 2) * 76, WALL + 12 + r * 38, 1.2), a = chance() < 0.5 ? 0 : Math.PI; laid[chance() * 3 | 0].push([a, [p[0], p[1] - 0.24 + chance() * 0.03, p[2]], [g, g, g, 1]]); }
    const row = ([a, p, c]) => { const co = Math.cos(a), si = Math.sin(a); return [co, 0, si, p[0], 0, 1, 0, p[1], -si, 0, co, p[2], ...c]; }; stones.forEach((mesh, i) => scene.createInstancedMesh({ mesh, instances: new Float32Array(laid[i].flatMap(row)), roughness: 0.85, vertexColorTint: true }));
    scene.createMesh({ mesh: 'box', scale: [40, 2.4, 6], position: [0, wallTop - 1.62, spot(0, WALL + 260, 1.2)[2]], color: [0.05, 0.05, 0.055], roughness: 0.95 });
    const lampMesh = lantern(), fire = flame(), lamps = Array.from({ length: LAMPS }, (_, i) => { const p = spot(80 + i * 160, WALL + 14, 1.2); scene.createMesh({ mesh: lampMesh, position: p, scale: [1.25, 1.25, 1.25], roughness: 0.5 }); const light = i % 2 ? null : scene.createLight({ type: 'point', position: [p[0], p[1] + 0.5, p[2]], color: [1, 0.6, 0.25], intensity: 0, range: 4.2 }); return { fire: shine(scene.createMesh({ mesh: fire, position: p, scale: [0.9, 1.1, 0.9], castsShadow: false }), 6, 1), light, on: 1 }; });

    const grey = scene.createMesh({ mesh: greyOne(), position: NONE, roughness: 0.35 }); grey.setShader({ module: glow, file: 'glow.bk', uniforms: { shine: 1, flicker: 0, own: 0 } });
    const drawWall = createWallStage({ scene, spot, sheet, stones, lampMesh, fire, shine, sandShader, seaShader, grey });

    // --- who and what comes and goes ----------------------------------------------------------------
    const meshes = { up: heron(true), down: heron(false), seal: seal(), chest: chest(), post: post(), plank: plank() }, tints = KINDS.map((c) => linear(c)), people = new Map();
    const pool = (make) => { const all = []; let used = 0; return { begin() { used = 0; }, next() { if (used === all.length) all.push(make()); const n = all[used++]; n.visible = true; return n; }, end() { for (let i = used; i < all.length; i++) all[i].visible = false; } }; }, plain = (mesh, o = {}) => () => scene.createMesh({ mesh, roughness: 0.7, ...o });
    const pieces = [0, 1, 2, 3].map((k) => { const mesh = pieceShape(k, tints[k]); return pool(() => { const n = plain(mesh, { roughness: 0.4 })(); n.setShader({ module: glow, file: 'glow.bk', uniforms: { shine: 1.1, flicker: 0, own: 0.45 } }); return n; }); }), herons = [pool(plain(meshes.down)), pool(plain(meshes.up))], seals = pool(plain(meshes.seal, { roughness: 0.25 })), chests = pool(plain(meshes.chest, { roughness: 0.5 })), planks = pool(plain(meshes.plank)), posts = pool(plain(meshes.post)), fires = pool(() => shine(scene.createMesh({ mesh: fire, castsShadow: false }), 7, 1)), pools = [...pieces, ...herons, seals, chests, planks, posts, fires];
    const facing = new Map(), turnTo = (key, a, dt) => { let v = facing.get(key) ?? a; v += Math.atan2(Math.sin(a - v), Math.cos(a - v)) * Math.min(1, dt * 12); facing.set(key, v); return v; }, FACE = quatX(Math.PI / 2 - TILT);

    /** `w`, `h`: the canvas in real pixels; `k` how many of them a map pixel has. */
    let aside = 0;
    function resize(w, h, k) { if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } const r = [0, 30 * S, 30 * C]; scene.setCamera({ mode: 'orthographic', size: h / k / 100, eye: [r[0] + aside, r[1], r[2]], target: [aside, 0, 0], near: 1, far: 70 }); }
    function draw(s, me, dt, shore = false) {
        clock += dt; if (seed !== s.seed) lay(s.seed); const wall = s.phase === 'wall', level = wall ? HIGH : levelAt(s.tide, s.f), t = tideOf(s.tide), part = partOf(s.tide, s.f), back = s.f - t.ebb - t.slack, surge = wall ? 0 : part === 'back' ? surgeAt(s.tide, back) + 1 : part === 'slack' && back > -300 ? 1 : 0, high = (x, y) => heightAt(ground, x, y);
        // Evening goes into night, and the last tide into the first grey of morning.
        const hour = clamp((s.tide - 1 + s.f / 3600) / 6), gold = [1, 0.72, 0.42], moon = [0.5, 0.68, 1], dawn = s.over && s.lamps > 0 && s.wall.storm ? clamp(((s.frame - s.over) / 60 - 1.5) / 4) * 0.55 : 0, dark = (hour < 0.5 ? hour * 2 : 1) - dawn; sun.color = blend(gold, moon, dark); sun.intensity = mix(3.6, 2.1, dark); sun.direction = [mix(0.62, -0.35, dark), mix(-0.5, -0.85, dark), mix(-0.32, -0.3, dark)]; scene.setAmbient({ color: blend([0.40, 0.42, 0.52], [0.13, 0.2, 0.34], dark), intensity: 1 });
        aside = wall && !shore ? ASIDE : 0; if (aside) { drawWall(s, dt, dark); return; }
        sand.setShaderUniform('level', level); sand.setShaderUniform('next', surge ? t.low + (HIGH - t.low) * Math.min(1, surge / SURGES) : -1); sea.setShaderUniform('level', level); sea.setShaderUniform('stir', part === 'back' ? 0.6 : 0.15); sea.position = [0, level * RISE, level * RISE * C / S];
        for (const p of pools) p.begin();
        if (s.grey && part === 'back' && s.grey.y > -70) for (const i of onBack(s.grey)) { const n = pieces[i.kind].next(); n.position = spot(i.x, i.y, Math.max(high(i.x, i.y), level - 0.2), s.grey.up ? 1.15 : s.grey.lie ? 0.85 : 0.5); n.rotation = FACE; }
        for (const i of s.items) { const h = high(i.x, i.y); if (i.chest) { const n = chests.next(); n.position = spot(i.x, i.y, h, -0.04); n.rotation = quatY((i.id % 7 - 3) * 0.16); const v = i.ask ? 1 + 0.05 * Math.sin(clock * 40) : 1; n.scale = [v, v, v]; } else { const n = pieces[i.kind].next(); n.position = spot(i.x, i.y, h, 0.02); n.rotation = FACE; } }
        const bell = !wall && litAt(s); for (const o of s.posts) { const h = high(o.x, o.y), p = spot(o.x, o.y, h, -0.03); posts.next().position = p; if (bell && (o.row !== undefined)) { const lit = s.players[me]?.posts.includes(o.row), f = fires.next(), v = lit ? 1.5 : 0.75; f.position = [p[0] + 0.02, p[1] + 0.62, p[2]]; f.scale = [v, v, v]; } }
        for (const o of s.planks) { const n = planks.next(); n.position = spot(o.x, o.y, Math.max(high(o.x, o.y), level), 0.02); n.rotation = [0, 0, 0, 1]; n.scale = [1, 1, 1 / S]; }
        // What is left of a ship: its ribs, leaning out to either side, and the keel between them.
        if (s.wreck && !wall) for (let i = 0; i < 9; i++) { const n = planks.next(), a = i < 8 ? (i % 2 ? 0.45 : -0.45) + (i * 7 % 5 - 2) * 0.06 : 0, x = s.wreck.x + ((i >> 1) - 1.5) * 52, y = s.wreck.y + (i < 8 ? (i % 2 ? 26 : -26) : 0), up = Math.PI / 2 + a; n.position = spot(i < 8 ? x : s.wreck.x, y, high(s.wreck.x, s.wreck.y), i < 8 ? 0.22 : 0.05); n.rotation = i < 8 ? [Math.sin(up / 2), 0, 0, Math.cos(up / 2)] : [0, Math.SQRT1_2, 0, Math.SQRT1_2]; n.scale = i < 8 ? [0.4, 1.4, 0.85 - (i >> 1) % 3 * 0.12] : [0.7, 1.6, 1.9]; }
        s.herons.forEach((o, i) => { const h = high(o.x, o.y); if (level - h > 0.1) return; const up = o.aim || headUp(o), n = herons[up ? 1 : 0].next(), to = o.aim ? Math.atan2(-(o.aim.y - o.y), o.aim.x - o.x) : (o.x * 0.013) % 6, a = turnTo('h' + i, to, dt), dive = o.aim ? clamp(1 - o.up / 14) : 0; n.position = spot(o.x, o.y, h); n.rotation = quatY(a); n.scale = [1 + dive * 0.25, 1 - dive * 0.4, 1]; });
        s.seals.forEach((o, i) => { const h = high(o.x, o.y); if (level - h > 0.16) return; const n = seals.next(), a = turnTo('s' + i, o.wake || o.run ? -o.dir * Math.PI / 2 : (o.x * 0.02) % 6, dt), hop = o.run ? Math.abs(Math.sin(clock * 13)) * 0.09 : o.wake ? Math.abs(Math.sin(clock * 24)) * 0.03 : 0; n.position = spot(o.x, o.y, h, hop); n.rotation = quatY(a); n.scale = [1.05, 1.05 + 0.02 * Math.sin(clock * 2 + i), 1.05]; });
        const q = s.grey; if (q && part === 'back' && q.y > -70) { const h = Math.max(high(q.x, q.y), level - 0.2), out = q.up || q.lie, lift = q.up ? 0.1 + 0.25 * (1 - q.up / 54) : q.lie ? 0.02 : -0.42 + 0.05 * Math.sin(clock * 2); const p = spot(q.x, q.y, h, lift), was = grey.position, k = was[1] < -20 ? 1 : Math.min(1, dt * 14); grey.position = [0, 1, 2].map((a) => mix(was[a], p[a], k)); const to = out && q.up ? Math.atan2(q.tx - q.x, (q.ty - q.y) / S) : 0; grey.rotation = quatY(turnTo('g', to, dt)); grey.setShaderUniform('shine', q.lie ? 0.05 : 1); } else grey.position = NONE; grey.scale = [1, 1, 1];
        s.players.forEach((p, i) => {
            let o = people.get(i); if (o && o.role !== p.role) { scene.destroyNode(o.node); o = null; } if (!o) { o = { role: p.role, node: scene.createMesh({ mesh: person(p.role, COLOURS[i]), roughness: 0.6 }), x: p.x, y: p.y, step: 0 }; people.set(i, o); } o.node.visible = !!p.here; if (!p.here) return;
            const far = Math.hypot(p.x - o.x, p.y - o.y); o.x = p.x; o.y = p.y; o.step += Math.min(far, 12) * 0.075; const walks = far > 0.3, a = turnTo('p' + i, Math.atan2(p.dx, p.dy), dt), h = high(p.x, p.y); o.node.position = spot(p.x, p.y, Math.max(h, s.planks.some((k) => Math.abs(k.x - p.x) < 34 && Math.abs(k.y - p.y) < 60) ? level : 0), walks ? Math.abs(Math.sin(o.step)) * 0.06 : 0); const lean = p.dash ? 0.4 : walks ? 0.13 : 0, dizzy = p.held ? Math.sin(clock * 16) * 0.2 : 0;
            o.node.rotation = times(quatY(a), times(quatX(lean), [0, 0, Math.sin((walks ? Math.sin(o.step) * 0.09 : 0) + dizzy) / 2, 1])); const b = 1.12 + (p.held ? 0 : 0.012 * Math.sin(clock * 3 + i)); o.node.scale = [1.12, b, 1.12];
        });
        for (const p of pools) p.end(); lamps.forEach((l, i) => { l.on = mix(l.on, i < s.lamps ? 1 : 0, Math.min(1, dt * 3)); l.fire.visible = l.on > 0.05; l.fire.scale = [0.9 * l.on, 1.1 * l.on, 0.9 * l.on]; if (l.light) l.light.intensity = l.on * mix(2, 9, dark); });
    }
    return { scene, resize, draw };
}
