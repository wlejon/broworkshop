// mirror.js — water that shows what stands over it: a picture of the far shore, seen in a harbour, a pond, a puddle.
//
//   import { createMirror } from '/lib/draw/mirror.js';
//   const water = createMirror({ width: 1920, height: 1080, shore: 40, wide: 60, tall: 30 });
//   water.drop({ at: [2, 14], t: 3, strong: 1 });                       // something falls in: rings go out from there
//   water.wake({ from: [-30, 20], to: [30, 22], t: 6, speed: 5 });      // a boat goes by
//   const canvas = water.draw({ t, shows: town, eye: { up: 4, look: -17, lens: 30 }, wind: 0.4 });
//
// Metres: x to the right, z away from us, the eye at [x, up, z]. The far shore is an upright picture at z = `shore`, `wide` by `tall`,
// its foot on the water: `shows` is that picture (a canvas) as it stands, and in the water it is upside down, as things are. What is to be read
// in the water is therefore drawn on its head (`onItsHead()`). `above`, if given, is another picture for what is seen over the water: the two need not agree.
//
// Every place of the water is a small mirror, tilted by the waves there; what it shows is where a look goes that is thrown back from it. So the
// picture is torn as water tears it: up and down much more than across, more near us than by the shore, in lenses with hard edges, and whole again as it calms.
// The same sum is done here for a few places: `seen()` says where a point of the shore is on the screen while the water is still,
// `calm()` how well a word can be read at a time (1 as written, 0 gone), so that a film can know how long a name was there to be read, and `drop()`s can be placed to take it.
const RAD = Math.PI / 180, DROPS = 32, WAKES = 4, WAVES = 12, TAU = 2 * Math.PI;
const dice = (seed) => { let s = (Math.imul(Math.round(seed * 1000) ^ 0x2f6b1c9d, 48271) >>> 0) || 1; const r = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; for (let i = 0; i < 6; i++) r(); return r; };
const V = `#version 300 es
in vec2 p; out vec2 at; void main() { at = p; gl_Position = vec4(p, 0., 1.); }`;
const F = `#version 300 es
precision highp float;
in vec2 at; out vec4 color;
uniform sampler2D shows, above, next; uniform vec3 turn; uniform vec3 eye; uniform vec4 look; uniform vec2 lens, size; uniform vec3 shore; uniform float t, wind, grain;
uniform vec4 drops[${DROPS}], dropB[${DROPS}], wakes[${WAKES}], wakeB[${WAKES}], waves[${WAVES}]; uniform int dropN, wakeN, fine; uniform vec3 deep, veil; uniform vec2 clear;
vec2 tilt(vec2 q) {
    vec2 s = vec2(0.);
    if (wind > 0.) { float patchy = .55 + .45 * sin(q.x * .11 + t * .23 + 1.3 * sin(q.y * .17 - t * .11)) * sin(q.y * .21 + t * .31 + sin(q.x * .07)); for (int i = 0; i < ${WAVES}; i++) { vec4 w = waves[i]; s += w.xy * w.w * cos(dot(w.xy, q) - w.z * t); } s *= wind * patchy; }
    for (int i = 0; i < dropN; i++) { vec4 d = drops[i], e = dropB[i]; float a = t - d.z; if (a <= 0. || a > e.z * 5.) continue; vec2 o = q - d.xy; float r = length(o) + 1e-4, f = r - e.x * a, w = e.y * (1. + .5 * a), l = e.y * (.8 + .22 * a), g = f / w; if (abs(g) > 3.) continue;
        s += o / r * d.w * .045 * exp(-g * g - a / e.z) / sqrt(1. + r / 1.5) * sin(6.2832 * f / l) * min(1., a * 6.); }
    for (int i = 0; i < wakeN; i++) { vec4 d = wakes[i], e = wakeB[i]; float a = t - e.x; if (a <= 0.) continue; vec2 o = q - d.xy; float gone = min(a, e.w) * e.y - dot(o, d.zw), side = dot(o, vec2(-d.w, d.z)), n = abs(side) * .943 - gone * .333 - max(0., a - e.w) * e.y * .333; if (gone < -2.) continue;
        float g = n / (1.1 + .06 * gone); if (abs(g) > 3.) continue; vec2 out1 = vec2(-d.w, d.z) * sign(side) * .943 + d.zw * .333; s += out1 * e.z * .05 * exp(-g * g - gone / 45.) * sin(n * 3.4) * smoothstep(-2., 1., gone); }
    return s;
}
vec3 one(vec2 p) {
    vec3 d = normalize(vec3(p.x * lens.x, p.y * lens.y, 1.)); d = vec3(d.x, d.y * look.x - d.z * look.y, d.y * look.y + d.z * look.x); d = vec3(d.x * look.z + d.z * look.w, d.y, d.z * look.z - d.x * look.w);
    float far = (shore.x - eye.z) / max(d.z, 1e-4); vec3 hit = eye + d * far;
    if (hit.y >= 0.) { vec2 u = vec2((hit.x + shore.y * .5) / shore.y, hit.y / shore.z); return textureLod(above, clamp(u, .001, .999), grain).rgb; }
    float go = -eye.y / d.y; vec2 q = (eye + d * go).xz; vec2 s = tilt(q);
    vec3 n = normalize(vec3(-s.x, 1., -s.y)), r = reflect(d, n); r.y = max(r.y, .002);
    vec3 w = vec3(q.x, 0., q.y) + r * ((shore.x - q.y) / max(r.z, 1e-3)); vec2 u = vec2((w.x + shore.y * .5) / shore.y, w.y / shore.z);
    // Looked at steeply water is more its own colour, and less a mirror.
    float m = mix(clear.y, clear.x, pow(1. - clamp(dot(-d, n), 0., 1.), 2.)); u = clamp(u, .001, .999); vec3 c = turn.z > 0. && length(q - turn.xy) < turn.z ? textureLod(next, u, grain).rgb : textureLod(shows, u, grain).rgb;
    return mix(deep, c, m) + veil * dot(s, s) * 60.;
}
void main() { vec3 c = vec3(0.); int n = fine; for (int i = 0; i < n * n; i++) c += one(at + (vec2(float(i % n), float(i / n)) + .5 - float(n) * .5) / float(n) * 2. / size); color = vec4(c / float(n * n), 1.); }`;

/** Something drawn upside down about a line, to stand upright in the water: `draw(ctx)` as if y were as usual, its foot line at `y`. */
export function onItsHead(ctx, y, draw) { ctx.save(); ctx.translate(0, 2 * y); ctx.scale(1, -1); draw(ctx); ctx.restore(); }

/**
 * Such water. `shore` m to the far picture, `wide` and `tall` its size in metres, `fine` squared looks to a pixel; `deep` the water's own colour (0 to 1 each), `clear` [near, far]:
 * how much of a mirror it is looked at along it and from above; `veil` the light that catches on steep places.
 */
export function createMirror({ width, height, shore = 40, wide = 60, tall = 30, fine = 2, deep = [0.02, 0.04, 0.07], clear = [1, 0.8], veil = [0.05, 0.07, 0.09], seed = 1 }) {
    const rnd = dice(seed), drops = [], wakes = [];
    // A light wind's waves: from half a metre to seven, mostly one way, the long ones slow and the short ones low.
    const waves = Array.from({ length: WAVES }, (_, i) => { const long = 0.5 * 14 ** ((i + 0.6 * rnd()) / WAVES), way = 1.35 + 1.5 * (rnd() - 0.5), k = TAU / long; return [Math.cos(way) * k, Math.sin(way) * k, Math.sqrt(9.81 * k) * 0.6, 0.0105 * long ** 0.75 / k ** 0.25 / WAVES]; });
    const view = ({ x = 0, up = 4, z = 0, look = -15, turn = 0, lens = 30 } = {}) => { const h = Math.tan(lens * RAD / 2); return { eye: [x, up, z], look: [Math.cos(look * RAD), -Math.sin(look * RAD), Math.cos(turn * RAD), Math.sin(turn * RAD)], lens: [h * width / height, h] }; };
    const dropOf = (d) => [d.speed ?? 1.5, d.long ?? 0.55, d.lasts ?? 2.6, 0];
    function tilt(x, z, t, wind) {
        let sx = 0, sz = 0;
        if (wind > 0) { const p = 0.55 + 0.45 * Math.sin(x * 0.11 + t * 0.23 + 1.3 * Math.sin(z * 0.17 - t * 0.11)) * Math.sin(z * 0.21 + t * 0.31 + Math.sin(x * 0.07)); for (const [a, b, w, m] of waves) { const c = m * Math.cos(a * x + b * z - w * t); sx += a * c; sz += b * c; } sx *= wind * p; sz *= wind * p; }
        for (const d of drops) { const [speed, long, lasts] = dropOf(d), a = t - d.t; if (a <= 0 || a > lasts * 5) continue; const ox = x - d.at[0], oz = z - d.at[1], r = Math.hypot(ox, oz) + 1e-4, f = r - speed * a, g = f / (long * (1 + 0.5 * a)); if (Math.abs(g) > 3) continue; const h = (d.strong ?? 1) * 0.045 * Math.exp(-g * g - a / lasts) / Math.sqrt(1 + r / 1.5) * Math.sin(TAU * f / (long * (0.8 + 0.22 * a))) * Math.min(1, a * 6); sx += ox / r * h; sz += oz / r * h; }
        for (const w of wakes) { const a = t - w.t; if (a <= 0) continue; const ox = x - w.from[0], oz = z - w.from[1], gone = Math.min(a, w.lasts) * w.speed - ox * w.way[0] - oz * w.way[1], side = -ox * w.way[1] + oz * w.way[0], n = Math.abs(side) * 0.943 - gone * 0.333 - Math.max(0, a - w.lasts) * w.speed * 0.333, g = n / (1.1 + 0.06 * gone); if (gone < -2 || Math.abs(g) > 3) continue; const u = Math.min(1, Math.max(0, (gone + 2) / 3)), h = w.strong * 0.05 * Math.exp(-g * g - gone / 45) * Math.sin(n * 3.4) * u * u * (3 - 2 * u), s = Math.sign(side); sx += (-w.way[1] * s * 0.943 + w.way[0] * 0.333) * h; sz += (w.way[0] * s * 0.943 + w.way[1] * 0.333) * h; }
        return [sx, sz];
    }
    /** What a place of the screen shows: { x, y } on the far picture in metres, and `water` [x, z] where the look met it (null over the shore line). */
    function shownAt(px, py, { t = 0, eye, wind = 0 } = {}) {
        const v = view(eye), u = (px / width * 2 - 1) * v.lens[0], w = (1 - py / height * 2) * v.lens[1], l = Math.hypot(u, w, 1), [c, s, C, S] = v.look; let [dx, dy, dz] = [u / l, (w * c - s) / l, (w * s + c) / l]; [dx, dz] = [dx * C + dz * S, dz * C - dx * S];
        const far = (shore - v.eye[2]) / Math.max(dz, 1e-4), high = v.eye[1] + dy * far; if (high >= 0) return { x: v.eye[0] + dx * far, y: high, water: null };
        const go = -v.eye[1] / dy, qx = v.eye[0] + dx * go, qz = v.eye[2] + dz * go, [a, b] = tilt(qx, qz, t, wind), nl = Math.hypot(a, 1, b), n = [-a / nl, 1 / nl, -b / nl], k = 2 * (dx * n[0] + dy * n[1] + dz * n[2]), r = [dx - k * n[0], Math.max(0.002, dy - k * n[1]), dz - k * n[2]], e = (shore - qz) / Math.max(r[2], 1e-3);
        return { x: qx + r[0] * e, y: r[1] * e, water: [qx, qz] };
    }
    /** Where a point of the far picture (m) is on the screen: in the water while that is still, or `over` it. */
    const seen = (x, y, { eye, over = false } = {}) => where([x, over ? y : -y, shore], { eye }).slice(0, 2);
    /** Where a place in the world is on the screen, [x, y, how many px a metre is there]: for what is drawn over the water, a boat or a buoy. */
    function where([x, y, z], { eye } = {}) {
        const v = view(eye), [c, s, C, S] = v.look; let [dx, dy, dz] = [x - v.eye[0], y - v.eye[1], z - v.eye[2]]; [dx, dz] = [dx * C - dz * S, dz * C + dx * S];
        const w = dy * c + dz * s, q = dz * c - dy * s; return [(dx / q / v.lens[0] + 1) / 2 * width, (1 - w / q / v.lens[1]) / 2 * height, height / 2 / v.lens[1] / q];
    }
    /** How well what is in a box of the far picture ([left, foot, right, top], m) can be read in the water: 1 as it was drawn, 0 torn past reading. All of it moved alike is still read; it is places moved apart by a part of its height that tear it. */
    function calm(box, { t, eye, wind = 0 }) {
        const [l, f, r, h] = box, tall = Math.abs(h - f), d = []; for (let i = 0; i < 16; i++) for (let j = 0; j < 5; j++) { const x = l + (r - l) * (i + 0.5) / 16, y = f + (h - f) * (j + 0.5) / 5, [px, py] = seen(x, y, { eye }); if (px < 0 || py < 0 || px > width || py > height) { d.push(null); continue; } const q = shownAt(px, py, { t, eye, wind }); d.push([q.x - x, q.y - y]); }
        let sum = 0; d.forEach((q, i) => { if (!q) return; const by = [d[i - 1], d[i + 1], d[i - 5], d[i + 5], d[i - 10], d[i + 10]].filter(Boolean); if (!by.length) return; const e = by.reduce((s, o) => s + Math.hypot(o[0] - q[0], o[1] - q[1]), 0) / by.length / tall; sum += Math.exp(-((e / 0.14) ** 2)); }); return sum / d.length;
    }
    let gl = null, prog, U, tex; const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
    function begin() {
        gl = canvas.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true }); if (!gl) throw new Error('mirror: this needs WebGL2');
        const part = (kind, text) => { const s = gl.createShader(kind); gl.shaderSource(s, text); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('mirror: ' + gl.getShaderInfoLog(s)); return s; };
        prog = gl.createProgram(); gl.attachShader(prog, part(gl.VERTEX_SHADER, V)); gl.attachShader(prog, part(gl.FRAGMENT_SHADER, F)); gl.linkProgram(prog); if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('mirror: ' + gl.getProgramInfoLog(prog)); gl.useProgram(prog);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); const a = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
        U = (name) => gl.getUniformLocation(prog, name); tex = [0, 1, 2].map((i) => { const x = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, x); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return x; });
    }
    const flat = (list, n) => { const f = new Float32Array(n * 4); list.slice(0, n).forEach((v, i) => f.set(v, i * 4)); return f; };
    /**
     * The picture at `t`: a canvas, this one's own every time. `shows` and `above` are canvases; `wind` 0 is a mirror, 0.3 a quiet evening, 1 a breeze.
     * `turns`: { shows, drop }: within the outermost ring of that drop the water shows another picture already, and when the ring has gone over all of it nothing else.
     */
    function draw({ t, shows, above = shows, eye, wind = 0, turns = null }) {
        if (!gl) begin(); const v = view(eye), live = drops.filter((d) => t > d.t && t < d.t + (d.lasts ?? 2.6) * 5).sort((a, b) => b.t - a.t).slice(0, DROPS), going = wakes.filter((w) => t > w.t).slice(-WAKES);
        gl.viewport(0, 0, width, height); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        const [turnSpeed] = turns ? dropOf(turns.drop) : [0]; gl.uniform1i(U('next'), 2); gl.uniform3f(U('turn'), ...(turns ? [...turns.drop.at, Math.max(0, (t - turns.drop.t) * turnSpeed)] : [0, 0, 0]));
        [shows, above, turns?.shows ?? shows].forEach((c, i) => { gl.activeTexture(gl.TEXTURE0 + i); if (i && c === shows) { gl.bindTexture(gl.TEXTURE_2D, tex[0]); return; } gl.bindTexture(gl.TEXTURE_2D, tex[i]); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D); });
        // One sharpness for the whole picture: where the water tears, neighbours look at far places, and choosing by that would blur every edge and the shore line.
        gl.uniform1f(U('grain'), Math.max(0, Math.log2(2 * v.lens[1] * (shore - v.eye[2]) / height / fine * shows.height / tall)));
        gl.uniform1i(U('shows'), 0); gl.uniform1i(U('above'), 1); gl.uniform3f(U('eye'), ...v.eye); gl.uniform4f(U('look'), ...v.look); gl.uniform2f(U('lens'), ...v.lens); gl.uniform2f(U('size'), width, height); gl.uniform3f(U('shore'), shore, wide, tall); gl.uniform1f(U('t'), t); gl.uniform1f(U('wind'), wind); gl.uniform1i(U('fine'), fine);
        gl.uniform3f(U('deep'), ...deep); gl.uniform3f(U('veil'), ...veil); gl.uniform2f(U('clear'), ...clear); gl.uniform1i(U('dropN'), live.length); gl.uniform1i(U('wakeN'), going.length);
        gl.uniform4fv(U('waves'), flat(waves, WAVES)); gl.uniform4fv(U('drops'), flat(live.map((d) => [d.at[0], d.at[1], d.t, d.strong ?? 1]), DROPS)); gl.uniform4fv(U('dropB'), flat(live.map(dropOf), DROPS)); gl.uniform4fv(U('wakes'), flat(going.map((w) => [...w.from, ...w.way]), WAKES)); gl.uniform4fv(U('wakeB'), flat(going.map((w) => [w.t, w.speed, w.strong, w.lasts]), WAKES));
        gl.drawArrays(gl.TRIANGLES, 0, 3); return canvas;
    }
    return {
        draw, seen, where, shownAt, calm, canvas,
        /** Something falls in at [x, z] at `t`. `strong` 0.2 a drop of rain, 1 a stone, 3 a jump; `speed` m/s its rings go, `long` m from crest to crest, `lasts` s to be a third. */
        drop(d) { drops.push(d); return d; },
        /** A boat from here to there: a V that opens behind it, and goes on when it has stopped or left. */
        wake({ from, to, t, speed = 4, strong = 1 }) { const l = Math.hypot(to[0] - from[0], to[1] - from[1]), w = { from, way: [(to[0] - from[0]) / l, (to[1] - from[1]) / l], t, speed, strong, lasts: l / speed }; wakes.push(w); return w; },
        /** Nothing has ever fallen in. */
        still() { drops.length = 0; wakes.length = 0; },
    };
}
