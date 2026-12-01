// lib/city/growth_view.js — a city's streets drawn on its land as they are
// traced (city_worker.js's progress, or a grown city's streetLines played
// back): lit ribbons a little over the ground, arterials wider and warmer,
// so the network can be watched spreading from the district cores.
//
//   const view = createGrowthView(scene, { height: (x, z) => ground y });
//   view.add({ pts, ends, levels })       a batch (growInWorker's lines)
//   view.play(city.streetLines, ms)       the same, from a grown city, paced
//   view.update(dt)                       each frame (play's pacing, the fade)
//   view.fade(ms) / view.destroy()

const LIFT = 2.5;                       // metres over the ground
const WIDTH = [14, 7];                  // a ribbon's width by level (a pixel or more from a few km)
// Pale and lit by the sun as the ground is (so as bright against it by day as
// at dusk), and lit from within at night (emissive shows only then).
const COLOR = [[1.0, 0.78, 0.42], [0.72, 0.86, 1.0]];
const GLOW = [8, 5];

export function createGrowthView(scene, { height }) {
    const { Mesh } = bro.mesh;
    const nodes = [];
    let playing = null, fading = null, lines = 0;

    function ribbon(pts, ends, levels, level) {
        const P = [], N = [], I = [];
        let a = 0;
        for (let li = 0; li < ends.length; a = ends[li++]) {
            if (levels[li] !== level) continue;
            const b = ends[li], hw = WIDTH[level] * 0.5;
            if (b - a < 2) continue;
            const base = P.length / 3;
            for (let k = a; k < b; k++) {
                const k0 = Math.max(a, k - 1), k1 = Math.min(b - 1, k + 1);
                let tx = pts[2 * k1] - pts[2 * k0], tz = pts[2 * k1 + 1] - pts[2 * k0 + 1];
                const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
                const x = pts[2 * k], z = pts[2 * k + 1], y = height(x, z) + LIFT + level * 0.3;
                P.push(x - tz * hw, y, z + tx * hw, x + tz * hw, y, z - tx * hw);
                N.push(0, 1, 0, 0, 1, 0);
                // (Wound to face up: left, right along the line.)
                if (k + 1 < b) { const v = base + 2 * (k - a); I.push(v, v + 2, v + 1, v + 1, v + 2, v + 3); }
            }
        }
        if (!I.length) return;
        const node = scene.createMesh({
            name: 'city_growth',
            data: new Mesh({ positions: new Float32Array(P), normals: new Float32Array(N), indices: new Uint32Array(I) }),
            color: COLOR[level],
            emissive: GLOW[level],
            emissiveColor: COLOR[level],
            castsShadow: false,
            receivesShadow: false,
        });
        nodes.push({ node, level });
    }

    function add({ pts, ends, levels }) {
        ribbon(pts, ends, levels, 0);
        ribbon(pts, ends, levels, 1);
        lines += ends.length;
    }

    return {
        add,
        get lines() { return lines; },
        /** Lay `streetLines` (generateCity's, in the order traced) over `ms`. */
        play(streetLines, ms) { playing = { all: streetLines, at: 0, t: 0, ms }; },
        get playing() { return playing != null; },
        /** Fade the ribbons out over `ms`, then drop them. */
        fade(ms) { if (!fading) fading = { t: 0, ms }; },
        update(dt) {
            if (playing) {
                playing.t += dt * 1000;
                const want = Math.min(playing.all.length, Math.ceil(playing.all.length * playing.t / playing.ms));
                if (want > playing.at) {
                    const pts = [], ends = [], levels = [];
                    for (const ln of playing.all.slice(playing.at, want)) { for (const v of ln.pts) pts.push(v); ends.push(pts.length / 2); levels.push(ln.level); }
                    add({ pts, ends, levels });
                    playing.at = want;
                }
                if (playing.at >= playing.all.length) playing = null;
            }
            if (fading) {
                fading.t += dt * 1000;
                const k = Math.max(0, 1 - fading.t / fading.ms);
                for (const { node, level } of nodes) node.setMaterial({ emissive: GLOW[level] * k, color: [...COLOR[level], k] });
                if (k === 0) this.destroy();
            }
        },
        destroy() {
            for (const { node } of nodes) node.destroy();
            nodes.length = 0; playing = null; fading = null;
        },
    };
}
