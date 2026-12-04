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
//
// On the real map (setMap) the land's shape is a body's own heights instead,
// a texel a raster pixel, and the fit gives only its octaves finer than the
// map's, scaled by how rough the real land is there; the sea is at 0.
import { generatorModule } from "/lib/match/modules.js";
import { FINE_BK } from "/app/fine.js";

export const LEVELS = 19, M = 64, CELL0 = 0.25;

// `name(u, n)`: texture `tex`'s .xy at u (0 to 1 across its n.x by n.y
// texels), Catmull-Rom over its texels read nearest.
const catmullRom = (name, tex) => `
fn ${name}(u: vec2<f32>, n: vec2<f32>) -> vec2<f32> {
    let f: vec2<f32> = u * n - vec2<f32>(0.5, 0.5);
    let i: vec2<f32> = floor(f);
    let wx: vec4<f32> = cr(f.x - i.x);
    let wy: vec4<f32> = cr(f.y - i.y);
    var r: vec2<f32> = vec2<f32>(0.0, 0.0);
    for b in 0..4 {
        var row: vec2<f32> = vec2<f32>(0.0, 0.0);
        for a in 0..4 {
            let uv: vec2<f32> = (i + vec2<f32>(f32(a) - 0.5, f32(b) - 0.5)) / n;
            row += wx[a] * ${tex}.sample_lod(custom::nearest, uv, 0.0).xy;
        }
        r += wy[b] * row;
    }
    return r;
}`;

// The hook, for the land as its fit alone (`one`) or (`map`) the real land's
// shape from a map of its heights, the fit giving all that is finer.
const hookSource = (mode) => `
module hook;
import mesh;
import land;
${mode === 'map' ? 'import custom;' : ''}
import rock;
import soil;
import cover;
struct Params { lvl: vec4<f32>, place: vec4<f32>, rock_m: vec4<f32>, soil_m: vec4<f32>, mat: vec4<f32>, tint: vec4<f32>, eye: vec4<f32>, grid: vec4<f32>, cover_m: vec4<f32>, veg: vec4<f32>, fq: vec4<f32>, fo: vec4<f32>, fnx: vec4<f32>, fny: vec4<f32>, colour: vec4<f32>, clouds: vec4<f32>, outer: vec4<f32>, cnear: vec4<f32> }
@binding(4, 0) var params: uniform<Params>;
${mode === 'map' ? '@binding(4, 1) var realmap: texture2d<vec4<f32>>;\n@binding(4, 3) var realcolour: texture2d<vec4<f32>>;\n@binding(4, 4) var realcolour2: texture2d<vec4<f32>>;\n@binding(4, 5) var realclouds: texture2d<vec4<f32>>;\n@binding(4, 6) var outermap: texture2d<vec4<f32>>;\n@binding(4, 7) var outercolour: texture2d<vec4<f32>>;\n@binding(4, 8) var outerclouds: texture2d<vec4<f32>>;\n@binding(4, 2) var nearclouds: texture2d<vec4<f32>>;' : ''}
// lvl: the ring's centre x, z (m), its cell (m), M; place: the tile's width
// (m) the land was fitted on, a pixel's angle (rad), whether it has snow and
// water (1 or 0: the Moon and Mars have neither); rock_m, soil_m: each
// material's mean Oklab; mat: rock's swatch side (m), soil's, the relief (m of
// height per unit, per m of swatch); tint: a hue (linear, luminance 1) and how
// far the ground is drawn to it.

${mode === 'map' ? `
// The real land's shape from the map (grid.xy its north-west corner, grid.z
// its side, m, grid.w its texels across; .x the height, km, .y how rough the
// real land is there against the place as a whole), and the fit's octaves
// finer than the map as rough as that. The sea where the map is under 0.
//
// The map read texel by texel and interpolated Catmull-Rom here: the
// hardware's bilinear weights are 8-bit fractions, which stair a 1.85 km
// texel's slope in 7 m steps, and bilinear creases the land at every texel.
fn cr(t: f32) -> vec4<f32> {
    let t2: f32 = t * t;
    let t3: f32 = t2 * t;
    return vec4<f32>(-0.5 * t3 + t2 - 0.5 * t, 1.5 * t3 - 2.5 * t2 + 1.0, -1.5 * t3 + 2.0 * t2 + 0.5 * t, 0.5 * t3 - 0.5 * t2);
}

${catmullRom('map_at', 'realmap')}
${catmullRom('outer_at', 'outermap')}

// The outer map (outer: its north-west corner, side, texels; side 0 with
// none): the same land, colour and clouds coarser and wider, to the horizon
// from orbit. The map's weight at a point: 1 within it, falling to 0 over
// its last 8 texels (1 everywhere with no outer map, the map's edge held).
fn inner_w(xz: vec2<f32>) -> f32 {
    if params.outer.z <= 0.0 { return 1.0; }
    let uv: vec2<f32> = (xz - params.grid.xy) / params.grid.z;
    let e: f32 = min(min(uv.x, uv.y), min(1.0 - uv.x, 1.0 - uv.y)) * params.grid.w;
    return clamp(e / 8.0, 0.0, 1.0);
}

fn map_any(xz: vec2<f32>) -> vec2<f32> {
    let w: f32 = inner_w(xz);
    var m: vec2<f32> = vec2<f32>(0.0, 0.0);
    if w > 0.0 { m = map_at((xz - params.grid.xy) / params.grid.z, params.grid.ww); }
    if w < 1.0 { m = mix(outer_at((xz - params.outer.xy) / params.outer.z, params.outer.ww), m, w); }
    return m;
}

// The real colour (Oklab) and the lights at night (.w) at a ground point.
fn colour_any(xz: vec2<f32>) -> vec4<f32> {
    let w: f32 = inner_w(xz);
    var c: vec4<f32> = vec4<f32>(0.0);
    if w > 0.0 {
        let cuv: vec2<f32> = (xz - params.grid.xy) / params.grid.z;
        c = mix(realcolour.sample_lod(custom::linear, cuv, 0.0), realcolour2.sample_lod(custom::linear, cuv, 0.0), params.colour.y);
    }
    if w < 1.0 { c = mix(outercolour.sample_lod(custom::linear, (xz - params.outer.xy) / params.outer.z, 0.0), c, w); }
    return c;
}

// The day's cloud cover at a ground point (the finer cover about the eye,
// cnear as outer, over the map's past its last 32 texels).
fn clouds_any(xz: vec2<f32>) -> f32 {
    let w: f32 = inner_w(xz);
    var c: f32 = 0.0;
    if w > 0.0 { c = realclouds.sample_lod(custom::linear, (xz - params.grid.xy) / params.grid.z, 0.0).x; }
    if w < 1.0 { c = mix(outerclouds.sample_lod(custom::linear, (xz - params.outer.xy) / params.outer.z, 0.0).x, c, w); }
    if params.cnear.z > 0.0 {
        let nu: vec2<f32> = (xz - params.cnear.xy) / params.cnear.z;
        let wn: f32 = clamp(min(min(nu.x, nu.y), min(1.0 - nu.x, 1.0 - nu.y)) * params.cnear.w / 32.0, 0.0, 1.0);
        if wn > 0.0 { c = mix(c, nearclouds.sample_lod(custom::linear, nu, 0.0).x, wn); }
    }
    return c;
}

// Where the world has them (fq.z), the 30 m tiles about the eye (fine.js),
// faded in where they meet the map; fq.w the first of the fit's octaves finer
// than them.
${FINE_BK}

fn land_m(xz: vec2<f32>, fine: f32) -> f32 {
    let m: vec2<f32> = map_any(xz);
    var h: f32 = m.x;
    var lo: f32 = 0.0;
    let q: vec2<f32> = fine_at(xz);
    if q.y > 0.0 {
        h = mix(h, q.x, q.y);
        lo = q.y * params.fq.w;
    }
    if fine > lo {
        h += max(m.y, 0.0) * land::detail_band(xz / params.place.x, lo, fine);
    }
    return h * 1000.0;
}

fn sea_m(xz: vec2<f32>) -> f32 {
    return 0.0;
}

// The sea's depth (m) from the map's bathymetry (the 30 m tiles read the sea
// as 0: their coast, the map's floor).
fn depth_m(xz: vec2<f32>, h0: f32) -> f32 {
    let m: vec2<f32> = map_any(xz);
    return max(-m.x * 1000.0, -h0);
}` : `
fn land_m(xz: vec2<f32>, fine: f32) -> f32 {
    return land::height_detail(xz / params.place.x, fine) * 1000.0;
}

fn sea_m(xz: vec2<f32>) -> f32 {
    return land::SEA * 1000.0;
}

fn depth_m(xz: vec2<f32>, h0: f32) -> f32 {
    return 200.0;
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

fn hash2(p: vec2<f32>) -> f32 { return fract(sin(dot(p, vec2<f32>(127.1, 311.7))) * 43758.5453); }

// Lights smaller than a pixel, as a camera sees them: a cell a pixel across
// lit by one at four times the mean, one cell in four, so it keeps the
// mean (1). Cells of the two powers of two about the footprint, crossfaded,
// so none pops as the eye moves.
fn sparkle(xz: vec2<f32>, foot: f32) -> f32 {
    let l: f32 = log2(max(foot, 1.0) / 2.0);
    let l0: f32 = floor(l);
    let c0: f32 = 2.0 * exp2(l0);
    let a: f32 = select(hash2(floor(xz / c0) + l0 * 13.1) < 0.25, 4.0, 0.0);
    let b: f32 = select(hash2(floor(xz / (2.0 * c0)) + (l0 + 1.0) * 13.1) < 0.25, 4.0, 0.0);
    return mix(a, b, l - l0);
}

// A street's light across it (d metres off its middle, w its half-width)
// and along it (s metres along): a lamp every 35 m, a glow between.
fn street_light(d: f32, s: f32, w: f32, lamp_w: f32) -> f32 {
    let a: f32 = (fract(s / 35.0) - 0.5) * 35.0;
    return exp(-(d * d) / (w * w)) * (0.25 + 0.75 * exp(-(a * a) / (lamp_w * lamp_w)));
}

// A town's lights at night where Black Marble sees light (its pixels 3 km
// across): side streets on a grid of 180 m blocks and an arterial every 8th,
// brighter and wider, each a chain of lamps; a few blocks unlit; the
// buildings' windows and yards as points, scattered in 30 m cells, each
// block's lit share and each point's brightness its own. The arterials'
// sodium orange, the side streets' LED white, the points either. Over a
// pixel two blocks wide it is their mean (about 1, a warm white) as sparkle.
fn town_lights(xz: vec2<f32>, foot: f32, view_y: f32) -> vec3<f32> {
    let B: f32 = 180.0;
    let g: vec2<f32> = xz / B;
    let cell: vec2<f32> = floor(g);
    let f: vec2<f32> = g - cell;
    let lamp_w: f32 = max(3.5, foot);
    let dx: f32 = min(f.x, 1.0 - f.x) * B;
    let dz: f32 = min(f.y, 1.0 - f.y) * B;
    // The street a block's edge lies on: an arterial every 8th.
    let ex: f32 = select(f.x < 0.5, cell.x, cell.x + 1.0);
    let ez: f32 = select(f.y < 0.5, cell.y, cell.y + 1.0);
    let art_x: bool = fract(ex / 8.0) < 0.01;
    let art_z: bool = fract(ez / 8.0) < 0.01;
    let wx: f32 = max(select(art_x, 8.0, 4.0), foot);
    let wz: f32 = max(select(art_z, 8.0, 4.0), foot);
    let sodium: vec3<f32> = vec3<f32>(1.0, 0.55, 0.2);
    let led: vec3<f32> = vec3<f32>(0.95, 0.9, 0.8);
    let sx: f32 = street_light(dx, xz.y, wx, lamp_w) * select(art_x, 1.6, 0.6);
    let sz: f32 = street_light(dz, xz.x, wz, lamp_w) * select(art_z, 1.6, 0.6);
    let street: vec3<f32> = select(sx > sz, sx * select(art_x, sodium, led), sz * select(art_z, sodium, led));
    let block: f32 = hash2(cell);
    let on: f32 = select(block < 0.18, 0.1, 1.0);
    let q: vec2<f32> = xz / 30.0;
    let qc: vec2<f32> = floor(q);
    let pt: vec2<f32> = (q - qc - (vec2<f32>(hash2(qc + 3.1), hash2(qc + 7.7)) * 0.8 + 0.1)) * 30.0;
    let dot_on: f32 = select(hash2(qc) < 0.1 + 0.4 * block, 0.3 + 0.7 * hash2(qc + 11.3), 0.0);
    let r: f32 = max(2.5, foot);
    let point: f32 = dot_on * exp(-dot(pt, pt) / (r * r));
    // Their mean over the grid, about (the lamps' share of a street's light
    // times its width's, the points' by their lit share and size).
    let lamps: f32 = 0.25 + 0.75 * lamp_w * 1.7725 / 35.0;
    let mean: f32 = 2.0 * 1.7725 / B * lamps * (0.6 * max(4.0, foot) * 0.875 + 1.6 * max(8.0, foot) * 0.125) + 0.3 * 0.65 * 3.1416 * r * r / 900.0;
    let p: vec3<f32> = (street + point * mix(sodium, led, hash2(qc + 5.9))) * (2.0 * on / mean);
    // (Its cells square on the ground, sized between the pixel's footprint
    // across and along the view, foot * view_y and foot.)
    return mix(p, vec3<f32>(0.97, 0.75, 0.5) * sparkle(xz, foot * sqrt(view_y)), sat((foot - 0.5 * B) / (1.5 * B)));
}

// The same town by day, as a factor on the ground's colour: the streets of
// town_lights' grid in asphalt (4 m side streets, 8 m arterials) edged with
// pale pavement, the blocks between in 25 m lots, each a roof inset in its
// yard (light concrete, grey, a faded terracotta; built to the lot's edges
// on a block built over, more of them where the light is bright) and a tree's dark crown beside
// it. Divided by its mean, so from afar (a pixel past a lot, the lots their
// mean) it is 1 and the satellite's colour stands.
fn town_ground(xz: vec2<f32>, foot: f32, lit: f32) -> vec3<f32> {
    let B: f32 = 180.0;
    let g: vec2<f32> = xz / B;
    let cell: vec2<f32> = floor(g);
    // A block built over (shops, offices, warehouses) or houses in yards: a
    // quarter of the blocks where the light is brightest, fewer where dim.
    let dense: f32 = select(hash2(cell + 29.0) < 0.3 * lit, 1.0, 0.1);
    let f: vec2<f32> = g - cell;
    let dx: f32 = min(f.x, 1.0 - f.x) * B;
    let dz: f32 = min(f.y, 1.0 - f.y) * B;
    let ex: f32 = select(f.x < 0.5, cell.x, cell.x + 1.0);
    let ez: f32 = select(f.y < 0.5, cell.y, cell.y + 1.0);
    let wx: f32 = select(fract(ex / 8.0) < 0.01, 8.0, 4.0);
    let wz: f32 = select(fract(ez / 8.0) < 0.01, 8.0, 4.0);
    // A street's cover across a pixel: its edge softened by the footprint.
    let sx: f32 = sat((wx - dx) / max(foot, 0.5) + 0.5);
    let sz: f32 = sat((wz - dz) / max(foot, 0.5) + 0.5);
    let street: f32 = max(sx, sz);
    let walk: f32 = sat((max(wx + 2.5 - dx, wz + 2.5 - dz)) / max(foot, 0.5) + 0.5) * (1.0 - street);
    let L: f32 = 25.0;
    let q: vec2<f32> = xz / L;
    let qc: vec2<f32> = floor(q);
    let u: vec2<f32> = (q - qc) * L;
    // The lot's dice, from two hashes: each value the next digits of one.
    let ha: f32 = hash2(qc + 41.3);
    let hb: f32 = hash2(qc + 12.7);
    let r1: vec4<f32> = fract(ha * vec4<f32>(1.0, 13.0, 157.0, 1931.0));
    let r2: vec4<f32> = fract(hb * vec4<f32>(1.0, 17.0, 211.0, 2357.0));
    let tone: f32 = r1.x;
    // The roof: a rectangle in the lot, larger where the town is dense.
    let fill: f32 = mix(0.4, 0.9, dense) + 0.1 * r1.y;
    let size: vec2<f32> = vec2<f32>(fill * (0.8 + 0.2 * r1.z), fill * (0.8 + 0.2 * r1.w)) * L;
    let off: vec2<f32> = (vec2<f32>(L) - size) * fract(r1.yz * 7.0);
    let inr: vec2<f32> = min(u - off, off + size - u);
    let in_roof: f32 = sat(min(inr.x, inr.y) / max(foot, 0.5) + 0.5);
    let concrete: vec3<f32> = vec3<f32>(0.40, 0.39, 0.37);
    let grey: vec3<f32> = vec3<f32>(0.22, 0.22, 0.22);
    let terracotta: vec3<f32> = vec3<f32>(0.30, 0.19, 0.14);
    let roof: vec3<f32> = select(tone < 0.45, mix(concrete, grey, fract(tone * 2.2)), select(tone < 0.8, grey, terracotta));
    let yard: vec3<f32> = mix(vec3<f32>(0.06, 0.09, 0.035), vec3<f32>(0.13, 0.13, 0.09), r2.x);
    // A tree's crown beside the roof (most lots out of the core), dark green.
    let tc: vec2<f32> = r2.yz * L;
    let tr: f32 = 2.5 + 3.0 * r2.w;
    let tree: f32 = select(fract(r2.x * 29.0) < 0.7 - 0.5 * dense, sat((tr - length(u - tc)) / max(foot, 0.5) + 0.5), 0.0);
    let crown: vec3<f32> = vec3<f32>(0.035, 0.055, 0.025);
    let lot: vec3<f32> = mix(mix(yard, roof, in_roof), crown, tree);
    let roof_m: vec3<f32> = 0.45 * concrete * 0.5 + 0.45 * grey * 0.5 + 0.35 * grey + 0.2 * terracotta;
    let fm: f32 = mix(0.4, 0.9, dense) + 0.05;
    let share: f32 = fm * fm * 0.81;
    let lot_mean: vec3<f32> = mix(mix(vec3<f32>(0.095, 0.11, 0.0625), roof_m, share), crown, 0.15 * (1.0 - dense));
    let lots: vec3<f32> = mix(lot, lot_mean, sat(foot / 8.0 - 1.0));
    let asphalt: vec3<f32> = vec3<f32>(0.07, 0.07, 0.075);
    let pavement: vec3<f32> = vec3<f32>(0.38, 0.37, 0.35);
    let p: vec3<f32> = mix(mix(lots, pavement, walk), asphalt, street);
    let ws: f32 = 2.0 * (0.875 * 4.0 + 0.125 * 8.0) / B;
    let mean: vec3<f32> = mix(mix(lot_mean, pavement, 2.0 * 2.0 * 2.5 / B), asphalt, ws);
    // Its own colours over its mean's lightness (the caller sets the
    // satellite's lightness on it), at 0.8 of the pattern's contrast.
    let ml: f32 = dot(mean, vec3<f32>(0.2126, 0.7152, 0.0722));
    return mix(mean, p, 0.8) / ml;
}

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
    // One evaluation; the slope from its change across the pixel against the
    // ground's (camera-relative: the ground's own coordinates are too large
    // for a millimetre's step in f32), a 2 x 2 solve.
    let h0: f32 = land_m(xz, fine);
    let hx: f32 = dpdx(h0);
    let hy: f32 = dpdy(h0);
    let ax: f32 = dpdx(v.world_pos.x);
    let az: f32 = dpdx(v.world_pos.z);
    let bx: f32 = dpdy(v.world_pos.x);
    let bz: f32 = dpdy(v.world_pos.z);
    let det: f32 = ax * bz - az * bx;
    var gx: f32 = 0.0;
    var gz: f32 = 0.0;
    if abs(det) > 1e-14 {
        gx = (hx * bz - az * hy) / det;
        gz = (ax * hy - hx * bx) / det;
    }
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
${mode === 'map' ? `
    // The real colour where the world has it (colour.x): the satellite's
    // Oklab at this point (a 1.85 km pixel; the months either side of the
    // day, colour.y of the way from the first) taken for the materials' mean
    // there, rock and soil each keeping its pattern and half its difference
    // from the other; the green its pattern alone (the satellite sees the
    // season's leaves, and their want).
    let rc: vec4<f32> = colour_any(xz);
    if params.colour.x > 0.0 {
        let sat_lab: vec3<f32> = rc.xyz;
        let place: vec3<f32> = mix(params.soil_m.xyz, params.rock_m.xyz, 0.5);
        let m: vec3<f32> = mix(mix(params.soil_m.xyz, params.rock_m.xyz, rock_w), place, 0.5);
        lab += params.colour.x * (sat_lab - mix(m, params.cover_m.xyz, cover_w));
    }` : ''}
    var c: vec3<f32> = linear_of(lab);
    // The world's own hue: each material's lightness and pattern, its colour
    // drawn toward the tint (rust on Mars, grey on the Moon) by tint.w.
    let lum: f32 = dot(c, vec3<f32>(0.2126, 0.7152, 0.0722));
    c = mix(c, lum * params.tint.xyz, params.tint.w);
${mode === 'map' ? `
    // A town by day where Black Marble sees one (its light past a
    // suburb's): town_ground's streets and lots over the satellite's colour.
    if params.colour.x > 0.0 && foot < 400.0 {
        let lit: f32 = rc.w;
        let town: f32 = smoothstep(0.03, 0.25, lit) * sat(4.0 - foot / 100.0) * sat(1.0 - slope * 2.0);
        if town > 0.0 {
            // The town's own colours at the satellite's lightness, a third of
            // its hue kept (the place's tone: a desert city's dust, a wet one's green).
            let t: vec3<f32> = town_ground(xz, foot, lit);
            let cl: f32 = dot(c, vec3<f32>(0.2126, 0.7152, 0.0722));
            c = mix(c, mix(cl * t, c * t, 0.3), town);
        }
    }` : ''}
    // Snow high, where it lies; water at the fit's sea.
    let snow: f32 = params.place.z * sat((h0 - params.mat.w) / 300.0 + 0.5) * (1.0 - sat((slope - 0.7) / 0.4));
    c = mix(c, vec3<f32>(0.85, 0.86, 0.88), snow);
    let water: f32 = params.place.w * (1.0 - sat((h0 - sea_m(xz)) / 4.0));
    if water > 0.0 {
        // The sea's colour by its depth: over a light floor a metre or two
        // down, turquoise; the floor's light gone by some 40 m, the open
        // sea's blue-black. The light a depth lets back falls as e^(-d/9).
        let d: f32 = max(depth_m(xz, h0), 0.0);
        let back: f32 = exp(-d / 9.0);
        let sea: vec3<f32> = mix(vec3<f32>(0.006, 0.025, 0.06), vec3<f32>(0.06, 0.32, 0.30), back);
        c = mix(c, sea, water);
    }
${mode === 'map' ? `
    // The lights at night (the colour map's fourth channel, Black Marble's
    // radiance) as a town's (town_lights), colour.z the night's gain (0 by
    // day), none on the water.
    if params.colour.z > 0.0 {
        let lights: f32 = rc.w;
        out.emissive = town_lights(xz, foot, view_y) * (lights * params.colour.z * (1.0 - water));
    }` : ''}
${mode === 'map' ? `
    // The day's clouds' shadow (clouds.w, their deck's middle height, 0 with
    // none): the cover where the sun's ray from here meets the deck, which
    // passes as much sun as the deck passes there (half a full cover's
    // optical depth of 2, its edges soft at the map's texel). The sun the
    // deck stops is not all lost: some 30% comes through it scattered, grey
    // (the sun's colour), the light under an overcast; and the blue sky
    // above it is hidden by the cover overhead.
    if params.clouds.w > 0.0 {
        let ts: vec3<f32> = s.to_sun;
        let up: f32 = max(params.clouds.w - h0, 0.0) / max(ts.y, 0.1);
        let cov: f32 = clouds_any(xz + ts.xz * up);
        let direct: f32 = exp(-4.0 * cov * cov);
        out.sun_visibility = s.sun_visibility * direct + 0.3 * (1.0 - direct);
        out.sky_visibility = s.sky_visibility * (1.0 - 0.8 * clouds_any(xz));
    }` : ''}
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
        mat: [rock.size, soil.size, relief, snowline], tint, eye: [0, 0, radius, 0], grid: [0, 0, 1, 1],
        cover_m: [...cover.mean, 0], veg: [trees.line, trees.green, cover.size, 0], fq: [0, 0, 0, 0], fo: [0, 0, 1, 1], fnx: [0, 0, 0, 0], fny: [0, 0, 0, 0], colour: [0, 0, 0, 0], clouds: [0, 0, 0, 0], outer: [0, 0, 0, 1], cnear: [0, 0, 0, 1],
    };
    // A world with no colour binds a texel of none in its place.
    const NO_COLOUR = { data: new Float32Array(4), width: 1, height: 1, channels: 4 };
    let mode = 'one', map = null, fine = null, colourMap = NO_COLOUR, colourMap2 = NO_COLOUR, cloudMap = NO_COLOUR;
    let outerMap = NO_COLOUR, outerColour = NO_COLOUR, outerClouds = NO_COLOUR, nearClouds = NO_COLOUR;
    const rings = [];
    const shade = (r) => {
        r.node.setShader({ module: hookSource(mode), file: 'world.bk', modules, uniforms: { ...shared, lvl: [r.centre[0] || 0, r.centre[1] || 0, r.c, M] } });
        if (mode === 'map') {
            r.node.setShaderTexture('realmap', map);
            r.node.setShaderBuffer('finebuf', fine ? fine.buffer : null);
            r.node.setShaderTexture('realcolour', colourMap);
            r.node.setShaderTexture('realcolour2', colourMap2);
            r.node.setShaderTexture('realclouds', cloudMap);
            r.node.setShaderTexture('outermap', outerMap);
            r.node.setShaderTexture('outercolour', outerColour);
            r.node.setShaderTexture('outerclouds', outerClouds);
            r.node.setShaderTexture('nearclouds', nearClouds);
        }
    };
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
            modules.land = generatorModule(next.src, next.knobs, 'land');
            mode = 'one';
            setLook(next.tile, look);
            for (const r of rings) shade(r);
        },
        /**
         * The real land: a map of n by n texels (data: height km and
         * roughness, interleaved) whose north-west corner is at (x, z),
         * `side` metres across, with `land` {src, knobs, tile} giving what is
         * finer than it; look as setLand's (water at 0). `mosaic`, if given,
         * the 30 m tiles about the eye (fine.js createFine), nested in it as
         * they arrive. `colour`, if given, the real colour over the same grid
         * as the map: {data (Oklab L, a, b, 1 per texel), n}; setColour
         * changes it.
         */
        setMap({ data, n, x, z, side }, next, look = {}, mosaic = null, colour = null) {
            colourMap = colourMap2 = colour ? { data: colour.data, width: colour.n, height: colour.n, channels: 4 } : NO_COLOUR;
            shared.colour = [colour ? 1 : 0, 0, 0, 0];
            modules.land = generatorModule(next.src, next.knobs, 'land');
            mode = 'map';
            outerMap = outerColour = outerClouds = nearClouds = NO_COLOUR;
            shared.outer = [0, 0, 0, 1];
            shared.cnear = [0, 0, 0, 1];
            map = { data, width: n, height: n, channels: 2 };
            shared.grid = [x, z, side, n];
            fine = mosaic;
            const fineUniforms = () => {
                const u = fine ? fine.uniforms() : { fq: [0, 0, 0, 0], fo: [0, 0, 1, 1], fnx: [0, 0, 0, 0], fny: [0, 0, 0, 0] };
                // The fit's octaves from those waves 3.5 of the tiles' texels long.
                u.fq[3] = fine ? Math.log2(next.tile / (128 * 3.5 * fine.texel)) : 0;
                Object.assign(shared, u);
                return u;
            };
            fineUniforms();
            if (fine) {
                fine.onChange.add(() => {
                    if (fine !== mosaic) return;
                    const u = fineUniforms();
                    for (const r of rings) for (const [k, v] of Object.entries(u)) r.node.setShaderUniform(k, v);
                });
            }
            setLook(next.tile, look);
            for (const r of rings) shade(r);
        },
        /**
         * The real colour `t` of the way from `a` to `b` (each {data, n} as
         * setMap's colour; the same objects again only move t).
         */
        setColour(a, b, t) {
            if (mode !== 'map') return;
            if (colourMap.data !== a.data || colourMap2.data !== b.data) {
                colourMap = { data: a.data, width: a.n, height: a.n, channels: 4 };
                colourMap2 = { data: b.data, width: b.n, height: b.n, channels: 4 };
                for (const r of rings) {
                    r.node.setShaderTexture('realcolour', colourMap);
                    r.node.setShaderTexture('realcolour2', colourMap2);
                }
            }
            shared.colour = [1, t, shared.colour[2], 0];
            for (const r of rings) r.node.setShaderUniform('colour', shared.colour);
        },
        /** The lights at night at `gain` (0 by day): the colour map's fourth channel as light. */
        setNight(gain) {
            if (mode !== 'map' || shared.colour[2] === gain) return;
            shared.colour = [shared.colour[0], shared.colour[1], gain, 0];
            for (const r of rings) r.node.setShaderUniform('colour', shared.colour);
        },
        /**
         * The day's clouds' shadows: `cover` (n by n, 0 to 1, on the colour
         * map's grid) of a deck whose middle is `height` metres up; null, none.
         */
        setClouds(cover, height = 3000) {
            if (mode !== 'map') return;
            if (cover) {
                const rgba = new Float32Array(cover.n * cover.n * 4);
                for (let k = 0; k < cover.n * cover.n; k++) rgba[4 * k] = cover.data[k];
                cloudMap = { data: rgba, width: cover.n, height: cover.n, channels: 4 };
            } else cloudMap = NO_COLOUR;
            shared.clouds = [0, 0, 0, cover ? height : 0];
            for (const r of rings) {
                r.node.setShaderTexture('realclouds', cloudMap);
                r.node.setShaderUniform('clouds', shared.clouds);
            }
        },
        /**
         * The outer map about the map, coarser and wider, read past the map's
         * edge (blending in over its last 8 texels): `land` {data (height km
         * and roughness, interleaved), n, x, z, side} as setMap's, `colour`
         * {data (Oklab and lights, 4 a texel)} and `clouds` {data (one a
         * texel)} on its grid, each null for none and undefined to keep what
         * it has; setOuter(null) none at all.
         */
        setOuter(land, colour, clouds) {
            if (mode !== 'map') return;
            if (land) {
                outerMap = { data: land.data, width: land.n, height: land.n, channels: 2 };
                shared.outer = [land.x, land.z, land.side, land.n];
            } else {
                outerMap = NO_COLOUR;
                shared.outer = [0, 0, 0, 1];
            }
            if (colour !== undefined) outerColour = colour && land ? { data: colour.data, width: land.n, height: land.n, channels: 4 } : NO_COLOUR;
            if (clouds !== undefined) {
                if (clouds && land) {
                    const rgba = new Float32Array(land.n * land.n * 4);
                    for (let k = 0; k < land.n * land.n; k++) rgba[4 * k] = clouds.data[k];
                    outerClouds = { data: rgba, width: land.n, height: land.n, channels: 4 };
                } else outerClouds = NO_COLOUR;
            }
            for (const r of rings) {
                r.node.setShaderUniform('outer', shared.outer);
                r.node.setShaderTexture('outermap', outerMap);
                r.node.setShaderTexture('outercolour', outerColour);
                r.node.setShaderTexture('outerclouds', outerClouds);
            }
        },
        /**
         * The day's finer cloud cover about the eye, for the clouds' shadow:
         * `near` {data (one a texel), n, x, z, side}, or null for none.
         */
        setNearClouds(near) {
            if (mode !== 'map') return;
            if (near) {
                const rgba = new Float32Array(near.n * near.n * 4);
                for (let k = 0; k < near.n * near.n; k++) rgba[4 * k] = near.data[k];
                nearClouds = { data: rgba, width: near.n, height: near.n, channels: 4 };
                shared.cnear = [near.x, near.z, near.side, near.n];
            } else {
                nearClouds = NO_COLOUR;
                shared.cnear = [0, 0, 0, 1];
            }
            for (const r of rings) {
                r.node.setShaderUniform('cnear', shared.cnear);
                r.node.setShaderTexture('nearclouds', nearClouds);
            }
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
            if (mode === 'map' && fine) fine.update(x, z);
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
