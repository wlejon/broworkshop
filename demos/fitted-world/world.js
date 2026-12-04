// world.js — a world made of fitted generators, drawn by the GPU alone: the
// land is terrain.bk at the knobs fitted to a real place, its ground two
// materials (material.bk fitted to a rock and to a soil), and nothing of it is
// computed on the CPU but where the camera is.
//
// The land is a geometry clipmap: LEVELS square rings of grid about the
// camera, ring k's cell CELL0 x 2^k metres, each ring a flat grid of 2M x 2M
// cells whose vertex hook sets every vertex's height from terrain.bk. Ring k
// is centred on a point snapped to twice its cell, so its hole (where ring
// k - 1 lies) sits a cell this way or that: nine index buffers, the right one
// swapped in when it moves. Across a ring the octaves of terrain.bk taper
// off toward its outer edge to just those the next ring holds, and an
// outer-edge vertex between two of the next ring's takes the line between
// them, so the rings meet without a crack.
//
// Every pixel then evaluates terrain.bk again with as many octaves as its
// footprint holds (the fitted fall continued, down to centimetres), for the
// land's normal; rock where it is steep and soil where not, each the fitted
// material at that point of the ground, its colour and its own normal, fading
// to its mean colour where the pixel is larger than its detail; snow above a
// snow line (setSnowline: Fitted World's is the place's that day of the year),
// water at the fit's sea level.
import { generatorModule } from "/lib/match/modules.js";

export const LEVELS = 15, M = 64, CELL0 = 0.25;

// The hook, for one land (`land`) or for four (`land0`..`land3`, fits at the
// corners of a cell of the world: 0 at grid.xy, 1 east of it, 2 south, 3 both,
// grid.z apart), each corner's land alone over the 30% of the cell nearest it
// and blended across the middle 40%.
const hookSource = (blend) => `
module hook;
import mesh;
${blend ? 'import land0;\nimport land1;\nimport land2;\nimport land3;' : 'import land;'}
import rock;
import soil;
import cover;
struct Params { lvl: vec4<f32>, place: vec4<f32>, rock_m: vec4<f32>, soil_m: vec4<f32>, mat: vec4<f32>, tint: vec4<f32>, eye: vec4<f32>, grid: vec4<f32>, seas: vec4<f32>, cover_m: vec4<f32>, veg: vec4<f32> }
@binding(4, 0) var params: uniform<Params>;
// lvl: the ring's centre x, z (m), its cell (m), M; place: the tile's width
// (m) the land was fitted on, a pixel's angle (rad), whether it has snow and
// water (1 or 0: the Moon and Mars have neither); rock_m, soil_m: each
// material's mean Oklab; mat: rock's swatch side (m), soil's, the relief (m of
// height per unit, per m of swatch); tint: a hue (linear, luminance 1) and how
// far the ground is drawn to it.

${blend ? `
fn ease(x: f32) -> f32 {
    let t: f32 = clamp((x - 0.3) / 0.4, 0.0, 1.0);
    return t * t * (3.0 - 2.0 * t);
}

fn corner_w(xz: vec2<f32>) -> vec4<f32> {
    let sx: f32 = ease((xz.x - params.grid.x) / params.grid.z);
    let sz: f32 = ease((xz.y - params.grid.y) / params.grid.z);
    return vec4<f32>((1.0 - sx) * (1.0 - sz), sx * (1.0 - sz), (1.0 - sx) * sz, sx * sz);
}

fn land_m(xz: vec2<f32>, fine: f32) -> f32 {
    let w: vec4<f32> = corner_w(xz);
    let uv: vec2<f32> = xz / params.place.x;
    var h: f32 = 0.0;
    if w.x > 0.0 { h += w.x * land0::height_detail(uv, fine); }
    if w.y > 0.0 { h += w.y * land1::height_detail(uv, fine); }
    if w.z > 0.0 { h += w.z * land2::height_detail(uv, fine); }
    if w.w > 0.0 { h += w.w * land3::height_detail(uv, fine); }
    return h * 1000.0;
}

// Each corner's sea level (m), a dry place's far under its land.
fn sea_m(xz: vec2<f32>) -> f32 {
    return dot(corner_w(xz), params.seas);
}` : `
fn land_m(xz: vec2<f32>, fine: f32) -> f32 {
    return land::height_detail(xz / params.place.x, fine) * 1000.0;
}

fn sea_m(xz: vec2<f32>) -> f32 {
    return land::SEA * 1000.0;
}`}

// Octaves past the fit's whose wave spans at least 4 of \`spacing\` metres.
fn fine_for(spacing: f32) -> f32 {
    return clamp(log2(params.place.x / (512.0 * spacing)) + 1.0, 0.0, 14.0);
}

pub fn vertex(v: mesh::Vertex) -> mesh::Vertex {
    var o = v;
    let c: f32 = params.lvl.z;
    let mm: f32 = params.lvl.w;
    let ij: vec2<f32> = vec2<f32>(v.pos.x, v.pos.z);
    let ring: f32 = max(abs(ij.x), abs(ij.y)) / mm;
    let fine: f32 = fine_for(c) - clamp((ring - 0.6) / 0.35, 0.0, 1.0);
    let at: vec2<f32> = vec2<f32>(params.lvl.x, params.lvl.y) + ij * c;
    var h: f32 = land_m(at, fine);
    let ix: i32 = i32(round(ij.x));
    let iz: i32 = i32(round(ij.y));
    let mi: i32 = i32(round(mm));
    if abs(iz) == mi && (ix & 1) != 0 {
        h = 0.5 * (land_m(at - vec2<f32>(c, 0.0), fine) + land_m(at + vec2<f32>(c, 0.0), fine));
    } else if abs(ix) == mi && (iz & 1) != 0 {
        h = 0.5 * (land_m(at - vec2<f32>(0.0, c), fine) + land_m(at + vec2<f32>(0.0, c), fine));
    }
    // A skirt vertex hangs two cells below its edge.
    if v.pos.y < -0.5 {
        h -= 2.0 * c;
    }
    // The planet's curve: the ground falls away from the eye by d² / 2R.
    let d: vec2<f32> = at - params.eye.xy;
    h -= dot(d, d) / (2.0 * params.eye.z);
    o.pos = vec3<f32>(v.pos.x, h, v.pos.z);
    o.v0 = vec4<f32>(at.x, at.y, 0.0, 0.0);
    return o;
}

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

fn sat(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }

// A material over a pixel's footprint: its mean Oklab over four samples
// (+-r, +-r metres about xz), and its height's slope across them (per metre
// of ground, in units of the material's height per swatch).
struct Filtered { lab: vec3<f32>, g: vec2<f32> }
${['rock', 'soil', 'cover'].map((m) => `
fn filtered_${m}(xz: vec2<f32>, r: f32, size: f32) -> Filtered {
    let a: vec4<f32> = ${m}::material((xz + vec2<f32>(-r, -r)) / size);
    let b: vec4<f32> = ${m}::material((xz + vec2<f32>(r, -r)) / size);
    let c: vec4<f32> = ${m}::material((xz + vec2<f32>(-r, r)) / size);
    let d: vec4<f32> = ${m}::material((xz + vec2<f32>(r, r)) / size);
    let mean: vec4<f32> = 0.25 * (a + b + c + d);
    var f: Filtered;
    f.lab = vec3<f32>(mean.y, mean.z, mean.w);
    f.g = vec2<f32>((b.x + d.x - a.x - c.x) / (4.0 * r * size), (c.x + d.x - a.x - b.x) / (4.0 * r * size)) * size;
    return f;
}`).join('\n')}

pub fn fragment(v: mesh::Vertex, s: mesh::Surface) -> mesh::Surface {
    var out = s;
    let xz: vec2<f32> = vec2<f32>(v.v0.x, v.v0.y);
    let view_y: f32 = max(abs(normalize(v.world_pos).y), 0.12);
    let foot: f32 = v.cam_dist * params.place.y / view_y;
    // The land: its normal from as many octaves as the footprint holds.
    let fine: f32 = fine_for(foot);
    let e: f32 = max(foot, 0.02);
    let h0: f32 = land_m(xz, fine);
    var gx: f32 = (land_m(xz + vec2<f32>(e, 0.0), fine) - h0) / e;
    var gz: f32 = (land_m(xz + vec2<f32>(0.0, e), fine) - h0) / e;
    let slope: f32 = sqrt(gx * gx + gz * gz);
    let rock_w: f32 = sat((slope - 0.45) / 0.4);
    var lab: vec3<f32> = mix(params.soil_m.xyz, params.rock_m.xyz, rock_w);
    // The materials, where a pixel is finer than their swatch's detail: each
    // the mean of four samples across the pixel's footprint (its colour
    // filtered so), its slope from their differences; faded to the
    // material's mean colour from a 96th of the swatch to a 48th.
    let rs: f32 = params.mat.x;
    let ss: f32 = params.mat.y;
    let relief: f32 = params.mat.z;
    let near_r: f32 = sat(2.0 - foot * 96.0 / rs) * rock_w;
    let near_s: f32 = sat(2.0 - foot * 96.0 / ss) * (1.0 - rock_w);
    if near_r > 0.0 {
        let q: Filtered = filtered_rock(xz, max(foot, rs / 768.0) * 0.5, rs);
        let k: f32 = relief * rs * near_r;
        gx += q.g.x * k;
        gz += q.g.y * k;
        lab = mix(lab, q.lab, near_r);
    }
    if near_s > 0.0 {
        let q: Filtered = filtered_soil(xz, max(foot, ss / 768.0) * 0.5, ss);
        let k: f32 = relief * ss * near_s;
        gx += q.g.x * k;
        gz += q.g.y * k;
        lab = mix(lab, q.lab, near_s);
    }
    // The green: the cover material where the ground is not rock, below the
    // tree line (veg.x, fading over 200 m) and as far as the place is damp
    // enough (veg.y).
    let cover_w: f32 = params.veg.y * (1.0 - rock_w) * sat((params.veg.x - h0) / 200.0 + 0.5);
    if cover_w > 0.0 {
        let cs: f32 = params.veg.z;
        let near_c: f32 = sat(2.0 - foot * 96.0 / cs);
        var cl: vec3<f32> = params.cover_m.xyz;
        if near_c > 0.0 {
            let q: Filtered = filtered_cover(xz, max(foot, cs / 768.0) * 0.5, cs);
            let k: f32 = relief * cs * near_c * cover_w;
            gx += q.g.x * k;
            gz += q.g.y * k;
            cl = mix(cl, q.lab, near_c);
        }
        lab = mix(lab, cl, cover_w);
    }
    var c: vec3<f32> = linear_of(lab);
    // The world's own hue: each material's lightness and pattern, its colour
    // drawn toward the tint (rust on Mars, grey on the Moon) by tint.w.
    let lum: f32 = dot(c, vec3<f32>(0.2126, 0.7152, 0.0722));
    c = mix(c, lum * params.tint.xyz, params.tint.w);
    // Snow high, where it lies; water at the fit's sea.
    let snow: f32 = params.place.z * sat((h0 - params.mat.w) / 300.0 + 0.5) * (1.0 - sat((slope - 0.7) / 0.4));
    c = mix(c, vec3<f32>(0.85, 0.86, 0.88), snow);
    let water: f32 = params.place.w * (1.0 - sat((h0 - sea_m(xz)) / 4.0));
    c = mix(c, vec3<f32>(0.01, 0.035, 0.07), water);
    out.normal = normalize(vec3<f32>(-gx * (1.0 - water), 1.0, -gz * (1.0 - water)));
    out.base_color = c;
    out.roughness = mix(0.92, 0.08, water);
    out.metallic = 0.0;
    return out;
}`;

/**
 * The grid of one ring, in cells: positions (2M+1)² at integer (i, 0, j),
 * then a skirt: each outer-edge vertex again at y -1, which the vertex hook
 * hangs below the edge (the rings' T-junctions otherwise leak a pixel here
 * and there). Nine index sets by its hole's offset.
 */
function ringGeometry() {
    const n = 2 * M + 1;
    const rim = [];
    for (let i = 0; i < 2 * M; i++) rim.push([i, 0]);
    for (let j = 0; j < 2 * M; j++) rim.push([2 * M, j]);
    for (let i = 2 * M; i > 0; i--) rim.push([i, 2 * M]);
    for (let j = 2 * M; j > 0; j--) rim.push([0, j]);
    const positions = new Float32Array((n * n + rim.length) * 3);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) positions.set([i - M, 0, j - M], 3 * (j * n + i));
    rim.forEach(([i, j], k) => positions.set([i - M, -1, j - M], 3 * (n * n + k)));
    const skirt = [];
    for (let k = 0; k < rim.length; k++) {
        const [i0, j0] = rim[k], [i1, j1] = rim[(k + 1) % rim.length];
        const a = j0 * n + i0, b = j1 * n + i1, a2 = n * n + k, b2 = n * n + (k + 1) % rim.length;
        skirt.push(a, b, a2, b, b2, a2);
    }
    const cells = (hole) => {
        const idx = [...skirt];
        for (let j = 0; j < 2 * M; j++) {
            for (let i = 0; i < 2 * M; i++) {
                const x = i - M, z = j - M;
                if (hole && x >= hole[0] - M / 2 && x < hole[0] + M / 2 && z >= hole[1] - M / 2 && z < hole[1] + M / 2) continue;
                const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
                idx.push(a, c, b, b, c, d);
            }
        }
        return new Uint32Array(idx);
    };
    const holes = {};
    for (const ox of [-1, 0, 1]) for (const oz of [-1, 0, 1]) holes[ox + ',' + oz] = cells([ox, oz]);
    const normals = new Float32Array(positions.length);
    for (let k = 0; k < positions.length / 3; k++) normals[3 * k + 1] = 1;
    return { positions, normals, full: cells(null), holes };
}

/**
 * The world in `scene`. land: {src, knobs, tile (m)}; rock, soil, cover:
 * {src, knobs, mean (Oklab), size (m)} (cover, the green, defaults to the
 * soil); trees: {line (m), green (0 to 1)}, no green by default. update(x, z)
 * each frame with the camera's ground position.
 */
export function createWorld(scene, { land, rock, soil, cover = soil, trees = { line: -1e6, green: 0 }, pixelAngle = 0.0008, relief = 0.03, snow = true, water = true, tint = [1, 1, 1, 0], radius = 6371000, snowline = 4600 }) {
    const geo = ringGeometry();
    const modules = {
        land: generatorModule(land.src, land.knobs, 'land'),
        rock: generatorModule(rock.src, rock.knobs, 'rock'),
        soil: generatorModule(soil.src, soil.knobs, 'soil'),
        cover: generatorModule(cover.src, cover.knobs, 'cover'),
    };
    const shared = {
        place: [land.tile, pixelAngle, snow ? 1 : 0, water ? 1 : 0], rock_m: [...rock.mean, 0], soil_m: [...soil.mean, 0],
        mat: [rock.size, soil.size, relief, snowline], tint, eye: [0, 0, radius, 0], grid: [0, 0, 1, 0], seas: [0, 0, 0, 0],
        cover_m: [...cover.mean, 0], veg: [trees.line, trees.green, cover.size, 0],
    };
    let blend = false;
    const rings = [];
    const shade = (r) => r.node.setShader({ module: hookSource(blend), file: 'world.bk', modules, uniforms: { ...shared, lvl: [r.centre[0] || 0, r.centre[1] || 0, r.c, M] } });
    for (let k = 0; k < LEVELS; k++) {
        const c = CELL0 * 2 ** k;
        const indices = k === 0 ? geo.full : geo.holes['0,0'];
        const node = scene.createMesh({ positions: geo.positions, normals: geo.normals, indices, color: [1, 1, 1], roughness: 0.9, doubleSided: true, castsShadow: true, receivesShadow: true });
        node.scale = [c, 1, c];
        node.cullMargin = 9000;
        const r = { node, c, hole: k === 0 ? null : '0,0', centre: [NaN, NaN] };
        shade(r);
        rings.push(r);
    }
    const setLook = (tile, look) => {
        shared.place = [tile, pixelAngle, look.snow ?? snow ? 1 : 0, look.water ?? water ? 1 : 0];
        if (look.tint) shared.tint = look.tint;
        if (look.radius) shared.eye = [shared.eye[0], shared.eye[1], look.radius, 0];
    };
    return {
        rings, modules,
        /**
         * New land and look without a new world: land {src, knobs, tile};
         * look {snow, water, tint, radius}. Each ring's hook is set again
         * with the land module rewritten at the knobs.
         */
        setLand(next, look = {}) {
            for (const k of ['land0', 'land1', 'land2', 'land3']) delete modules[k];
            modules.land = generatorModule(next.src, next.knobs, 'land');
            blend = false;
            setLook(next.tile, look);
            for (const r of rings) shade(r);
        },
        /**
         * Four lands at the corners of a cell, blended by position:
         * corners [{src, knobs, sea (m)}] x 4 (north-west, north-east,
         * south-west, south-east; sea each corner's sea level, a dry one's
         * under its land), the cell's north-west corner (x, z) and side (m),
         * the tile the four were fitted on; look as setLand's.
         */
        setCorners(corners, x, z, side, tile, look = {}) {
            delete modules.land;
            corners.forEach((c, i) => { modules[`land${i}`] = generatorModule(c.src, c.knobs, `land${i}`); });
            blend = true;
            shared.grid = [x, z, side, 0];
            shared.seas = corners.map((c) => c.sea);
            setLook(tile, look);
            for (const r of rings) shade(r);
        },
        /** Snow down to `m` metres (the middle of a 300 m fade). */
        setSnowline(m) {
            if (shared.mat[3] === m) return;
            shared.mat = [shared.mat[0], shared.mat[1], shared.mat[2], m];
            for (const r of rings) r.node.setShaderUniform('mat', shared.mat);
        },
        /** The green below `line` metres, as far as `green` (0 to 1). */
        setTrees(line, green) {
            if (shared.veg[0] === line && shared.veg[1] === green) return;
            shared.veg = [line, green, shared.veg[2], 0];
            for (const r of rings) r.node.setShaderUniform('veg', shared.veg);
        },
        /** Rings about (x, z): each snapped to twice its cell, its hole where the finer ring lies. */
        update(x, z) {
            shared.eye = [x, z, shared.eye[2], 0];
            for (const r of rings) r.node.setShaderUniform('eye', shared.eye);
            let prev = null;
            for (const r of rings) {
                const s = 2 * r.c;
                const cx = Math.round(x / s) * s, cz = Math.round(z / s) * s;
                if (prev) {
                    const hole = `${Math.round((prev[0] - cx) / r.c)},${Math.round((prev[1] - cz) / r.c)}`;
                    if (hole !== r.hole) {
                        r.hole = hole;
                        r.node.updateMesh({ positions: geo.positions, normals: geo.normals, indices: geo.holes[hole] });
                    }
                }
                if (cx !== r.centre[0] || cz !== r.centre[1]) {
                    r.centre = [cx, cz];
                    r.node.position = [cx, 0, cz];
                    r.node.setShaderUniform('lvl', [cx, cz, r.c, M]);
                }
                prev = [cx, cz];
            }
        },
        destroy() { for (const r of rings) r.node.destroy(); },
    };
}
