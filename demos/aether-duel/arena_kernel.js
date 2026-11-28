// arena_kernel.js — Full-Bleed 3D Perspective Obsidian Arena & Holographic Neural Overlay (.bk).

import {
    ARENA_W, ARENA_H, GOAL_HALF_H, CORNER_R, DRONE_R, DISC_R,
    THREAT_GRID, THREAT_CELLS, TRAIL_LEN, getArenaObstacles,
} from "/app/sim.js";

const ARENA_BK = `
fn hash21(p: vec2<f32>) -> f32 {
    return fract(sin(dot(p, vec2<f32>(127.1, 311.7))) * 43758.5453);
}

fn sd_segment(p: vec2<f32>, a: vec2<f32>, b: vec2<f32>) -> f32 {
    let pa = p - a;
    let ba = b - a;
    let denom = max(1e-6, dot(ba, ba));
    let h = clamp(dot(pa, ba) / denom, 0.0, 1.0);
    return length(pa - ba * h);
}

fn sd_rounded_stadium(p: vec2<f32>, hw: f32, hh: f32, r: f32) -> f32 {
    let q = abs(p) - vec2<f32>(hw - r, hh - r);
    return length(max(q, vec2<f32>(0.0, 0.0))) + min(max(q.x, q.y), 0.0) - r;
}

fn sample_threat(threat: read_store<f32, 1>, wx: f32, wy: f32) -> vec2<f32> {
    let fx = clamp((wx / 16.0 * 0.5 + 0.5) * 32.0 - 0.5, 0.0, 30.999);
    let fy = clamp((wy / 10.0 * 0.5 + 0.5) * 32.0 - 0.5, 0.0, 30.999);
    let x0 = fx as i32;
    let y0 = fy as i32;
    let tx = fx - (x0 as f32);
    let ty = fy - (y0 as f32);
    let S = 1024;
    var s0 = 0.0;
    var s1 = 0.0;
    for (var dy = 0; dy <= 1; dy = dy + 1) {
        var wyw = ty;
        if dy == 0 { wyw = 1.0 - ty; }
        let cy = min(31, y0 + dy);
        for (var dx = 0; dx <= 1; dx = dx + 1) {
            var wxw = tx;
            if dx == 0 { wxw = 1.0 - tx; }
            let cx = min(31, x0 + dx);
            let w = wxw * wyw;
            let idx = cy * 32 + cx;
            s0 += threat[idx] * w;
            s1 += threat[S + idx] * w;
        }
    }
    return vec2<f32>(s0, s1);
}

fn aces(x: vec3<f32>) -> vec3<f32> {
    let a = 2.51;
    let b = 0.03;
    let c = 2.43;
    let d = 0.59;
    let e = 0.14;
    return clamp((x * (x * a + vec3<f32>(b, b, b))) / (x * (x * c + vec3<f32>(d, d, d)) + vec3<f32>(e, e, e)), vec3<f32>(0.0, 0.0, 0.0), vec3<f32>(1.0, 1.0, 1.0));
}

@kernel @grid(2)
fn k_render_arena(
    g: grid<2>,
    params: read_store<f32, 1>,
    drones: read_store<f32, 1>,
    trail: read_store<f32, 1>,
    predArc: read_store<f32, 1>,
    obstacles: read_store<f32, 1>,
    threat: read_store<f32, 1>,
    outPx: write_store<u32, 2>
) {
    let px = g.x() as i32;
    let py = g.y() as i32;
    let outW = params[0] as i32;
    let outH = params[1] as i32;
    if px >= outW || py >= outH {
        return;
    }

    let u = ((px as f32) + 0.5) / (outW as f32);
    let v = ((py as f32) + 0.5) / (outH as f32);
    let aspect = (outW as f32) / max(1.0, outH as f32);

    // 3D Broadcast perspective camera framing the entire 32x20 stadium cleanly above bottom dock
    let ro = vec3<f32>(0.0, 27.5, 19.5);
    let target = vec3<f32>(0.0, 0.0, 1.25);
    let fwd = normalize(target - ro);
    let right = normalize(cross(fwd, vec3<f32>(0.0, 1.0, 0.0)));
    let up = cross(right, fwd);
    let tanHalfY = 0.36;
    let ndcX = (u * 2.0 - 1.0) * aspect * tanHalfY;
    let ndcY = (1.0 - v * 2.0) * tanHalfY;
    let rd = normalize(fwd + right * ndcX + up * ndcY);

    let arenaId = params[2] as i32;
    let showVision = params[3] as i32;
    let discPos = vec2<f32>(params[4], params[5]);
    let discVel = vec2<f32>(params[6], params[7]);
    let wellPos = vec2<f32>(params[8], params[9]);
    let goalFlash = params[10];
    let lastScorer = params[11];
    let coopActive = params[12] as i32;
    let obsCount = params[13] as i32;
    let timeSec = params[14];

    // Background studio slate gradient
    var hdr = vec3<f32>(0.018, 0.022, 0.036) * (1.15 - v * 0.45);
    var bestT = 1e6;

    // 1. Arena Floor (y = 0)
    if rd.y < -1e-4 {
        let tF = -ro.y / rd.y;
        let hit = ro + rd * tF;
        let ax = hit.x;
        let ay = -hit.z;
        let p2 = vec2<f32>(ax, ay);
        let sdStd = sd_rounded_stadium(p2, 16.0, 10.0, 2.6);

        if sdStd <= 0.85 {
            bestT = tF;
            let inside = 1.0 - smoothstep(-0.08, 0.08, sdStd);
            let outerDeck = smoothstep(0.85, 0.05, sdStd) * (1.0 - inside);

            // Base obsidian brushed slate + architectural tile grid
            let gx = abs(fract(ax * 0.25 + 0.5) - 0.5);
            let gy = abs(fract(ay * 0.25 + 0.5) - 0.5);
            let gridLine = (1.0 - smoothstep(0.0, 0.028, min(gx, gy))) * 0.45;
            var floorCol = vec3<f32>(0.042, 0.052, 0.082) + vec3<f32>(0.025, 0.035, 0.058) * gridLine;
            floorCol *= (1.0 + 0.22 * exp(-length(p2) * 0.06));

            // Center circle, midfield line, goal creases
            let midLine = 1.0 - smoothstep(0.0, 0.075, abs(ax));
            let cRing = 1.0 - smoothstep(0.0, 0.085, abs(length(p2) - 3.6));
            let leftCrease = 1.0 - smoothstep(0.0, 0.09, abs(length(p2 - vec2<f32>(-16.0, 0.0)) - 4.2));
            let rightCrease = 1.0 - smoothstep(0.0, 0.09, abs(length(p2 - vec2<f32>(16.0, 0.0)) - 4.2));
            floorCol += vec3<f32>(0.14, 0.20, 0.30) * max(midLine, cRing);
            floorCol += vec3<f32>(0.10, 0.65, 0.88) * leftCrease * 0.9;
            floorCol += vec3<f32>(0.95, 0.55, 0.12) * rightCrease * 0.9;

            // Tactical Vision: the value-field network's map (x: where the disc favours Cyan, y: Amber)
            if showVision == 1 && sdStd < 0.0 {
                let tv = sample_threat(threat, ax, ay);
                let atk = max(0.0, tv.x);
                let def = max(0.0, tv.y);
                let contourA = pow(atk, 1.35) * (0.36 + 0.28 * smoothstep(0.22, 0.40, fract(atk * 4.0)));
                let contourD = pow(def, 1.30) * (0.34 + 0.28 * smoothstep(0.22, 0.40, fract(def * 4.0)));
                floorCol += vec3<f32>(0.08, 0.74, 0.98) * contourA * 0.42;
                floorCol += vec3<f32>(0.98, 0.48, 0.14) * contourD * 0.36;
            }

            // Gravity well vortex (Arena 2)
            if arenaId == 2 {
                let wd = length(p2 - wellPos);
                let wang = atan2(p2.y - wellPos.y, p2.x - wellPos.x);
                let rings = 0.5 + 0.5 * sin(wd * 3.6 - timeSec * 4.5 + wang * 2.0);
                let coreGlow = exp(-wd * 0.55);
                floorCol += vec3<f32>(0.55, 0.28, 0.98) * (coreGlow * 0.85 + rings * exp(-wd * 0.25) * 0.32);
            }

            // Disc trail ribbon
            var minTr = 1e5;
            var trGlow = 0.0;
            for (var ti = 0; ti < 18; ti = ti + 1) {
                let pA = vec2<f32>(trail[ti * 2 + 0], trail[ti * 2 + 1]);
                let pB = vec2<f32>(trail[(ti + 1) * 2 + 0], trail[(ti + 1) * 2 + 1]);
                let seg = sd_segment(p2, pA, pB);
                let w = 1.0 - (ti as f32) / 18.0;
                if seg < 0.28 * w {
                    trGlow = max(trGlow, w * (1.0 - seg / max(0.02, 0.28 * w)));
                }
                minTr = min(minTr, seg);
            }
            floorCol += vec3<f32>(0.95, 0.42, 0.98) * trGlow * 0.85;

            // The disc's own path ahead (tactics.js discPath), dashed
            if showVision == 1 {
                var predGlow = 0.0;
                for (var pi = 0; pi < 11; pi = pi + 1) {
                    let qA = vec2<f32>(predArc[pi * 2 + 0], predArc[pi * 2 + 1]);
                    let qB = vec2<f32>(predArc[(pi + 1) * 2 + 0], predArc[(pi + 1) * 2 + 1]);
                    let seg = sd_segment(p2, qA, qB);
                    let dash = smoothstep(0.0, 0.2, sin((pi as f32) * 2.2 - timeSec * 7.0) * 0.5 + 0.55);
                    predGlow = max(predGlow, exp(-seg * 7.5) * dash * (1.0 - (pi as f32) * 0.065));
                }
                floorCol += vec3<f32>(0.32, 0.96, 1.0) * predGlow * 1.15;
            }

            // Dynamic floor pool lighting from disc & drones
            let dDisc = length(p2 - discPos);
            floorCol += vec3<f32>(0.95, 0.55, 1.0) * exp(-dDisc * 0.65) * 0.55;
            floorCol *= smoothstep(0.18, 0.65, dDisc);

            for (var di = 0; di < 6; di = di + 1) {
                let dp = vec2<f32>(drones[di * 8 + 0], drones[di * 8 + 1]);
                let dl = length(p2 - dp);
                let sh = smoothstep(0.55, 1.15, dl);
                floorCol *= (0.42 + 0.58 * sh);
                var teamCol = vec3<f32>(0.12, 0.82, 0.98);
                if di >= 3 { teamCol = vec3<f32>(0.98, 0.60, 0.14); }
                floorCol += teamCol * exp(-dl * 0.85) * 0.34;
            }

            // Rim stadium glass boundary edge
            let rimWall = exp(-abs(sdStd) * 7.5);
            var rimCol = vec3<f32>(0.24, 0.52, 0.85);
            if ax < -14.2 && abs(ay) < 3.6 { rimCol = vec3<f32>(0.18, 0.92, 1.0) * 1.9; }
            if ax > 14.2 && abs(ay) < 3.6 { rimCol = vec3<f32>(1.0, 0.62, 0.18) * 1.9; }
            if goalFlash > 0.01 {
                if lastScorer > 0.0 { rimCol += vec3<f32>(0.2, 0.9, 1.0) * goalFlash * 1.5; }
                else { rimCol += vec3<f32>(1.0, 0.6, 0.15) * goalFlash * 1.5; }
            }

            hdr = floorCol * inside + rimCol * rimWall * 1.1 + vec3<f32>(0.024, 0.030, 0.048) * outerDeck;
        }
    }

    // 2. Analytic 3D Cylindrical Prism Bumpers (height = 1.25)
    for (var oi = 0; oi < 4; oi = oi + 1) {
        if oi >= obsCount { break; }
        let ox = obstacles[oi * 3 + 0];
        let oz = -obstacles[oi * 3 + 1];
        let orad = obstacles[oi * 3 + 2];
        let oc = vec2<f32>(ro.x - ox, ro.z - oz);
        let rdxz = vec2<f32>(rd.x, rd.z);
        let a = dot(rdxz, rdxz);
        if a > 1e-6 {
            let b = dot(oc, rdxz);
            let c = dot(oc, oc) - orad * orad;
            let disc = b * b - a * c;
            if disc > 0.0 {
                let tCyl = (-b - sqrt(disc)) / a;
                let hp = ro + rd * tCyl;
                if tCyl > 0.01 && tCyl < bestT && hp.y >= 0.0 && hp.y <= 1.25 {
                    bestT = tCyl;
                    let n = normalize(vec3<f32>(hp.x - ox, 0.0, hp.z - oz));
                    let ndl = max(0.0, dot(n, normalize(vec3<f32>(0.35, 0.85, 0.40))));
                    let fres = pow(1.0 - max(0.0, dot(n, -rd)), 2.5);
                    hdr = vec3<f32>(0.10, 0.16, 0.28) * (0.35 + ndl) + vec3<f32>(0.35, 0.78, 1.0) * (fres * 0.95 + smoothstep(1.05, 1.25, hp.y) * 0.7);
                }
            }
        }
        // Top cap
        if rd.y < -1e-4 {
            let tCap = (1.25 - ro.y) / rd.y;
            if tCap > 0.01 && tCap < bestT {
                let hp = ro + rd * tCap;
                let ld = length(vec2<f32>(hp.x - ox, hp.z - oz));
                if ld <= orad {
                    bestT = tCap;
                    let edge = smoothstep(orad - 0.14, orad, ld);
                    hdr = vec3<f32>(0.12, 0.19, 0.30) + vec3<f32>(0.38, 0.82, 1.0) * edge * 1.1;
                }
            }
        }
    }

    // 3. Analytic 3D Hovering Saucer-Drones (y_center = 0.55)
    for (var di = 0; di < 6; di = di + 1) {
        let b = di * 8;
        let dx = drones[b + 0];
        let dz = -drones[b + 1];
        let aimX = drones[b + 2];
        let aimZ = -drones[b + 3];
        let axV = drones[b + 4];
        let azV = -drones[b + 5];
        let kickCd = drones[b + 6];

        // Ellipsoid saucer intersection around (dx, 0.55, dz), radius 0.74 XZ, 0.32 Y
        let sc = vec3<f32>(1.0 / 0.74, 1.0 / 0.32, 1.0 / 0.74);
        let roS = (ro - vec3<f32>(dx, 0.55, dz)) * sc;
        let rdS = rd * sc;
        let A = dot(rdS, rdS);
        let B = dot(roS, rdS);
        let C = dot(roS, roS) - 1.0;
        let disc = B * B - A * C;
        if disc > 0.0 {
            let tD = (-B - sqrt(disc)) / A;
            if tD > 0.01 && tD < bestT {
                bestT = tD;
                let hp = ro + rd * tD;
                let n = normalize((hp - vec3<f32>(dx, 0.55, dz)) * sc * sc);
                let lDir = normalize(vec3<f32>(0.25, 0.88, 0.38));
                let diff = max(0.12, dot(n, lDir));
                let hVec = normalize(lDir - rd);
                let spec = pow(max(0.0, dot(n, hVec)), 28.0);

                var baseCol = vec3<f32>(0.08, 0.78, 0.96);
                if di >= 3 { baseCol = vec3<f32>(0.98, 0.54, 0.10); }
                if di == 0 && coopActive == 1 { baseCol = vec3<f32>(0.25, 1.0, 0.65); }

                let locXZ = vec2<f32>(hp.x - dx, hp.z - dz);
                let aimAlign = dot(normalize(locXZ + vec2<f32>(1e-4, 1e-4)), normalize(vec2<f32>(aimX, aimZ)));
                let nose = smoothstep(0.68, 0.92, aimAlign) * smoothstep(0.25, 0.65, length(locXZ));
                let ring = smoothstep(0.42, 0.56, length(locXZ)) * (1.0 - smoothstep(0.58, 0.72, length(locXZ)));

                hdr = vec3<f32>(0.10, 0.13, 0.18) * diff + vec3<f32>(0.9, 0.95, 1.0) * spec * 0.85
                    + baseCol * (ring * 1.5 + nose * 2.2 + kickCd * 1.4);
            }
        }
        // Subtle exhaust plume behind thruster
        if abs(axV) + abs(azV) > 0.1 && rd.y < -1e-4 {
            let tP = (0.48 - ro.y) / rd.y;
            if tP > 0.01 && tP < bestT {
                let hp = ro + rd * tP;
                let tailP = vec2<f32>(dx - axV * 0.95, dz - azV * 0.95);
                let td = length(vec2<f32>(hp.x, hp.z) - tailP);
                if td < 0.45 {
                    var pCol = vec3<f32>(0.2, 0.9, 1.0);
                    if di >= 3 { pCol = vec3<f32>(1.0, 0.65, 0.2); }
                    hdr += pCol * exp(-td * 5.2) * 1.25;
                }
            }
        }
    }

    // 4. Blazing 3D Plasma Disc Sphere (center = (discPos.x, 0.46, -discPos.y), radius = 0.44)
    let discC = vec3<f32>(discPos.x, 0.46, -discPos.y);
    let ocB = ro - discC;
    let bB = dot(ocB, rd);
    let cB = dot(ocB, ocB) - 0.44 * 0.44;
    let discB = bB * bB - cB;
    if discB > 0.0 {
        let tB = -bB - sqrt(discB);
        if tB > 0.01 && tB < bestT {
            bestT = tB;
            let hp = ro + rd * tB;
            let n = normalize(hp - discC);
            let ndl = max(0.15, dot(n, normalize(vec3<f32>(0.3, 0.85, 0.4))));
            let fres = pow(1.0 - max(0.0, dot(n, -rd)), 1.8);
            hdr = vec3<f32>(0.95, 0.88, 1.15) * ndl + vec3<f32>(1.0, 0.38, 0.95) * fres * 1.9 + vec3<f32>(0.35, 0.95, 1.0) * fres * 0.6;
        }
    }

    let tm = pow(aces(hdr * 0.95), vec3<f32>(0.4545, 0.4545, 0.4545));
    let dith = (hash21(vec2<f32>(px as f32, py as f32)) - 0.5) * 0.004;
    let rOut = (clamp(tm.x + dith, 0.0, 1.0) * 255.0) as u32;
    let gOut = (clamp(tm.y + dith, 0.0, 1.0) * 255.0) as u32;
    let bOut = (clamp(tm.z + dith, 0.0, 1.0) * 255.0) as u32;
    outPx[px, py] = rOut | (gOut << 8u) | (bOut << 16u) | (255u << 24u);
}
`;

function norm3(v) {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
}

function cross3(a, b) {
    return [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ];
}

export function screenToArena(u, v, aspect) {
    const ro = [0.0, 27.5, 19.5];
    const target = [0.0, 0.0, 1.25];
    const fwd = norm3([target[0] - ro[0], target[1] - ro[1], target[2] - ro[2]]);
    const right = norm3(cross3(fwd, [0, 1, 0]));
    const up = cross3(right, fwd);
    const tanHalfY = 0.36;
    const ndcX = (u * 2.0 - 1.0) * aspect * tanHalfY;
    const ndcY = (1.0 - v * 2.0) * tanHalfY;
    const rd = norm3([
        fwd[0] + right[0] * ndcX + up[0] * ndcY,
        fwd[1] + right[1] * ndcX + up[1] * ndcY,
        fwd[2] + right[2] * ndcX + up[2] * ndcY,
    ]);
    if (rd[1] >= -1e-4) return { x: 0, y: 0 };
    const t = -ro[1] / rd[1];
    return {
        x: Math.max(-ARENA_W, Math.min(ARENA_W, ro[0] + rd[0] * t)),
        y: Math.max(-ARENA_H, Math.min(ARENA_H, -(ro[2] + rd[2] * t))),
    };
}

export class AetherArenaRenderer {
    constructor() {
        this.mod = bro.kernel.compile(ARENA_BK, { file: 'aether_arena.bk' });
        this.kRender = this.mod.kernel('k_render_arena');

        this.paramsHost = new Float32Array(16);
        this.dronesHost = new Float32Array(6 * 8);
        this.trailHost = new Float32Array(TRAIL_LEN * 2);
        this.predHost = new Float32Array(24);
        this.obsHost = new Float32Array(16);
        this.threatHost = new Float32Array(2 * THREAT_CELLS);

        this.paramsBuf = bro.kernel.createBuffer(16 * 4);
        this.dronesBuf = bro.kernel.createBuffer(6 * 8 * 4);
        this.trailBuf = bro.kernel.createBuffer(TRAIL_LEN * 2 * 4);
        this.predBuf = bro.kernel.createBuffer(24 * 4);
        this.obsBuf = bro.kernel.createBuffer(16 * 4);
        this.threatBuf = bro.kernel.createBuffer(2 * THREAT_CELLS * 4);

        this.outPxBuf = null;
        this.outW = 0;
        this.outH = 0;
    }

    ensureOutput(w, h) {
        if (!this.outPxBuf || this.outW !== w || this.outH !== h) {
            this.outPxBuf = bro.kernel.createBuffer(w * h * 4);
            this.outW = w;
            this.outH = h;
        }
    }

    render(canvas, ctx, state, ballPred16, threatMap, timeSec) {
        const w = canvas.width;
        const h = canvas.height;
        this.ensureOutput(w, h);

        const obs = getArenaObstacles(state.arenaId);
        this.paramsHost[0] = w;
        this.paramsHost[1] = h;
        this.paramsHost[2] = state.arenaId;
        this.paramsHost[3] = state.showVision ? 1 : 0;
        this.paramsHost[4] = state.disc.x;
        this.paramsHost[5] = state.disc.y;
        this.paramsHost[6] = state.disc.vx;
        this.paramsHost[7] = state.disc.vy;
        this.paramsHost[8] = state.wellX;
        this.paramsHost[9] = state.wellY;
        this.paramsHost[10] = state.goalFlash;
        this.paramsHost[11] = state.lastScorer;
        this.paramsHost[12] = state.mode === 'coop' ? 1 : 0;
        this.paramsHost[13] = obs.length;
        this.paramsHost[14] = timeSec;
        this.paramsBuf.write(this.paramsHost);

        for (let i = 0; i < 6; i++) {
            const d = state.drones[i];
            const b = i * 8;
            this.dronesHost[b + 0] = d.x;
            this.dronesHost[b + 1] = d.y;
            this.dronesHost[b + 2] = d.aimX;
            this.dronesHost[b + 3] = d.aimY;
            this.dronesHost[b + 4] = d.axVis;
            this.dronesHost[b + 5] = d.ayVis;
            this.dronesHost[b + 6] = Math.min(1.0, d.kickCd * 2.5);
            this.dronesHost[b + 7] = d.energy;
        }
        this.dronesBuf.write(this.dronesHost);

        for (let i = 0; i < TRAIL_LEN; i++) {
            const pt = state.trail[i] || state.disc;
            this.trailHost[i * 2 + 0] = pt.x;
            this.trailHost[i * 2 + 1] = pt.y;
        }
        this.trailBuf.write(this.trailHost);

        // A 12-point curve from the disc through four points of its path ahead (main.js predArc)
        if (ballPred16) {
            const pts = [
                [state.disc.x, state.disc.y],
                [ballPred16[0] * ARENA_W, ballPred16[1] * ARENA_H],
                [ballPred16[4] * ARENA_W, ballPred16[5] * ARENA_H],
                [ballPred16[8] * ARENA_W, ballPred16[9] * ARENA_H],
                [ballPred16[12] * ARENA_W, ballPred16[13] * ARENA_H],
            ];
            for (let k = 0; k < 12; k++) {
                const u = (k / 11) * 4;
                const seg = Math.min(3, Math.floor(u));
                const frac = u - seg;
                this.predHost[k * 2 + 0] = pts[seg][0] * (1 - frac) + pts[seg + 1][0] * frac;
                this.predHost[k * 2 + 1] = pts[seg][1] * (1 - frac) + pts[seg + 1][1] * frac;
            }
        }
        this.predBuf.write(this.predHost);

        for (let i = 0; i < 4; i++) {
            const o = obs[i];
            this.obsHost[i * 3 + 0] = o ? o.x : 0;
            this.obsHost[i * 3 + 1] = o ? o.y : 0;
            this.obsHost[i * 3 + 2] = o ? o.r : 0.01;
        }
        this.obsBuf.write(this.obsHost);

        if (threatMap) {
            this.threatHost.set(threatMap);
            this.threatBuf.write(this.threatHost);
        }

        this.kRender.dispatch([w, h], this.paramsBuf, this.dronesBuf, this.trailBuf, this.predBuf, this.obsBuf, this.threatBuf, this.outPxBuf);
        ctx.present(this.outPxBuf);
    }

    readOutputRgba(out = new Uint8Array(this.outW * this.outH * 4)) {
        if (!this.outPxBuf) return out;
        this.outPxBuf.read(out);
        return out;
    }
}
