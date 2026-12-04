// material_hook.js — the fitted material drawn by the renderer itself: material.bk's
// own `material` function, its knobs written in as the fit left them, made a
// fragment hook on a ground plane. Every pixel evaluates the material at its
// point of the ground (the swatch repeating never, the noise running on), its
// colour from the Oklab material gives and its normal from the height's
// differences, at any distance and any resolution: no texture.
//
// Where a pixel covers more of the ground than the material's finest
// detail, the detail is faded to the material's mean colour and a flat
// normal, so the far ground does not shimmer.

/** The hook's source: material.bk from its first knob to its grid, the knobs fixed at `knobs`. */
export function groundHook(src, knobs) {
    const from = src.indexOf('// ---- Height');
    const to = src.indexOf('// The grid:');
    if (from < 0 || to < 0) throw new Error('material.bk: no material section');
    const body = src.slice(from, to).replace(/@knob const (\w+): f32 = [^;]+;/g, (_, k) => {
        const v = knobs[k];
        if (v === undefined) throw new Error(`no value for ${k}`);
        return `const ${k}: f32 = ${Number(v).toPrecision(8)};`;
    });
    return `module hook;
import mesh;
import std::noise::*;
import std::fuzzy;
struct Params { ground: vec4<f32>, mean: vec4<f32> }
@binding(4, 0) var params: uniform<Params>;

${body}

fn linear_of(lab: vec3<f32>) -> vec3<f32> {
    let l_: f32 = lab.x + 0.3963377774 * lab.y + 0.2158037573 * lab.z;
    let m_: f32 = lab.x - 0.1055613458 * lab.y - 0.0638541728 * lab.z;
    let s_: f32 = lab.x - 0.0894841775 * lab.y - 1.291485548 * lab.z;
    let l: f32 = l_ * l_ * l_;
    let m: f32 = m_ * m_ * m_;
    let s: f32 = s_ * s_ * s_;
    return max(vec3<f32>(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
                         -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
                         -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s), vec3<f32>(0.0, 0.0, 0.0));
}

pub fn vertex(v: mesh::Vertex) -> mesh::Vertex {
    var o = v;
    o.v0 = vec4<f32>(v.pos.x, v.pos.z, 0.0, 0.0);
    return o;
}

// ground: x the swatch's side in metres, y the relief (metres per unit of
// height), z a pixel's angle (radians); mean: the material's mean Oklab.
pub fn fragment(v: mesh::Vertex, s: mesh::Surface) -> mesh::Surface {
    var out = s;
    let size: f32 = params.ground.x;
    let uv: vec2<f32> = vec2<f32>(v.v0.x, v.v0.y) / size;
    // A pixel's footprint, in swatch widths, and how much of the finest
    // detail (a 384th of the swatch) survives it.
    let foot: f32 = v.cam_dist * params.ground.z / max(abs(normalize(v.world_pos).y), 0.1) / size;
    let keep: f32 = clamp(2.0 - foot * 160.0, 0.0, 1.0);
    let far: f32 = clamp(2.0 - foot * 12.0, 0.0, 1.0);
    let e: f32 = max(foot, 1.0 / 768.0);
    let m: vec4<f32> = material(uv);
    let mx: f32 = material(uv + vec2<f32>(e, 0.0)).x;
    let mz: f32 = material(uv + vec2<f32>(0.0, e)).x;
    let k: f32 = params.ground.y / (e * size) * keep;
    out.normal = normalize(vec3<f32>(-(mx - m.x) * k, 1.0, -(mz - m.x) * k));
    let lab: vec3<f32> = mix(params.mean.xyz, vec3<f32>(m.y, m.z, m.w), far);
    out.base_color = linear_of(lab);
    out.roughness = 0.9;
    out.metallic = 0.0;
    return out;
}`;
}

/**
 * A ground of the fitted material, `extent` metres a side, the swatch `size`
 * metres across, its height `relief` metres per unit: one plane, the
 * material drawn on it per pixel. Returns the node.
 */
export function createGround(scene, src, knobs, { extent = 400, size = 1, relief = 0.03, mean, pixelAngle = 0.0006 } = {}) {
    const e = extent / 2;
    const mesh = new bro.mesh.Mesh({
        positions: new Float32Array([-e, 0, -e, e, 0, -e, e, 0, e, -e, 0, e]),
        normals: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]),
        uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]),
        indices: new Uint32Array([0, 2, 1, 0, 3, 2]),
    });
    const node = scene.createMesh({ data: mesh, color: [1, 1, 1], roughness: 0.9, castsShadow: false, receivesShadow: true });
    node.setShader({ module: groundHook(src, knobs), file: 'ground.bk',
        uniforms: { ground: [size, relief, pixelAngle, 0], mean: [...mean, 0] } });
    return node;
}
