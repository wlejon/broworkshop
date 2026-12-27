// wallstage.js — the wall in depth, behind the wall's page (wallview.js): a second place in the shore's scene, far to the side of it. Stone, the sea
// standing behind, before each stretch a wave as high as it is heavy, and the lamps on top. Places are those of the page, 1600 by 900.
import { H, W } from './shore.js';
import { LAMPS } from './rules.js';
import { STRETCHES, weakest } from './wall.js';
import { clamp, ease, limb, melt, mix, noise, shape } from '/lib/together/forms.js';

export const ASIDE = 90;
const TOP = 246, FOOT = 588, COL = 304, X0 = 40;

/** A wave that has got up and leans over, seen from the land; one wide, its foot at y = 0, falling toward +z. */
const waveShape = () => shape((x, y, z) => {
    const u = clamp(1 - (Math.abs(x) / 1.42) ** 2.6), h = 0.25 + 0.75 * u, lean = 0.34 * u, a = [x, 0, -0.55], b = [x, 0.62 * h, -0.28], c = [x, 0.86 * h, 0.02 + lean * 0.35], d = [x, 0.70 * h, 0.2 + lean * 0.6];
    let v = limb(x, y, z, a, b, 0.42 * h, 0.2 * h); v = melt(v, limb(x, y, z, b, c, 0.2 * h, 0.1 * h), 0.12); v = melt(v, limb(x, y, z, c, d, 0.1 * h, 0.03), 0.06); return Math.max(v + 0.012 * noise(x * 9, y * 3, z * 3), Math.abs(x) - 1.44, -y - 0.05);
}, { from: [-1.5, -0.1, -1.05], to: [1.5, 1.1, 0.6], cell: 0.036, paint: ([x, y, z], n) => { const torn = noise(x * 7, y * 5, z * 5) * 0.5 + noise(x * 19, y * 9, z * 9) * 0.3, foam = clamp(ease(0.02, 0.24, z + torn * 0.16) + ease(0.72, 0.92, y + torn * 0.12)), thin = ease(0.2, 0.8, y); return [mix(mix(0.01, 0.05, thin), 0.8, foam), mix(mix(0.09, 0.32, thin), 0.92, foam), mix(mix(0.15, 0.36, thin), 0.94, foam)]; } });

/** @param {{ scene, spot, sheet, stones, lantern, flame, shine, sandShader, seaShader }} on what the shore has already */
export function createWallStage({ scene, spot, sheet, stones, lampMesh, fire, shine, sandShader, seaShader, grey }) {
    const at = (x, y, h = 0, lift = 0) => { const p = spot(x, y, h, lift); return [p[0] + ASIDE, p[1], p[2]]; }, set = (n, p) => { n.position = p; return n; }, L = -720, R = W + 720;
    // The sea behind, shallow only where it laps at the stone; and the sand in front.
    const sea = set(scene.createMesh({ mesh: sheet(L, R, -520, TOP + 30, true, (x, y) => 0.42 + 0.5 * ease(TOP - 66 + 26 * noise(x * 0.012, 1, 1), TOP + 12, y)), color: [1, 1, 1, 0.99], roughness: 0.1, castsShadow: false }), [ASIDE, 0, 0]); sea.setShader({ module: seaShader, file: 'sea.bk', uniforms: { level: 0.9, stir: 0.5, night: 0 } });
    set(scene.createMesh({ mesh: 'box', scale: [40, 0.1, 9], color: [0.02, 0.09, 0.13], roughness: 0.9 }), [ASIDE, -0.4, at(0, 0)[2] - 2.5]);
    const sand = set(scene.createMesh({ mesh: sheet(L, R, FOOT - 24, H + 420, false, (x, y) => 0.05 * noise(x * 0.004, y * 0.01, 2)), roughness: 0.9 }), [ASIDE, 0, 0]); sand.setShader({ module: sandShader, file: 'sand.bk', uniforms: { level: -0.7, next: -1, night: 0 } });
    const laid = [[], [], []]; let v = 31; const chance = () => { v = v * 48271 % 2147483647; return v / 2147483647; };
    for (let r = 0; r < 9; r++) for (let i = -10; i < 32; i++) { const g = 0.42 + chance() * 0.2, p = at((i + (r % 2) / 2) * 76, TOP + 6 + r * 38, 0, (r ? 0.05 : 0.3) + chance() * 0.03), a = chance() < 0.5 ? 0 : Math.PI, c = Math.cos(a), s = Math.sin(a); laid[chance() * 3 | 0].push(c, 0, s, p[0], 0, 1, 0, p[1], -s, 0, c, p[2], g, g, g, 1); }
    stones.forEach((mesh, i) => scene.createInstancedMesh({ mesh, instances: new Float32Array(laid[i]), roughness: 0.85, vertexColorTint: true }));
    const wave = waveShape(), waves = Array.from({ length: STRETCHES }, () => scene.createMesh({ mesh: wave, roughness: 0.22, position: [0, -60, 0] })), high = Array(STRETCHES).fill(0);
    const drop = shape((x, y, z) => Math.hypot(x, y, z) - 0.05, { from: [-0.07, -0.07, -0.07], to: [0.07, 0.07, 0.07], cell: 0.02, paint: () => [0.85, 0.94, 0.96] }), spray = Array.from({ length: 44 }, (_, i) => ({ x: chance() - 0.5, up: 1.6 + chance() * 3.2, out: 0.3 + chance() * 2.6, size: 0.5 + chance() * 1.3, late: chance() * 0.12, node: scene.createMesh({ mesh: drop, roughness: 0.3, position: [0, -60, 0], castsShadow: false }) }));
    const lamps = Array.from({ length: LAMPS }, (_, i) => { const p = at(80 + i * 160, TOP + 6, 0, 0.5); scene.createMesh({ mesh: lampMesh, position: p, scale: [1.1, 1.1, 1.1], roughness: 0.5 }); return { on: 1, fire: shine(scene.createMesh({ mesh: fire, position: p, castsShadow: false }), 6, 1), light: i % 2 ? scene.createLight({ type: 'point', position: [p[0], p[1] + 0.5, p[2] + 0.2], color: [1, 0.6, 0.25], intensity: 0, range: 4.5 }) : null }; });
    let clock = 0, swum = null;
    /** `dark`: 0 in the evening, 1 at night. */
    return function draw(s, dt, dark) {
        clock += dt; const w = s.wall, last = s.rest && w.last ? w.last.stretch : -1, u = last < 0 ? 0 : 1 - s.rest / 90;
        waves.forEach((n, i) => {
            const q = !w.storm && w.strikes[i], gone = i < w.at && i !== last, want = q?.weight && !gone ? 1.15 + Math.min(1.3, q.weight * 0.018) : 0; high[i] = mix(high[i], want, Math.min(1, dt * 5)); if (high[i] < 0.03) { n.position = [0, -60, 0]; return; }
            // It gets up, comes over the stretch and is spent on it.
            const over = i === last ? ease(0, 0.45, u) : 0, spent = i === last ? ease(0.35, 1, u) : 0, breath = Math.sin(clock * 1.1 + i * 1.3), next = i === Math.max(0, w.at) && last < 0 ? 1 : 0;
            n.position = at(X0 + i * COL + COL / 2 - 4, TOP - 34 + breath * 3 + next * 6 + over * 150 + spent * 170, 0, -0.05 + over * 0.7 - spent * 0.9); n.scale = [1, high[i] * (1 + 0.03 * breath) * (1 - spent * 0.85), high[i] * (0.8 + spent * 0.8)];
        });
        // The last hour: it swims along behind the wall, to where least stands, and throws itself up there.
        if (w.storm && !s.over || w.storm && last >= 0) {
            const i = last >= 0 ? last : weakest(w), to = X0 + i * COL + COL / 2 - 4, was = swum; swum = swum === null ? to : swum + clamp(to - swum, -dt * (last < 0 ? 420 : 2400), dt * (last < 0 ? 420 : 2400)); const up = last < 0 ? 0 : ease(0, 0.4, u) - ease(0.55, 1, u), turn = was === null ? 0 : clamp((swum - was) / Math.max(dt, 0.001) / 420, -1, 1);
            grey.position = at(swum, TOP - 62 + up * 105 + Math.sin(clock * 1.3) * 4, 0, -0.1 + up * 0.75); grey.rotation = [0, Math.sin(turn * 0.55), 0, Math.cos(turn * 0.55)]; grey.scale = [1.45, 1.45, 1.45]; grey.setShaderUniform('shine', 1.2);
        } else if (w.storm && s.over && s.lamps > 0 && swum !== null) {
            // It has had enough: it turns round, sinks, and is gone out to sea.
            const t = (s.frame - s.over) / 60 - 1.5, round = Math.PI * ease(0, 1.6, t), off = Math.max(0, t - 0.8); grey.position = at(swum + off * 24, TOP - 62 - off * 34, 0, -0.1 - off * 0.16 + Math.sin(clock * 1.3) * 0.03); grey.rotation = [0, Math.sin(round / 2), 0, Math.cos(round / 2)];
        } else { swum = null; grey.position = [0, -60, 0]; }
        // Spray, thrown up where it meets the stone, and falling back.
        for (const d of spray) { const t = last < 0 ? -1 : (u - 0.24 - d.late) * 1.5, y = d.up * t - 4.9 * t * t; if (t < 0 || y < -0.3) { d.node.position = [0, -60, 0]; continue; } const p = at(X0 + last * COL + COL / 2 - 4 + d.x * 270, TOP + 20, 0, 0.7 + y); d.node.position = [p[0], p[1], p[2] + d.out * t]; d.node.scale = [d.size, d.size, d.size]; }
        lamps.forEach((l, i) => { l.on = mix(l.on, i < s.lamps ? 1 : 0, Math.min(1, dt * 3)); l.fire.visible = l.on > 0.05; l.fire.scale = [0.85 * l.on, l.on, 0.85 * l.on]; if (l.light) l.light.intensity = l.on * mix(3, 9, dark); });
    };
}
