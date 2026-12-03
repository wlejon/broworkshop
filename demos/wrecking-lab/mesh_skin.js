// demos/wrecking-lab/mesh_skin.js — Neural Architectural Mesh Skinning Organ (MeshDeformOrgan).
//
// Operates a continuous subdivided architectural bro.mesh.Mesh (~12k–20k vertices) guided by
// EITHER Wrecking Lab's fracture_organ (live hover denting, buckling & cracking at > 1,000 fps)
// OR live bro.dynamics cell collapse (smooth elastic-plastic denting on intact concrete frames +
// jump-gated brittle masonry separation & 3D tumbling on collapsing stone bridges/walls).
// Rendered zero-copy via setShaderBuffer with ZERO extra physics bodies (bodies === 1).

import { OrganResMLP, bkMlpSource, benchmarkWallMs } from "/lib/organ-kit.js";

export const SKIN_DIN = 16;
export const SKIN_DOUT = 6;
export const SKIN_HIDDEN = 32;

const KIND_ID = { footing: 0, column: 1, slab: 2, wall: 3, core: 4 };

const MLP_GEN = bkMlpSource([
    {
        name: 'mesh_skin',
        cIn: SKIN_DIN,
        cOut: SKIN_DOUT,
        hidden: SKIN_HIDDEN,
        storeQual: 'rw_store<f32, 1>',
        dstQual: 'rw_store<f32, 1>',
    },
]);
export const SKIN_WEIGHT_FLOATS = MLP_GEN.totalFloats;

// Analytical elastoplastic thin-shell buckling + Poisson lateral bulge + Voronoi mortar-crack oracle.
// Maps 16 local cage/strain/grain features -> [resDx, resDy, resDz, crackWidth, buckleRelief, stressGlow].
export function evalMeshSkinOracle(f, off = 0) {
    const cx = f[off + 0], cy = f[off + 1], cz = f[off + 2];
    const sx = f[off + 3], sy = f[off + 4], sz = f[off + 5];
    const prob = Math.max(0, Math.min(1, f[off + 6]));
    const dMag = Math.max(0, f[off + 7]);
    const nx = f[off + 8], ny = f[off + 9], nz = f[off + 10];
    const gx = f[off + 11], gy = f[off + 12], gz = f[off + 13];
    const hNorm = f[off + 14];
    const indent = f[off + 15];

    const strainMag = Math.hypot(sx, sy, sz);
    const act = Math.tanh(dMag * 1.15 + strainMag * 0.9 + prob * 1.35);

    // Elastoplastic concave cratering + outward Poisson buckling rim around the impact zone
    const rim = Math.max(0, dMag * (1.2 - Math.abs(indent))) * 0.14;
    const crater = Math.max(0, indent) * 0.16;
    const buckleN = (rim - crater) * (0.45 + 0.55 * prob);

    // Voronoi masonry spalling & mortar-joint fracture displacement along grain
    const spall = act * prob * (0.10 + 0.08 * strainMag);
    const resDx = Math.max(-0.65, Math.min(0.65, nx * buckleN + gx * spall + sx * 0.10));
    const resDy = Math.max(-0.65, Math.min(0.65, ny * buckleN + gy * spall - prob * act * 0.08 * (0.3 + hNorm) + sy * 0.10));
    const resDz = Math.max(-0.65, Math.min(0.65, nz * buckleN + gz * spall + sz * 0.10));

    // Mortar-joint crack width, surface micro-buckle relief, and structural stress glow
    const seam = Math.max(0, 1.0 - Math.abs(gx * 0.7 + gy * 0.5) * 1.35);
    const crackWidth = Math.max(0, Math.min(1, Math.tanh((strainMag * 0.85 + prob * 0.95) * (0.55 + 0.65 * seam))));
    const buckleRelief = Math.tanh((rim * 4.5 + strainMag * 0.9 * (gx - gz)) * (0.4 + 0.6 * prob));
    const stressGlow = Math.max(0, Math.min(1, Math.tanh(prob * 1.15 + Math.max(0, dMag - 0.15) * 0.55 + strainMag * 0.35)));
    return [resDx, resDy, resDz, crackWidth, buckleRelief, stressGlow];
}

const SKIN_COMPUTE_BK = /* brokernel */ `
${MLP_GEN.code}

fn qrot(q: vec4<f32>, v: vec3<f32>) -> vec3<f32> {
    let u = vec3<f32>(q.x, q.y, q.z);
    let t = cross(u, v) * 2.0;
    return v + t * q.w + cross(u, t);
}

fn cell_vert_disp(cellState: read_store<f32, 1>, ci: i32, restP: vec3<f32>) -> vec3<f32> {
    let cb = ci * 12;
    let disp = vec3<f32>(cellState[cb + 0], cellState[cb + 1], cellState[cb + 2]);
    let q = vec4<f32>(cellState[cb + 4], cellState[cb + 5], cellState[cb + 6], cellState[cb + 7]);
    let cRest = vec3<f32>(cellState[cb + 8], cellState[cb + 9], cellState[cb + 10]);
    let rel = restP - cRest;
    let rotDelta = qrot(q, rel) - rel;
    return disp + rotDelta;
}

// Pass 1: Evaluate MeshDeformOrgan (16 -> 32 -> 6) per architectural mesh vertex.
@kernel @grid(1)
fn k_mesh_skin_deform(g: grid<1>,
                      params: read_store<f32, 1>,
                      weights: read_store<f32, 1>,
                      vRest: read_store<f32, 1>,
                      vMeta: read_store<f32, 1>,
                      vGrain: read_store<f32, 1>,
                      vBind: read_store<f32, 1>,
                      cellState: read_store<f32, 1>,
                      skinFeat: rw_store<f32, 1>,
                      skinOut: rw_store<f32, 1>,
                      skinPos: write_store<f32, 1>,
                      skinAux: write_store<f32, 1>) {
    let vi = g.x() as i32;
    let nVerts = (params[0] + 0.5) as i32;
    if vi >= nVerts { return; }

    let previewMode = params[1];
    let v4 = vi * 4;
    let vb = vi * 8;
    let fb = vi * 16;
    let ob = vi * 6;

    let restP = vec3<f32>(vRest[v4 + 0], vRest[v4 + 1], vRest[v4 + 2]);
    let kindId = vRest[v4 + 3];
    let restN = vec3<f32>(vMeta[v4 + 0], vMeta[v4 + 1], vMeta[v4 + 2]);
    let hNorm = vMeta[v4 + 3];
    let grain = vec3<f32>(vGrain[v4 + 0], vGrain[v4 + 1], vGrain[v4 + 2]);
    let relief = vGrain[v4 + 3];

    let c0 = (vBind[vb + 0] + 0.5) as i32;
    let c1 = (vBind[vb + 1] + 0.5) as i32;
    let c2 = (vBind[vb + 2] + 0.5) as i32;
    let c3 = (vBind[vb + 3] + 0.5) as i32;
    let w0 = vBind[vb + 4];
    let w1 = vBind[vb + 5];
    let w2 = vBind[vb + 6];
    let w3 = vBind[vb + 7];

    // If primary cell is crushed/gone, collapse vertex cleanly onto its cell center
    if cellState[c0 * 12 + 11] > 0.5 {
        for (var k = 0; k < 16; k = k + 1) { skinFeat[fb + k] = 0.0; }
        for (var k = 0; k < 6; k = k + 1) { skinOut[ob + k] = 0.0; }
        let cr = vec3<f32>(cellState[c0 * 12 + 8], cellState[c0 * 12 + 9], cellState[c0 * 12 + 10]);
        skinPos[v4 + 0] = cr.x; skinPos[v4 + 1] = -20.0; skinPos[v4 + 2] = cr.z; skinPos[v4 + 3] = kindId;
        skinAux[v4 + 0] = 0.0; skinAux[v4 + 1] = 0.0; skinAux[v4 + 2] = 0.0; skinAux[v4 + 3] = 0.0;
        return;
    }

    let d0 = cell_vert_disp(cellState, c0, restP);
    let d1 = cell_vert_disp(cellState, c1, restP);
    let d2 = cell_vert_disp(cellState, c2, restP);
    let d3 = cell_vert_disp(cellState, c3, restP);

    // Jump-gated 4-cell skinning: seamless continuous skin when denting/sagging,
    // crisp brittle stone separation with ZERO rubber stretching when masonry blocks detach!
    let g1 = clamp(1.0 - (length(d1 - d0) - 0.30) * 2.5, 0.0, 1.0) * select(cellState[c1 * 12 + 11] > 0.5, 0.0, 1.0);
    let g2 = clamp(1.0 - (length(d2 - d0) - 0.30) * 2.5, 0.0, 1.0) * select(cellState[c2 * 12 + 11] > 0.5, 0.0, 1.0);
    let g3 = clamp(1.0 - (length(d3 - d0) - 0.30) * 2.5, 0.0, 1.0) * select(cellState[c3 * 12 + 11] > 0.5, 0.0, 1.0);
    let ew0 = max(0.001, w0);
    let ew1 = w1 * g1;
    let ew2 = w2 * g2;
    let ew3 = w3 * g3;
    let invW = 1.0 / (ew0 + ew1 + ew2 + ew3);

    let cageD = (d0 * ew0 + d1 * ew1 + d2 * ew2 + d3 * ew3) * invW;
    let strain = d0 - cageD;
    let prob = (cellState[c0 * 12 + 3] * ew0 + cellState[c1 * 12 + 3] * ew1
              + cellState[c2 * 12 + 3] * ew2 + cellState[c3 * 12 + 3] * ew3) * invW;
    let dMag = length(cageD);
    let strainLen = length(strain);
    let activeAmt = clamp(dMag * 2.5 + prob * 2.2 + strainLen * 2.5, 0.0, 1.0);

    // Fast path for untouched rest vertices (activeAmt == 0 -> exact zero neural residual)
    if activeAmt < 1e-4 {
        skinPos[v4 + 0] = restP.x;
        skinPos[v4 + 1] = restP.y;
        skinPos[v4 + 2] = restP.z;
        skinPos[v4 + 3] = kindId + clamp(relief * 0.5 + 0.25, 0.0, 0.45);
        skinAux[v4 + 0] = 0.0;
        skinAux[v4 + 1] = 0.0;
        skinAux[v4 + 2] = 0.0;
        skinAux[v4 + 3] = 0.0;
        return;
    }

    let indent = -dot(cageD, restN);

    skinFeat[fb + 0] = clamp(cageD.x * 0.35, -2.0, 2.0);
    skinFeat[fb + 1] = clamp(cageD.y * 0.35, -2.0, 2.0);
    skinFeat[fb + 2] = clamp(cageD.z * 0.35, -2.0, 2.0);
    skinFeat[fb + 3] = clamp(strain.x * 1.5, -2.0, 2.0);
    skinFeat[fb + 4] = clamp(strain.y * 1.5, -2.0, 2.0);
    skinFeat[fb + 5] = clamp(strain.z * 1.5, -2.0, 2.0);
    skinFeat[fb + 6] = clamp(prob, 0.0, 1.0);
    skinFeat[fb + 7] = clamp(dMag * 0.45, 0.0, 2.0);
    skinFeat[fb + 8] = restN.x;
    skinFeat[fb + 9] = restN.y;
    skinFeat[fb + 10] = restN.z;
    skinFeat[fb + 11] = grain.x;
    skinFeat[fb + 12] = grain.y;
    skinFeat[fb + 13] = grain.z;
    skinFeat[fb + 14] = hNorm;
    skinFeat[fb + 15] = clamp(indent * 0.65, -2.0, 2.0);

    eval_mesh_skin_write(skinFeat, fb, weights, skinOut, ob, 1);

    let resD = vec3<f32>(skinOut[ob + 0], skinOut[ob + 1], skinOut[ob + 2]) * activeAmt;
    let crackW = clamp(skinOut[ob + 3], 0.0, 1.0) * activeAmt;
    let buckleR = clamp(skinOut[ob + 4], -1.0, 1.0) * activeAmt;
    let stressG = clamp(skinOut[ob + 5], 0.0, 1.0) * activeAmt * select(previewMode > 0.5, 1.0, 0.16);

    var wp = restP + cageD + clamp(resD, vec3<f32>(-0.75), vec3<f32>(0.75));
    // Floor contact clamp so spalled debris rests cleanly on the ground plane
    wp.y = max(wp.y, -0.78);

    skinPos[v4 + 0] = wp.x;
    skinPos[v4 + 1] = wp.y;
    skinPos[v4 + 2] = wp.z;
    // Pack kindId (0..4) + normalized archRelief (0..0.45) in .w
    skinPos[v4 + 3] = kindId + clamp(relief * 0.5 + 0.25, 0.0, 0.45);
    skinAux[v4 + 0] = crackW;
    skinAux[v4 + 1] = buckleR;
    skinAux[v4 + 2] = stressG;
    skinAux[v4 + 3] = activeAmt;
}

// Pass 2: Recompute crisp deformed face normals from quad-grid neighbors + neural buckle relief.
@kernel @grid(1)
fn k_mesh_skin_normals(g: grid<1>,
                       params: read_store<f32, 1>,
                       vMeta: read_store<f32, 1>,
                       vGrain: read_store<f32, 1>,
                       vGrid: read_store<f32, 1>,
                       skinPos: read_store<f32, 1>,
                       skinAux: read_store<f32, 1>,
                       skinNrm: write_store<f32, 1>) {
    let vi = g.x() as i32;
    let nVerts = (params[0] + 0.5) as i32;
    if vi >= nVerts { return; }

    let v4 = vi * 4;
    let iL = (vGrid[v4 + 0] + 0.5) as i32;
    let iR = (vGrid[v4 + 1] + 0.5) as i32;
    let iU = (vGrid[v4 + 2] + 0.5) as i32;
    let iD = (vGrid[v4 + 3] + 0.5) as i32;

    let pL = vec3<f32>(skinPos[iL * 4 + 0], skinPos[iL * 4 + 1], skinPos[iL * 4 + 2]);
    let pR = vec3<f32>(skinPos[iR * 4 + 0], skinPos[iR * 4 + 1], skinPos[iR * 4 + 2]);
    let pU = vec3<f32>(skinPos[iU * 4 + 0], skinPos[iU * 4 + 1], skinPos[iU * 4 + 2]);
    let pD = vec3<f32>(skinPos[iD * 4 + 0], skinPos[iD * 4 + 1], skinPos[iD * 4 + 2]);

    let restN = vec3<f32>(vMeta[v4 + 0], vMeta[v4 + 1], vMeta[v4 + 2]);
    let grain = vec3<f32>(vGrain[v4 + 0], vGrain[v4 + 1], vGrain[v4 + 2]);
    let crackW = skinAux[v4 + 0];
    let buckleR = skinAux[v4 + 1];
    let stressG = skinAux[v4 + 2];

    var n = cross(pR - pL, pD - pU);
    let nl = length(n);
    if nl > 1e-4 { n = n / nl; } else { n = restN; }
    // Subtle high-frequency neural buckling crease normal perturbation
    n = normalize(n + grain * (buckleR * 0.28));

    skinNrm[v4 + 0] = n.x;
    skinNrm[v4 + 1] = n.y;
    skinNrm[v4 + 2] = n.z;
    // Pack crackW (quantized 0..100 integer) + stressG (0..0.95) in .w for fragment shader
    let crackQ = floor(clamp(crackW, 0.0, 1.0) * 63.0 + 0.5);
    skinNrm[v4 + 3] = crackQ + clamp(stressG, 0.0, 0.95);
}
`;

const SKIN_HOOK_BK = /* brokernel */ `
module wrecking_skin;
import mesh;
import custom;

@binding(4, 14) var skin_pos: read_buffer<vec4<f32>>;
@binding(4, 15) var skin_nrm: read_buffer<vec4<f32>>;

pub fn vertex(v: mesh::Vertex) -> mesh::Vertex {
    var out = v;
    let p = skin_pos[v.vertex_index];
    let n = skin_nrm[v.vertex_index];
    out.pos = p.xyz;
    out.normal = n.xyz;
    let kindId = floor(p.w + 0.01);
    let relief = p.w - kindId;
    let crackQ = floor(n.w + 0.001);
    let stressG = n.w - crackQ;
    let crackW = clamp(crackQ / 63.0, 0.0, 1.0);
    out.v0 = vec4<f32>(kindId, relief, crackW, stressG);
    out.v1 = vec4<f32>(v.uv.x, v.uv.y, p.x, p.y);
    return out;
}

pub fn fragment(v: mesh::Vertex, s: mesh::Surface) -> mesh::Surface {
    var out = s;
    let kindId = v.v0.x;
    let relief = v.v0.y;
    let crackW = v.v0.z;
    let stressG = v.v0.w;
    let uv = v.v1.xy;

    // Architectural palette: plinth basalt, limestone pilasters, concrete slabs, terracotta masonry, ashlar core
    var base = vec3<f32>(0.24, 0.24, 0.25);
    var rough = 0.86;
    if kindId > 0.5 && kindId < 1.5 {
        base = vec3<f32>(0.50, 0.48, 0.44); // limestone column / pier
        rough = 0.78;
    } else if kindId >= 1.5 && kindId < 2.5 {
        base = vec3<f32>(0.40, 0.41, 0.43); // precast concrete deck / slab
        rough = 0.80;
    } else if kindId >= 2.5 && kindId < 3.5 {
        base = vec3<f32>(0.54, 0.40, 0.30); // warm architectural masonry wall
        rough = 0.82;
    } else if kindId >= 3.5 {
        base = vec3<f32>(0.37, 0.36, 0.37); // dressed ashlar stone core / abutment
        rough = 0.76;
    }

    // Subtle coursed ashlar / panel joints + baked architectural relief shading
    let course = 0.94 + 0.06 * sin(uv.x * 24.0) * sin(uv.y * 18.0);
    let panelShade = 0.86 + 0.38 * relief;
    var col = base * course * panelShade;

    // Neural mortar-joint crack darkening & recessed fissure roughness
    let fissure = clamp(crackW * 1.15, 0.0, 0.92);
    col = mix(col, vec3<f32>(0.05, 0.04, 0.035), fissure * 0.78);

    // Subtle amber-to-crimson structural stress / neural dent glow (prominent on hover preview, understated on real rubble)
    var em = vec3<f32>(0.0);
    if stressG > 0.16 {
        let t = clamp((stressG - 0.16) / 0.78, 0.0, 1.0);
        let hot = mix(vec3<f32>(0.95, 0.65, 0.14), vec3<f32>(0.98, 0.18, 0.06), t);
        col = mix(col, hot, t * 0.52);
        em = hot * (t * 0.42);
    }

    out.base_color = col;
    out.roughness = clamp(rough + fissure * 0.15, 0.35, 0.98);
    out.metallic = 0.04;
    out.emissive = em;
    return out;
}
`;

let sharedSkinMod = null;
function getSkinMod() {
    if (!sharedSkinMod) sharedSkinMod = bro.kernel.compile(SKIN_COMPUTE_BK, { file: 'wrecking_skin_organ.bk' });
    return sharedSkinMod;
}

export function defaultMeshSkinModelPath() {
    const dir = String((globalThis.bro && bro.appDir) || '').replace(/\\/g, '/').replace(/\/+$/, '');
    return `${dir ? `${dir}/models` : 'D:/projects/broworkshop/demos/wrecking-lab/models'}/mesh_skin_organ.safetensors`;
}

export function createMeshSkinModel() {
    return new OrganResMLP(SKIN_DIN, SKIN_DOUT, {
        hidden: SKIN_HIDDEN,
        seed: 733,
        anchorMap: [[3, 6, 0.40], [5, 6, 0.85]],
    });
}

function hash3(x, y, z) {
    const h1 = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
    const h2 = Math.sin(x * 39.346 + y * 11.135 + z * 83.155) * 24634.6345;
    const h3 = Math.sin(x * 73.156 + y * 52.235 + z * 19.191) * 19532.4123;
    return [(h1 - Math.floor(h1)) * 2 - 1, (h2 - Math.floor(h2)) * 2 - 1, (h3 - Math.floor(h3)) * 2 - 1];
}

// Right-handed outward faces: cross(tU, tV) === n
const BOX_FACES = [
    { n: [ 1, 0, 0], u: [ 0, 0,-1], v: [0, 1, 0], axN: 0, axU: 2, axV: 1 },
    { n: [-1, 0, 0], u: [ 0, 0, 1], v: [0, 1, 0], axN: 0, axU: 2, axV: 1 },
    { n: [ 0, 1, 0], u: [ 1, 0, 0], v: [0, 0,-1], axN: 1, axU: 0, axV: 2 },
    { n: [ 0,-1, 0], u: [ 1, 0, 0], v: [0, 0, 1], axN: 1, axU: 0, axV: 2 },
    { n: [ 0, 0, 1], u: [ 1, 0, 0], v: [0, 1, 0], axN: 2, axU: 0, axV: 1 },
    { n: [ 0, 0,-1], u: [-1, 0, 0], v: [0, 1, 0], axN: 2, axU: 0, axV: 1 },
];

export function buildArchitecturalSkin(structure, buildSpec) {
    const cells = structure.cells;
    const nCells = (cells.length / 12) | 0;
    const members = buildSpec.members || [];
    const kinds = buildSpec.kinds || [];
    const ties = buildSpec.ties || [];
    const nMembers = members.length;

    const memberCells = Array.from({ length: nMembers }, () => []);
    const cellRest = new Float32Array(nCells * 3);
    let maxY = 1.0;
    for (let i = 0; i < nCells; i++) {
        const c = i * 12;
        const mIdx = cells[c] | 0;
        cellRest[i * 3 + 0] = cells[c + 1];
        cellRest[i * 3 + 1] = cells[c + 2];
        cellRest[i * 3 + 2] = cells[c + 3];
        if (cells[c + 2] + cells[c + 9] > maxY) maxY = cells[c + 2] + cells[c + 9];
        if (mIdx >= 0 && mIdx < nMembers) memberCells[mIdx].push(i);
    }

    const memberAdj = Array.from({ length: nMembers }, () => []);
    for (const [a, b] of ties) {
        if (a >= 0 && a < nMembers && b >= 0 && b < nMembers) {
            memberAdj[a].push(b);
            memberAdj[b].push(a);
        }
    }

    // Per-cell fracture-clean architectural skinning:
    // Every quad belongs strictly to one owning cell c0 (zero triangles straddling cell boundaries ->
    // ZERO rubber-sheet stretching when masonry blocks detach & tumble!), while emitting ALL 6 cell
    // faces across every structure (Tower, Block, Wall, Bridge) so blasted-away outer walls expose
    // solid fractured interior structural rooms/columns with zero hollow shells!
    const denseOuter = nCells <= 1000;
    const posList = [], nrmList = [], uvList = [], idxList = [];
    const vRestList = [], vMetaList = [], vGrainList = [], vGridList = [], vBindList = [];

    for (let mIdx = 0; mIdx < nMembers; mIdx++) {
        const mem = members[mIdx];
        const kindStr = kinds[mIdx] || 'wall';
        const kindId = KIND_ID[kindStr] ?? 3;
        const ownCells = memberCells[mIdx];
        if (!ownCells.length) continue;
        const candCells = [...ownCells];
        for (const nb of memberAdj[mIdx]) {
            for (const ci of memberCells[nb]) candCells.push(ci);
        }

        for (let oc = 0; oc < ownCells.length; oc++) {
            const ci = ownCells[oc];
            const cOff = ci * 12;
            const cCenter = [cells[cOff + 1], cells[cOff + 2], cells[cOff + 3]];
            const cHalf = [cells[cOff + 8], cells[cOff + 9], cells[cOff + 10]];

            for (const f of BOX_FACES) {
                if (mem.anchored && f.n[1] < -0.5) continue;
                const onOuter = Math.abs(
                    (cCenter[f.axN] + f.n[f.axN] * cHalf[f.axN]) - (mem.center[f.axN] + f.n[f.axN] * mem.half[f.axN])
                ) < 0.12;

                const nu = (denseOuter && onOuter) ? 2 : 1;
                const nv = (denseOuter && onOuter) ? 2 : 1;
                const baseV = (posList.length / 3) | 0;

                for (let iv = 0; iv <= nv; iv++) {
                    const tv = iv / nv;
                    const sv = (tv * 2 - 1) * cHalf[f.axV];
                    for (let iu = 0; iu <= nu; iu++) {
                        const tu = iu / nu;
                        const su = (tu * 2 - 1) * cHalf[f.axU];
                        const sn = cHalf[f.axN];

                        const px0 = cCenter[0] + f.n[0] * sn + f.u[0] * su + f.v[0] * sv;
                        const py0 = cCenter[1] + f.n[1] * sn + f.u[1] * su + f.v[1] * sv;
                        const pz0 = cCenter[2] + f.n[2] * sn + f.u[2] * su + f.v[2] * sv;

                        // Member-space normalized coordinates for architectural relief
                        const mu = ((f.axU === 0 ? px0 : f.axU === 1 ? py0 : pz0) - mem.center[f.axU]) / Math.max(0.1, mem.half[f.axU]) * 0.5 + 0.5;
                        const mv = ((f.axV === 0 ? px0 : f.axV === 1 ? py0 : pz0) - mem.center[f.axV]) / Math.max(0.1, mem.half[f.axV]) * 0.5 + 0.5;

                        const gr = hash3(Math.floor(px0 * 1.4), Math.floor(py0 * 1.4), Math.floor(pz0 * 1.4));
                        let relief = 0;
                        if (onOuter && Math.abs(f.n[1]) < 0.5) {
                            if (kindId === 3 && mu > 0.16 && mu < 0.84 && mv > 0.18 && mv < 0.82) relief = -0.045;
                            else if (kindId === 1 && (mu < 0.08 || mu > 0.92)) relief = -0.025;
                            else if (kindId === 2) relief = 0.032;
                            else if (kindId === 4) relief = 0.015 * ((Math.floor(py0) & 1) ? 1 : -1);
                        } else if (!onOuter) {
                            // Fractured interior structural concrete/masonry face relief (revealed when outer cells detach)
                            relief = -0.035 + 0.022 * gr[0];
                        }

                        // Keep vertex positions watertight across cell boundaries (no geometric slits);
                        // bake architectural panel relief into shading & grain channel!
                        const px = px0;
                        const py = py0;
                        const pz = pz0;
                        posList.push(px, py, pz);
                        nrmList.push(f.n[0], f.n[1], f.n[2]);
                        uvList.push(mu, mv);

                        const hNorm = Math.max(0, Math.min(1.2, py / maxY));
                        vRestList.push(px, py, pz, kindId);
                        vMetaList.push(f.n[0], f.n[1], f.n[2], hNorm);
                        vGrainList.push(gr[0], gr[1], gr[2], relief * 4.0);

                        const iL = baseV + iv * (nu + 1) + Math.max(0, iu - 1);
                        const iR = baseV + iv * (nu + 1) + Math.min(nu, iu + 1);
                        const iU = baseV + Math.max(0, iv - 1) * (nu + 1) + iu;
                        const iD = baseV + Math.min(nv, iv + 1) * (nu + 1) + iu;
                        vGridList.push(iL, iR, iU, iD);

                        // Primary cell c0 is ALWAYS owning cell ci; c1..c3 are 3 closest neighbors
                        const d0x = px - cellRest[ci * 3], d0y = py - cellRest[ci * 3 + 1], d0z = pz - cellRest[ci * 3 + 2];
                        const bestD0 = d0x * d0x + d0y * d0y + d0z * d0z;
                        const topIdx = [ci, ci, ci, ci];
                        const topD2 = [bestD0, 1e9, 1e9, 1e9];
                        for (let k = 0; k < candCells.length; k++) {
                            const cj = candCells[k];
                            if (cj === ci) continue;
                            const dx = px - cellRest[cj * 3], dy = py - cellRest[cj * 3 + 1], dz = pz - cellRest[cj * 3 + 2];
                            const d2 = dx * dx + dy * dy + dz * dz;
                            if (d2 < topD2[3]) {
                                let slot = 3;
                                while (slot > 1 && d2 < topD2[slot - 1]) {
                                    topD2[slot] = topD2[slot - 1];
                                    topIdx[slot] = topIdx[slot - 1];
                                    slot--;
                                }
                                topD2[slot] = d2;
                                topIdx[slot] = cj;
                            }
                        }
                        const ws = [0, 0, 0, 0];
                        let wSum = 0;
                        for (let k = 0; k < 4; k++) {
                            const w = (k === 0 || topD2[k] < 1e8) ? 1.0 / Math.pow(Math.sqrt(topD2[k]) + 0.45, 2.0) : 0.0;
                            ws[k] = w;
                            wSum += w;
                        }
                        const invW = 1.0 / Math.max(1e-6, wSum);
                        vBindList.push(
                            topIdx[0], topIdx[1], topIdx[2], topIdx[3],
                            ws[0] * invW, ws[1] * invW, ws[2] * invW, ws[3] * invW
                        );
                    }
                }
                for (let iv = 0; iv < nv; iv++) {
                    for (let iu = 0; iu < nu; iu++) {
                        const a = baseV + iv * (nu + 1) + iu;
                        const b = a + 1;
                        const c = a + (nu + 1);
                        const d = c + 1;
                        idxList.push(a, b, d, a, d, c);
                    }
                }
            }
        }
    }

    const mesh = new Mesh({
        positions: new Float32Array(posList),
        normals: new Float32Array(nrmList),
        uvs: new Float32Array(uvList),
        indices: new Uint32Array(idxList),
    });
    return {
        mesh,
        nVerts: (posList.length / 3) | 0,
        nCells,
        cellRest,
        vRest: new Float32Array(vRestList),
        vMeta: new Float32Array(vMetaList),
        vGrain: new Float32Array(vGrainList),
        vGrid: new Float32Array(vGridList),
        vBind: new Float32Array(vBindList),
    };
}

export class NeuralMeshSkin {
    constructor(scene, structure, buildSpec, model = null) {
        this.scene = scene;
        this.model = model || createMeshSkinModel();
        this.loaded = false;
        const mod = getSkinMod();
        this.kDeform = mod.kernel('k_mesh_skin_deform');
        this.kNormals = mod.kernel('k_mesh_skin_normals');

        const built = buildArchitecturalSkin(structure, buildSpec);
        this.nVerts = built.nVerts;
        this.nCells = built.nCells;
        this.cellRest = built.cellRest;

        this.weightsHost = new Float32Array(SKIN_WEIGHT_FLOATS);
        this.weightsBuf = bro.kernel.createBuffer(SKIN_WEIGHT_FLOATS * 4);
        this.paramsHost = new Float32Array(8);
        this.paramsBuf = bro.kernel.createBuffer(8 * 4);

        this.vRestBuf = bro.kernel.createBuffer(built.vRest.byteLength); this.vRestBuf.write(built.vRest);
        this.vMetaBuf = bro.kernel.createBuffer(built.vMeta.byteLength); this.vMetaBuf.write(built.vMeta);
        this.vGrainBuf = bro.kernel.createBuffer(built.vGrain.byteLength); this.vGrainBuf.write(built.vGrain);
        this.vGridBuf = bro.kernel.createBuffer(built.vGrid.byteLength); this.vGridBuf.write(built.vGrid);
        this.vBindBuf = bro.kernel.createBuffer(built.vBind.byteLength); this.vBindBuf.write(built.vBind);

        this.dynStateHost = new Float32Array(this.nCells * 12);
        this.previewStateHost = new Float32Array(this.nCells * 12);
        this.inPreview = false;
        this.cellStateBuf = bro.kernel.createBuffer(this.nCells * 12 * 4);
        this.skinFeatBuf = bro.kernel.createBuffer(this.nVerts * SKIN_DIN * 4);
        this.skinOutBuf = bro.kernel.createBuffer(this.nVerts * SKIN_DOUT * 4);
        this.skinPosBuf = bro.kernel.createBuffer(this.nVerts * 4 * 4);
        this.skinAuxBuf = bro.kernel.createBuffer(this.nVerts * 4 * 4);
        this.skinNrmBuf = bro.kernel.createBuffer(this.nVerts * 4 * 4);
        this.fenceHost = new Float32Array(4);

        this._initDynState();

        const idRow = new Float32Array(16);
        idRow[0] = 1; idRow[5] = 1; idRow[10] = 1; idRow[12] = 1; idRow[13] = 1; idRow[14] = 1; idRow[15] = 1;
        this.node = scene.createInstancedMesh({
            mesh: built.mesh,
            roughness: 0.80,
            metallic: 0.04,
            castsShadow: true,
            instances: idRow,
        });
        this.node.setShader({ module: SKIN_HOOK_BK, file: 'wrecking_skin.bk' });
        this.node.setShaderBuffer('skin_pos', this.skinPosBuf);
        this.node.setShaderBuffer('skin_nrm', this.skinNrmBuf);
        this.node.setCullBounds([-60, -10, -60], [60, 80, 60]);

        this.syncWeights();
        this._dispatch(false);
    }

    syncWeights() {
        this.model.packInto(this.weightsHost, 0);
        this.weightsBuf.write(this.weightsHost);
    }

    loadDefault(path = defaultMeshSkinModelPath()) {
        try {
            this.model.load(path, 'mesh_skin');
            this.loaded = true;
            this.syncWeights();
        } catch (e) {
            console.warn(`[wrecking-lab] mesh_skin using anchor fallback (${e.message})`);
        }
        return this.loaded;
    }

    // Initializes persistent physics state ONCE on build; NEVER called on clearPreview/hover!
    _initDynState() {
        this.dynStateHost.fill(0);
        for (let i = 0; i < this.nCells; i++) {
            const b = i * 12;
            this.dynStateHost[b + 7] = 1.0; // identity quaternion w = 1
            this.dynStateHost[b + 8] = this.cellRest[i * 3 + 0];
            this.dynStateHost[b + 9] = this.cellRest[i * 3 + 1];
            this.dynStateHost[b + 10] = this.cellRest[i * 3 + 2];
        }
        this.previewStateHost.set(this.dynStateHost);
        this.cellStateBuf.write(this.dynStateHost);
    }

    _dispatch(previewMode) {
        this.paramsHost[0] = this.nVerts;
        this.paramsHost[1] = previewMode ? 1.0 : 0.0;
        this.paramsBuf.write(this.paramsHost);
        bro.kernel.batch(() => {
            this.kDeform.dispatch(
                [this.nVerts], this.paramsBuf, this.weightsBuf,
                this.vRestBuf, this.vMetaBuf, this.vGrainBuf, this.vBindBuf,
                this.cellStateBuf, this.skinFeatBuf, this.skinOutBuf, this.skinPosBuf, this.skinAuxBuf
            );
            this.kNormals.dispatch(
                [this.nVerts], this.paramsBuf,
                this.vMetaBuf, this.vGrainBuf, this.vGridBuf,
                this.skinPosBuf, this.skinAuxBuf, this.skinNrmBuf
            );
        });
    }

    refresh() {
        const src = this.inPreview ? this.previewStateHost : this.dynStateHost;
        this.cellStateBuf.write(src);
        this._dispatch(this.inPreview);
    }

    // Mode A: Layer live fracture_organ hover denting ON TOP OF cumulative dynStateHost!
    // Already-detached/fallen loose rubble and crushed cells stay strictly untouched on the ground.
    applyNeuralPreview(hitPoint, rayDir, probs, disps, structure = null) {
        const [hx, hy, hz] = hitPoint;
        const [dx, dy, dz] = rayDir;
        const dyn = this.dynStateHost;
        const pv = this.previewStateHost;
        pv.set(dyn);
        const st = structure ? structure.state() : null;
        for (let i = 0; i < this.nCells; i++) {
            const b = i * 12;
            // Preserve crushed cells & fallen/detached loose rubble pieces untouched!
            if (dyn[b + 11] > 0.5 || (st && st[i] !== -1)) continue;
            const p = probs[i];
            const dm = Math.min(3.2, disps ? disps[i] : 0);
            const rx = this.cellRest[i * 3 + 0] - hx;
            const ry = this.cellRest[i * 3 + 1] - hy;
            const rz = this.cellRest[i * 3 + 2] - hz;
            const rLen = Math.hypot(rx, ry, rz) || 1.0;
            const amp = dm * (0.35 + 0.65 * p);
            pv[b + 0] = dyn[b + 0] + (dx * 0.78 + (rx / rLen) * 0.30) * amp;
            pv[b + 1] = dyn[b + 1] + (dy * 0.78 + (ry / rLen) * 0.22 - 0.18 * p) * amp;
            pv[b + 2] = dyn[b + 2] + (dz * 0.78 + (rz / rLen) * 0.30) * amp;
            pv[b + 3] = Math.max(dyn[b + 3], p);
        }
        this.inPreview = true;
        this.cellStateBuf.write(pv);
        this._dispatch(true);
    }

    // Restores persistent cumulative physics state (NEVER wipes accumulated damage or rubble!).
    clearPreview() {
        this.inPreview = false;
        this.cellStateBuf.write(this.dynStateHost);
        this._dispatch(false);
    }

    // Mode B: Accumulate bro.dynamics cell movements, newly bared fracture faces, & crushed cells!
    syncFromDynamics(structure, force = false, movedArr = null, goneArr = null) {
        const m = movedArr || structure.moved();
        const gone = goneArr || structure.crushed();
        const bared = structure.bared ? structure.bared() : null;
        const hasBared = bared && bared.length > 0;
        if (!force && !m.length && !gone.length && !hasBared) return 0;
        const st = structure.state();
        const dyn = this.dynStateHost;
        for (let i = 0; i < m.length; i += 8) {
            const ci = m[i] | 0;
            const b = ci * 12;
            const dx = m[i + 1] - this.cellRest[ci * 3 + 0];
            const dy = m[i + 2] - this.cellRest[ci * 3 + 1];
            const dz = m[i + 3] - this.cellRest[ci * 3 + 2];
            dyn[b + 0] = dx; dyn[b + 1] = dy; dyn[b + 2] = dz;
            const broken = st[ci] !== -1 ? 1.0 : 0.0;
            dyn[b + 3] = Math.max(dyn[b + 3], broken, Math.min(1.0, Math.hypot(dx, dy, dz) * 0.65));
            dyn[b + 4] = m[i + 4]; dyn[b + 5] = m[i + 5]; dyn[b + 6] = m[i + 6]; dyn[b + 7] = m[i + 7];
        }
        if (hasBared) {
            for (let i = 0; i < bared.length; i += 2) {
                const ci = bared[i] | 0;
                if (ci >= 0 && ci < this.nCells) {
                    const b = ci * 12;
                    dyn[b + 3] = Math.max(dyn[b + 3], 0.45);
                }
            }
        }
        for (let i = 0; i < gone.length; i++) {
            const ci = gone[i] | 0;
            dyn[ci * 12 + 11] = 1.0;
        }
        if (m.length || gone.length || hasBared) {
            this.inPreview = false;
        }
        this.cellStateBuf.write(dyn);
        this._dispatch(false);
        return (m.length / 8) | 0;
    }

    benchmarkMs(iters = 120) {
        return benchmarkWallMs(iters, () => {
            this._dispatch(true);
        }, () => this.skinNrmBuf.read(this.fenceHost));
    }

    destroy() {
        this.node.destroy();
    }
}
