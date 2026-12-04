// terrain_hook.js — terrain.bk drawn by the renderer: the chunks' meshes carry
// the land's shape to some 60 m, and their fragment hook runs terrain.bk's
// own height at every pixel, with as many octaves past the fit's as the
// pixel's footprint holds (the fitted fall from A4 to A5 continued, down to
// some 10 m), for the normal and the land's colour (grass, rock where steep,
// snow high). The knobs are written in as the fit left them.

/** The hook's source: terrain.bk from its first knob to its grid, the knobs fixed at `knobs`. */
export function landHook(src, knobs) {
    const from = src.indexOf('@knob const');
    const to = src.indexOf('// The grid:');
    if (from < 0 || to < 0) throw new Error('terrain.bk: no height section');
    const body = src.slice(from, to).replace(/@knob const (\w+): f32 = [^;]+;/g, (_, k) => {
        const v = knobs[k];
        if (v === undefined) throw new Error(`no value for ${k}`);
        return `const ${k}: f32 = ${Number(v).toPrecision(8)};`;
    });
    return `module hook;
import mesh;
import std::noise::*;
import std::fuzzy;
struct Params { place: vec4<f32>, view: vec4<f32> }
@binding(4, 0) var params: uniform<Params>;

${body}

fn sat(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }

pub fn vertex(v: mesh::Vertex) -> mesh::Vertex {
    var o = v;
    o.v0 = vec4<f32>(v.pos.x, v.pos.z, 0.0, 0.0);
    return o;
}

// place: the chunk's centre in metres (x, z), the tile's width in metres;
// view: a pixel's angle (radians).
pub fn fragment(v: mesh::Vertex, s: mesh::Surface) -> mesh::Surface {
    var out = s;
    let tile: f32 = params.place.z;
    let xz: vec2<f32> = vec2<f32>(params.place.x + v.v0.x, params.place.y + v.v0.y);
    let uv: vec2<f32> = xz / tile;
    // The pixel's footprint on the land in tile widths; octave k (128 x 2^k
    // to the tile) is kept while its wave spans 4 footprints.
    let foot: f32 = v.cam_dist * params.view.x / max(abs(normalize(v.world_pos).y), 0.15) / tile;
    let fine: f32 = clamp(log2(1.0 / (128.0 * 4.0 * foot)) + 1.0, 0.0, 10.0);
    let e: f32 = max(foot, 1.0 / 131072.0);
    let h0: f32 = height_detail(uv, fine);
    let hx: f32 = height_detail(uv + vec2<f32>(e, 0.0), fine);
    let hz: f32 = height_detail(uv + vec2<f32>(0.0, e), fine);
    // Heights are km; a step of e tile widths is e * tile metres.
    let gx: f32 = (hx - h0) * 1000.0 / (e * tile);
    let gz: f32 = (hz - h0) * 1000.0 / (e * tile);
    out.normal = normalize(vec3<f32>(-gx, 1.0, -gz));
    let slope: f32 = sqrt(gx * gx + gz * gz);
    let water: f32 = 1.0 - sat((h0 - SEA) / 0.004);
    let t: f32 = sat(h0 / 3.5);
    var c: vec3<f32> = vec3<f32>(0.3 + 0.25 * t, 0.33 + 0.12 * t, 0.2 + 0.12 * t);
    c = mix(c, vec3<f32>(0.42, 0.4, 0.38), sat((slope - 0.35) / 0.4));
    let snow: f32 = sat((h0 - 4.6) / 0.6) * (1.0 - sat((slope - 0.7) / 0.4));
    c = mix(c, vec3<f32>(0.93, 0.93, 0.93), snow);
    c = mix(c, vec3<f32>(0.09, 0.2, 0.32), water);
    out.base_color = c * c;
    out.roughness = mix(0.95, 0.2, water);
    out.metallic = 0.0;
    return out;
}`;
}
