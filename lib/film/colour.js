// colour.js — grading, all of it in one table.
//
//   grade: { exposure: 0.3, temperature: 10, tint: 0, contrast: 1.1, pivot: 0.435,
//            lift: [0, 0, 0.02], gamma: [1, 1, 1], gain: [1.05, 1, 0.95],
//            curves: { all: [[0, 0], [0.5, 0.55], [1, 1]], r, g, b },
//            saturation: 1.1, vibrance: 0.2, lut: { path: 'film.cube', amount: 0.8 } }
//
// Everything is optional. They are done in that order: exposure (in stops) and white
// balance (-100..100) on light, the rest on the picture's own values, 0..1. Whatever a
// grade holds is worked out once for a grid of 33 × 33 × 33 colours, and pixels are
// looked up in it: on the GPU when there is one, else here, by the same arithmetic.

import { clamp } from './time.js';

export const GRID = 33;

const toLight = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toCode = (l) => (l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055);
const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** A smooth curve through points [[x, y], ...] that never overshoots them: a function of 0..1. */
export function curve(points) {
    const p = points.map(([x, y]) => [x, y]).sort((a, b) => a[0] - b[0]).filter((q, i, all) => !i || q[0] - all[i - 1][0] > 1e-6);
    const n = p.length;
    if (!n) return (x) => x;
    if (n === 1) return () => p[0][1];
    const d = [], m = [];
    for (let i = 0; i < n - 1; i++) d.push((p[i + 1][1] - p[i][1]) / (p[i + 1][0] - p[i][0]));
    m[0] = d[0];
    m[n - 1] = d[n - 2];
    for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
    // Fritsch and Carlson: slopes held to where the piece between stays monotone.
    for (let i = 0; i < n - 1; i++) {
        if (!d[i]) { m[i] = m[i + 1] = 0; continue; }
        const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
        if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
    }
    return (x) => {
        if (x <= p[0][0]) return p[0][1];
        if (x >= p[n - 1][0]) return p[n - 1][1];
        let i = 0;
        while (x > p[i + 1][0]) i++;
        const w = p[i + 1][0] - p[i][0], t = (x - p[i][0]) / w, t2 = t * t, t3 = t2 * t;
        return (2 * t3 - 3 * t2 + 1) * p[i][1] + (t3 - 2 * t2 + t) * w * m[i] + (3 * t2 - 2 * t3) * p[i + 1][1] + (t3 - t2) * w * m[i + 1];
    };
}

/** A `.cube` file's table: { size, domain, data } with red going fastest. Tables of one dimension become three curves. */
export function parseCube(text) {
    let size = 0, flat = 0, lo = [0, 0, 0], hi = [1, 1, 1];
    const data = [];
    for (const line of text.split(/\r?\n/)) {
        const t = line.trim();
        if (!t || t[0] === '#' || /^TITLE/i.test(t)) continue;
        const w = t.split(/\s+/);
        if (/^LUT_3D_SIZE$/i.test(w[0])) size = Number(w[1]);
        else if (/^LUT_1D_SIZE$/i.test(w[0])) flat = Number(w[1]);
        else if (/^DOMAIN_MIN$/i.test(w[0])) lo = w.slice(1, 4).map(Number);
        else if (/^DOMAIN_MAX$/i.test(w[0])) hi = w.slice(1, 4).map(Number);
        else if (/^[-+.\d]/.test(w[0]) && w.length >= 3) data.push(Number(w[0]), Number(w[1]), Number(w[2]));
    }
    const want = size ? size ** 3 : flat;
    if (!want || data.length !== want * 3 || data.some((x) => !Number.isFinite(x))) throw new Error(`this is not a .cube table: ${data.length / 3} rows where ${want} should be`);
    return { size: size || flat, flat: !size, domain: [lo, hi], data: new Float32Array(data) };
}

function lookUp(lut, rgb) {
    const { size: n, data, domain: [lo, hi] } = lut, at = [0, 1, 2].map((i) => clamp((rgb[i] - lo[i]) / (hi[i] - lo[i]), 0, 1) * (n - 1));
    if (lut.flat) return at.map((x, i) => { const k = Math.min(n - 2, Math.floor(x)); return data[k * 3 + i] + (data[k * 3 + 3 + i] - data[k * 3 + i]) * (x - k); });
    return trilinear(data, n, at[0], at[1], at[2]);
}

function trilinear(data, n, x, y, z) {
    const i = Math.min(n - 2, Math.floor(x)), j = Math.min(n - 2, Math.floor(y)), k = Math.min(n - 2, Math.floor(z));
    const u = x - i, v = y - j, w = z - k, out = [0, 0, 0];
    for (let c = 0; c < 8; c++) {
        const a = c & 1, b = (c >> 1) & 1, d = c >> 2;
        const f = (a ? u : 1 - u) * (b ? v : 1 - v) * (d ? w : 1 - w), at = ((k + d) * n * n + (j + b) * n + i + a) * 3;
        out[0] += f * data[at];
        out[1] += f * data[at + 1];
        out[2] += f * data[at + 2];
    }
    return out;
}

const three = (v, otherwise) => (v === undefined ? [otherwise, otherwise, otherwise] : typeof v === 'number' ? [v, v, v] : v);

/** Whether a grade does nothing. */
export function isNeutral(g) {
    if (!g) return true;
    const same = (v, n) => three(v, n).every((x) => x === n);
    const line = (c) => !c || c.every(([x, y]) => x === y);
    return !g.exposure && !g.temperature && !g.tint && same(g.contrast, 1) && same(g.lift, 0) && same(g.gamma, 1) && same(g.gain, 1)
        && same(g.saturation, 1) && !g.vibrance && (!g.curves || Object.values(g.curves).every(line)) && !(g.lut && g.lut.amount !== 0);
}

/** A grade as a function of a colour, [r, g, b] of 0..1. `lutOf(path)` gives a parsed `.cube`. */
export function grader(g, lutOf = null) {
    const exp = 2 ** (g.exposure || 0), t = (g.temperature || 0) / 100, m = (g.tint || 0) / 100;
    // Warm is more red and less blue, at the same brightness.
    let wb = [2 ** (0.45 * t + 0.1 * m), 2 ** (-0.25 * m), 2 ** (-0.6 * t + 0.1 * m)];
    const keep = luma(...wb);
    wb = wb.map((x) => x * exp / keep);
    const lift = three(g.lift, 0), gamma = three(g.gamma, 1), gain = three(g.gain, 1), contrast = g.contrast === undefined ? 1 : g.contrast, pivot = g.pivot === undefined ? 0.435 : g.pivot;
    const cs = g.curves || {}, all = cs.all && curve(cs.all), each = [cs.r, cs.g, cs.b].map((c) => c && curve(c));
    const sat = g.saturation === undefined ? 1 : g.saturation, vib = g.vibrance || 0;
    const lut = g.lut && g.lut.path && lutOf ? lutOf(g.lut.path) : null, amount = g.lut && g.lut.amount !== undefined ? g.lut.amount : 1;
    const relight = exp !== 1 || t || m;
    return (rgb) => {
        let c = rgb.map((x, i) => {
            if (relight) x = toCode(toLight(x) * wb[i]);
            x = (x - pivot) * contrast + pivot;
            // Lift moves the blacks and leaves white, gain the whites and leaves black.
            x = (x + lift[i] * (1 - x)) * gain[i];
            if (gamma[i] !== 1 && x > 0) x = x ** (1 / Math.max(0.01, gamma[i]));
            x = clamp(x, 0, 1);
            if (all) x = clamp(all(x), 0, 1);
            return each[i] ? clamp(each[i](x), 0, 1) : x;
        });
        if (sat !== 1 || vib) {
            const y = luma(...c), most = Math.max(...c), s = most > 0 ? (most - Math.min(...c)) / most : 0;
            // Vibrance is for what has little colour yet.
            const k = sat * (1 + vib * (1 - s));
            c = c.map((x) => clamp(y + (x - y) * k, 0, 1));
        }
        if (lut) { const l = lookUp(lut, c); c = c.map((x, i) => clamp(x + (l[i] - x) * amount, 0, 1)); }
        return c;
    };
}

const baked = new Map();

/** The table of a grade: GRID³ × rgb floats, red fastest. Kept while it is in use. */
export function bake(g, lutOf = null) {
    const name = JSON.stringify(g);
    let table = baked.get(name);
    if (table) { baked.delete(name); baked.set(name, table); return table; }
    const f = grader(g, lutOf), n = GRID;
    table = new Float32Array(n * n * n * 3);
    let at = 0;
    for (let b = 0; b < n; b++) for (let gr = 0; gr < n; gr++) for (let r = 0; r < n; r++) {
        const c = f([r / (n - 1), gr / (n - 1), b / (n - 1)]);
        table[at++] = c[0];
        table[at++] = c[1];
        table[at++] = c[2];
    }
    baked.set(name, table);
    if (baked.size > 24) baked.delete(baked.keys().next().value);
    return table;
}

/** Forget tables that were made with `.cube` files, which have since been read again. */
export const forgetTables = () => baked.clear();

/** Pixels (RGBA bytes) through a table, in place, without a GPU. */
export function gradePixels(data, table) {
    const n = GRID, nn = n * n, k = (n - 1) / 255;
    let last = -1, lr = 0, lg = 0, lb = 0;
    for (let p = 0; p < data.length; p += 4) {
        const key = data[p] << 16 | data[p + 1] << 8 | data[p + 2];
        if (key !== last) {
            last = key;
            const x = data[p] * k, y = data[p + 1] * k, z = data[p + 2] * k;
            const i = Math.min(n - 2, x | 0), j = Math.min(n - 2, y | 0), l = Math.min(n - 2, z | 0), u = x - i, v = y - j, w = z - l;
            const at = (l * nn + j * n + i) * 3, Y = n * 3, Z = nn * 3;
            const one = (c) => {
                const q = at + c;
                const a = table[q] + (table[q + 3] - table[q]) * u, b = table[q + Y] + (table[q + Y + 3] - table[q + Y]) * u;
                const d = table[q + Z] + (table[q + Z + 3] - table[q + Z]) * u, e = table[q + Z + Y] + (table[q + Z + Y + 3] - table[q + Z + Y]) * u;
                const f = a + (b - a) * v, h = d + (e - d) * v;
                return ((f + (h - f) * w) * 255 + 0.5) | 0;
            };
            lr = one(0);
            lg = one(1);
            lb = one(2);
        }
        data[p] = lr;
        data[p + 1] = lg;
        data[p + 2] = lb;
    }
    return data;
}

const VERTEX = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0), 0.0, 1.0); }`;

const FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler3D;
uniform sampler2D picture;
uniform sampler3D table;
out vec4 colour;
void main() {
    vec4 c = texelFetch(picture, ivec2(gl_FragCoord.xy), 0);
    vec3 at = c.rgb * ${GRID - 1}.0;
    ivec3 i = min(ivec3(at), ivec3(${GRID - 2}));
    vec3 f = at - vec3(i);
    vec3 a = mix(texelFetch(table, i, 0).rgb, texelFetch(table, i + ivec3(1, 0, 0), 0).rgb, f.x);
    vec3 b = mix(texelFetch(table, i + ivec3(0, 1, 0), 0).rgb, texelFetch(table, i + ivec3(1, 1, 0), 0).rgb, f.x);
    vec3 d = mix(texelFetch(table, i + ivec3(0, 0, 1), 0).rgb, texelFetch(table, i + ivec3(1, 0, 1), 0).rgb, f.x);
    vec3 e = mix(texelFetch(table, i + ivec3(0, 1, 1), 0).rgb, texelFetch(table, i + ivec3(1, 1, 1), 0).rgb, f.x);
    colour = vec4(mix(mix(a, b, f.y), mix(d, e, f.y), f.z), c.a);
}`;

/** The same on the GPU: `apply(bytes, width, height, table)` changes the bytes. `make()` gives null when there is none. */
export class GpuGrader {
    static make() {
        try {
            const gl = document.createElement('canvas').getContext('webgl2', { alpha: true, premultipliedAlpha: false, antialias: false });
            return gl ? new GpuGrader(gl) : null;
        } catch (_) {
            return null;
        }
    }

    constructor(gl) {
        this.gl = gl;
        const p = gl.createProgram();
        for (const [kind, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
            const s = gl.createShader(kind);
            gl.shaderSource(s, text);
            gl.compileShader(s);
            if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('film grade: ' + gl.getShaderInfoLog(s));
            gl.attachShader(p, s);
        }
        gl.linkProgram(p);
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('film grade: ' + gl.getProgramInfoLog(p));
        gl.useProgram(p);
        gl.uniform1i(gl.getUniformLocation(p, 'picture'), 0);
        gl.uniform1i(gl.getUniformLocation(p, 'table'), 1);
        gl.bindVertexArray(gl.createVertexArray());
        gl.disable(gl.BLEND);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.pixelStorei(gl.PACK_ALIGNMENT, 1);
        this.target = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
        this.width = this.height = 0;
        this.tables = new Map();
    }

    texture(kind) {
        const { gl } = this, t = gl.createTexture();
        gl.bindTexture(kind, t);
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(kind, k, v);
        return t;
    }

    size(w, h) {
        if (w === this.width && h === this.height) return;
        const { gl } = this;
        for (const t of [this.from, this.to]) if (t) gl.deleteTexture(t);
        gl.activeTexture(gl.TEXTURE0);
        this.to = this.texture(gl.TEXTURE_2D);
        gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.to, 0);
        this.from = this.texture(gl.TEXTURE_2D);
        gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
        gl.viewport(0, 0, w, h);
        this.width = w;
        this.height = h;
    }

    apply(data, w, h, table) {
        const { gl } = this;
        this.size(w, h);
        gl.activeTexture(gl.TEXTURE1);
        let t = this.tables.get(table);
        if (t) gl.bindTexture(gl.TEXTURE_3D, t);
        else {
            t = this.texture(gl.TEXTURE_3D);
            gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
            const four = new Float32Array(GRID ** 3 * 4);
            for (let i = 0, j = 0; i < table.length; i += 3) { four[j++] = table[i]; four[j++] = table[i + 1]; four[j++] = table[i + 2]; four[j++] = 1; }
            gl.texStorage3D(gl.TEXTURE_3D, 1, gl.RGBA32F, GRID, GRID, GRID);
            gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, 0, GRID, GRID, GRID, gl.RGBA, gl.FLOAT, four);
            this.tables.set(table, t);
            if (this.tables.size > 12) {
                const [first, old] = this.tables.entries().next().value;
                gl.deleteTexture(old);
                this.tables.delete(first);
            }
        }
        const bytes = new Uint8Array(data.buffer, data.byteOffset, w * h * 4);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.from);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
        return data;
    }
}

/** Counts of each value: { r, g, b, y }, 256 each. */
export function histogram(data, step = 4) {
    const r = new Uint32Array(256), g = new Uint32Array(256), b = new Uint32Array(256), y = new Uint32Array(256);
    for (let p = 0; p < data.length; p += 4 * step) {
        r[data[p]]++;
        g[data[p + 1]]++;
        b[data[p + 2]]++;
        y[Math.round(luma(data[p], data[p + 1], data[p + 2]))]++;
    }
    return { r, g, b, y };
}

/** A picture's brightness: { mean, min, max, spread }, 0..255. `min` and `max` leave out the odd hundredth. */
export function brightness(data, step = 4) {
    const { y } = histogram(data, step);
    let n = 0, sum = 0, squares = 0;
    for (let i = 0; i < 256; i++) { n += y[i]; sum += y[i] * i; squares += y[i] * i * i; }
    if (!n) return { mean: 0, min: 0, max: 0, spread: 0 };
    let min = 0, max = 255, seen = 0;
    while (min < 255 && (seen += y[min]) <= n / 100) min++;
    seen = 0;
    while (max > 0 && (seen += y[max]) <= n / 100) max--;
    return { mean: sum / n, min, max, spread: Math.sqrt(Math.max(0, squares / n - (sum / n) ** 2)) };
}
