// fine.js — the Earth's 30 m land under the eye, wherever it goes: the four
// GLO-30 tiles (1° each) about the whole degree of latitude and longitude
// nearest the eye, in one KernelBuffer the hook reads in place (four slots of
// 3600 x 3600 heights, km). A tile keeps one slot (by its latitude's and
// longitude's parity), so when the eye nears another corner only the two or
// three new tiles are written. A tile not yet fetched (or open sea) is left
// out, and the real map shows there; one fetched while the eye flies is
// written when it arrives.
import { fineTile, fetchGlo30 } from "/lib/match/dem.js";

const SLOT = 3600 * 3600;

// The brokernel the hook includes: fine_at(xz) -> (height km, weight).
export const FINE_BK = `
@binding(4, 14) var finebuf: read_buffer<f32>;

fn pick4(v: vec4<f32>, s: i32) -> f32 {
    if s == 0 { return v.x; }
    if s == 1 { return v.y; }
    if s == 2 { return v.z; }
    return v.w;
}

// The slot of the quad's tile (ti, tj): ti -1 west of the corner, 0 east;
// tj -1 south, 0 north.
fn fine_slot(ti: i32, tj: i32) -> i32 {
    let la: i32 = i32(params.fq.x) + tj;
    let lo: i32 = i32(params.fq.y) + ti;
    return (((la % 2) + 2) % 2) * 2 + (((lo % 2) + 2) % 2);
}

fn fine_n(ti: i32, tj: i32) -> vec2<f32> {
    if ti < -1 || ti > 0 || tj < -1 || tj > 0 {
        return vec2<f32>(0.0, 0.0);
    }
    let s: i32 = fine_slot(ti, tj);
    return vec2<f32>(pick4(params.fnx, s), pick4(params.fny, s));
}

// Texel (ix, iy) of tile (ti, tj) (row 0 its north edge), past its edges
// read from the tile beside it where that is there, else its own edge's.
fn fine_texel(ti0: i32, tj0: i32, ix0: i32, iy0: i32) -> f32 {
    var ti: i32 = ti0;
    var tj: i32 = tj0;
    var ix: i32 = ix0;
    var iy: i32 = iy0;
    var n: vec2<f32> = fine_n(ti, tj);
    if ix < 0 {
        let m: vec2<f32> = fine_n(ti - 1, tj);
        if m.x > 0.0 { ti -= 1; ix += i32(m.x); n = m; }
    } else if ix >= i32(n.x) {
        let m: vec2<f32> = fine_n(ti + 1, tj);
        if m.x > 0.0 { ti += 1; ix -= i32(n.x); n = m; }
    }
    if iy < 0 {
        let m: vec2<f32> = fine_n(ti, tj + 1);
        if m.y > 0.0 { tj += 1; iy += i32(m.y); ix = i32(f32(ix) * m.x / n.x); n = m; }
    } else if iy >= i32(n.y) {
        let m: vec2<f32> = fine_n(ti, tj - 1);
        if m.y > 0.0 { tj -= 1; iy -= i32(n.y); ix = i32(f32(ix) * m.x / n.x); n = m; }
    }
    ix = clamp(ix, 0, i32(n.x) - 1);
    iy = clamp(iy, 0, i32(n.y) - 1);
    return finebuf[fine_slot(ti, tj) * ${SLOT} + iy * i32(n.x) + ix];
}

// How far a side of a tile fades: in where the tile beside it is there.
fn fine_side(d: f32, ti: i32, tj: i32) -> f32 {
    if fine_n(ti, tj).x > 0.0 {
        return 1.0;
    }
    return clamp(d * 50.0, 0.0, 1.0);
}

// fo.xy: the world's origin's latitude and longitude from the quad's corner
// (degrees), fo.zw metres a degree of each.
fn fine_at(xz: vec2<f32>) -> vec2<f32> {
    if params.fq.z <= 0.0 {
        return vec2<f32>(0.0, 0.0);
    }
    let p_lat: f32 = params.fo.x - xz.y / params.fo.z;
    let p_lon: f32 = params.fo.y + xz.x / params.fo.w;
    let ti: i32 = i32(floor(p_lon));
    let tj: i32 = i32(floor(p_lat));
    let n: vec2<f32> = fine_n(ti, tj);
    if n.x <= 0.0 {
        return vec2<f32>(0.0, 0.0);
    }
    let u: f32 = p_lon - f32(ti);
    let v: f32 = 1.0 - (p_lat - f32(tj));
    let w: f32 = fine_side(u, ti - 1, tj) * fine_side(1.0 - u, ti + 1, tj) * fine_side(v, ti, tj + 1) * fine_side(1.0 - v, ti, tj - 1);
    let f: vec2<f32> = vec2<f32>(u * n.x - 0.5, v * n.y - 0.5);
    let i: vec2<f32> = floor(f);
    let wx: vec4<f32> = cr(f.x - i.x);
    let wy: vec4<f32> = cr(f.y - i.y);
    var h: f32 = 0.0;
    for b in 0..4 {
        var row: f32 = 0.0;
        for a in 0..4 {
            row += wx[a] * fine_texel(ti, tj, i32(i.x) + a - 1, i32(i.y) + b - 1);
        }
        h += wy[b] * row;
    }
    return vec2<f32>(h, w);
}`;

const cr = (t) => { const t2 = t * t, t3 = t2 * t; return [-0.5 * t3 + t2 - 0.5 * t, 1.5 * t3 - 2.5 * t2 + 1, -1.5 * t3 + 2 * t2 + 0.5 * t, 0.5 * t3 - 0.5 * t2]; };
const parity = (v) => ((v % 2) + 2) % 2;

/**
 * The mosaic for a world whose origin is (lat, lon) on a body of `radius`
 * (m): update(x, z) with the eye; uniforms() for the hook; at(x, z) its
 * height (m) and weight as the hook reads them.
 */
export function createFine(lat, lon, radius) {
    const perDeg = (radius * Math.PI) / 180;
    const perLon = perDeg * Math.cos((lat * Math.PI) / 180);
    const buffer = bro.kernel.createBuffer(4 * SLOT * 4);
    // Each slot: {lat0, lon0, nx, ny, heights} once written.
    const slots = [null, null, null, null];
    const fetching = new Set();
    let corner = null, texel = 30;
    const onChange = new Set();

    const slotOf = (lat0, lon0) => parity(lat0) * 2 + parity(lon0);
    const quad = () => corner ? [[-1, -1], [0, -1], [-1, 0], [0, 0]].map(([ti, tj]) => [corner[0] + tj, corner[1] + ti]) : [];
    function place(lat0, lon0) {
        const s = slotOf(lat0, lon0);
        if (slots[s] && slots[s].lat0 === lat0 && slots[s].lon0 === lon0) return false;
        const t = fineTile(lat0 + 0.5, lon0 + 0.5);
        if (!t) return false;
        buffer.write(t.heights, s * SLOT * 4);
        slots[s] = { lat0, lon0, nx: t.nx, ny: t.ny, heights: t.heights };
        texel = Math.max(perLon / t.nx, perDeg / t.ny);
        return true;
    }
    function fill() {
        let changed = false;
        for (const [lat0, lon0] of quad()) {
            if (place(lat0, lon0)) changed = true;
            const key = `${lat0},${lon0}`;
            const s = slots[slotOf(lat0, lon0)];
            if ((!s || s.lat0 !== lat0 || s.lon0 !== lon0) && !fetching.has(key)) {
                fetching.add(key);
                fetchGlo30(lat0 + 0.5, lon0 + 0.5).then((ok) => { if (ok) fill(); }).catch(() => {});
            }
        }
        if (changed) for (const f of onChange) f();
    }
    // The slot holding the quad's tile (ti, tj), or null.
    function held(ti, tj) {
        if (!corner || ti < -1 || ti > 0 || tj < -1 || tj > 0) return null;
        const lat0 = corner[0] + tj, lon0 = corner[1] + ti;
        const s = slots[slotOf(lat0, lon0)];
        return s && s.lat0 === lat0 && s.lon0 === lon0 ? s : null;
    }
    return {
        buffer, onChange,
        get texel() { return texel; },
        /** The eye at (x, z): the quad about its nearest whole degree. */
        update(x, z) {
            const c = [Math.round(lat - z / perDeg), Math.round(lon + x / perLon)];
            if (corner && c[0] === corner[0] && c[1] === corner[1]) return;
            corner = c;
            fill();
            for (const f of onChange) f();
        },
        uniforms() {
            const nx = [0, 0, 0, 0], ny = [0, 0, 0, 0];
            for (const [lat0, lon0] of quad()) {
                const s = slots[slotOf(lat0, lon0)];
                if (s && s.lat0 === lat0 && s.lon0 === lon0) { nx[slotOf(lat0, lon0)] = s.nx; ny[slotOf(lat0, lon0)] = s.ny; }
            }
            const on = nx.some((v) => v > 0) ? 1 : 0;
            return { fq: [corner ? corner[0] : 0, corner ? corner[1] : 0, on, 0], fo: [corner ? lat - corner[0] : 0, corner ? lon - corner[1] : 0, perDeg, perLon], fnx: nx, fny: ny };
        },
        /** [height m, weight] at (x, z), as the hook reads it. */
        at(x, z) {
            if (!corner) return [0, 0];
            const pLat = lat - corner[0] - z / perDeg, pLon = lon - corner[1] + x / perLon;
            const ti = Math.floor(pLon), tj = Math.floor(pLat);
            const t = held(ti, tj);
            if (!t) return [0, 0];
            const u = pLon - ti, v = 1 - (pLat - tj);
            const side = (d, a, b) => (held(a, b) ? 1 : Math.max(0, Math.min(1, d * 50)));
            const w = side(u, ti - 1, tj) * side(1 - u, ti + 1, tj) * side(v, ti, tj + 1) * side(1 - v, ti, tj - 1);
            const texelAt = (ix, iy) => {
                let a = ti, b = tj, n = t;
                if (ix < 0) { const m = held(a - 1, b); if (m) { a--; ix += m.nx; n = m; } } else if (ix >= n.nx) { const m = held(a + 1, b); if (m) { a++; ix -= n.nx; n = m; } }
                if (iy < 0) { const m = held(a, b + 1); if (m) { b++; iy += m.ny; ix = Math.trunc(ix * m.nx / n.nx); n = m; } } else if (iy >= n.ny) { const m = held(a, b - 1); if (m) { b--; iy -= n.ny; ix = Math.trunc(ix * m.nx / n.nx); n = m; } }
                return n.heights[Math.max(0, Math.min(n.ny - 1, iy)) * n.nx + Math.max(0, Math.min(n.nx - 1, ix))];
            };
            const fx = u * t.nx - 0.5, fy = v * t.ny - 0.5, i = Math.floor(fx), j = Math.floor(fy), wx = cr(fx - i), wy = cr(fy - j);
            let h = 0;
            for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) h += wx[a] * wy[b] * texelAt(i + a - 1, j + b - 1);
            return [h * 1000, w];
        },
        /** Waits for the quad's tiles to be fetched and written. */
        async ready() {
            await Promise.all(quad().map(([a, b]) => fetchGlo30(a + 0.5, b + 0.5).catch(() => false)));
            fill();
        },
    };
}
