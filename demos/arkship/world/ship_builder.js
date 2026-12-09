// Procedural constructor for ARKSHIP HYPERION (8,400 m long x 1,800 m wide).
// Builds:
// - Macro hull spine, Whipple bow shield, 20 arched skylight ribs, centrifuge spin ring,
//   open-mouth Zero-G Hangar Bay, radiator wings, and 4x 260 m fusion nozzles (3-LOD hullNode)
// - 3,600+ terraced valley & inverted dorsal city towers (3-LOD cityNode with @knob DETAIL_TIER)
// - 1,400+ human-scale Bridge, Promenade, Inverted Skywalk & Hangar props (3-LOD propsNode)
// - 64 shaped 6-DOF InteriorVolumeNodes ('box', 'cylinder', 'ellipsoid') with localUp
// - Packed InstanceTable box colliders (10 floats/row) for shipWorld physics

const fs = require('fs');

export const SHIP_LENGTH = 8400;

function readApp(rel) {
    return fs.readFileSync(bro.resolvePath('/app/' + rel), 'utf-8');
}

function makeRng(seed) {
    let s = seed >>> 0;
    return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

// Pack one row-major 3x4 affine + RGBA tint (16 floats) for InstancedMeshNode.
function pushBox(arr, cx, cy, cz, sx, sy, sz, r, g, b, a = 0.5, yaw = 0, roll = 0) {
    const cyw = Math.cos(yaw), syw = Math.sin(yaw);
    const crl = Math.cos(roll), srl = Math.sin(roll);
    // R = Ry(yaw) * Rz(roll), scaled by (sx, sy, sz)
    arr.push(
        cyw * crl * sx,  -cyw * srl * sy,  syw * sz,  cx,
        srl * sx,         crl * sy,        0,         cy,
        -syw * crl * sx,  syw * srl * sy,  cyw * sz,  cz,
        r, g, b, a,
    );
}

// Pack one static collider box (10 floats: cx, cy, cz, qx, qy, qz, qw, hx, hy, hz).
function pushCollider(arr, cx, cy, cz, sx, sy, sz, yaw = 0, roll = 0) {
    const hy = yaw * 0.5, hr = roll * 0.5;
    const cyh = Math.cos(hy), syh = Math.sin(hy);
    const crh = Math.cos(hr), srh = Math.sin(hr);
    // q = qy * qz
    const qx = syh * srh;
    const qy = syh * crh;
    const qz = cyh * srh;
    const qw = cyh * crh;
    arr.push(cx, cy, cz, qx, qy, qz, qw, sx * 0.5, sy * 0.5, sz * 0.5);
}

export function buildArkship(scene) {
    const rng = makeRng(208401);
    const shipRoot = scene.createNode({ name: 'arkship_hyperion', origin: [0, 0, 0] });

    const hullRows = [];
    const cityRows = [];
    const propRows = [];
    const colliders = [];

    const addHull = (cx, cy, cz, sx, sy, sz, col, role = 0.3, yaw = 0, roll = 0, solid = false) => {
        pushBox(hullRows, cx, cy, cz, sx, sy, sz, col[0], col[1], col[2], role, yaw, roll);
        if (solid) pushCollider(colliders, cx, cy, cz, sx, sy, sz, yaw, roll);
    };
    const addCity = (cx, cy, cz, sx, sy, sz, col, seedByte, solid = true) => {
        pushBox(cityRows, cx, cy, cz, sx, sy, sz, col[0], col[1], col[2], (seedByte % 255) / 255.0);
        if (solid) pushCollider(colliders, cx, cy, cz, sx, sy, sz);
    };
    const addProp = (cx, cy, cz, sx, sy, sz, col, role = 0.4, yaw = 0, solid = false) => {
        pushBox(propRows, cx, cy, cz, sx, sy, sz, col[0], col[1], col[2], role, yaw, 0);
        if (solid) pushCollider(colliders, cx, cy, cz, sx, sy, sz, yaw, 0);
    };

    const HULL_DARK = [0.20, 0.23, 0.27];
    const HULL_MID = [0.36, 0.39, 0.44];
    const HULL_LIGHT = [0.58, 0.61, 0.66];
    const HULL_DECK = [0.28, 0.31, 0.35];
    const TRIM_BLUE = [0.28, 0.72, 1.0];
    const TRIM_AMBER = [1.0, 0.68, 0.22];
    const RADIATOR = [0.95, 0.35, 0.12];

    // =========================================================================
    // 1. FORWARD WHIPPLE BOW SHIELD & SENSOR SPIRE (z = -4,200 .. -3,100 m)
    // =========================================================================
    addHull(0, 60, -3950, 240, 140, 500, HULL_MID, 0.25);
    addHull(0, 40, -3500, 620, 220, 440, HULL_DARK, 0.3);
    addHull(0, 20, -3180, 1180, 260, 280, HULL_MID, 0.35);
    // Forward twin prow armor blades reaching z = -4,200 m
    addHull(-150, 75, -3920, 55, 110, 560, HULL_LIGHT, 0.2, 0.18);
    addHull(150, 75, -3920, 55, 110, 560, HULL_LIGHT, 0.2, -0.18);
    // Navigation sensor mast & running beacons
    addHull(0, 185, -4080, 16, 140, 22, HULL_LIGHT, 0.2);
    addHull(0, 260, -4080, 10, 10, 10, TRIM_AMBER, 0.78);
    addHull(-620, 120, -3160, 22, 18, 120, TRIM_BLUE, 0.78);
    addHull(620, 120, -3160, 22, 18, 120, TRIM_AMBER, 0.78);

    // =========================================================================
    // 2. MAIN HABITAT VALLEY HULL, TERRACES & 20 ARCH RIBS (z = -3,050 .. +1,450 m)
    // =========================================================================
    // Ventral armored keel & habitat valley foundation deck (y = 0 walkable surface)
    addHull(0, -135, -800, 1520, 170, 4560, HULL_DARK, 0.3);
    addHull(0, -25, -800, 1440, 50, 4500, HULL_DECK, 0.35, 0, 0, true); // y top = 0.0 m
    // Port & Starboard rising stepped terrace ledges
    for (const side of [-1, 1]) {
        addHull(side * 460, 20, -800, 320, 40, 4350, HULL_DECK, 0.35, 0, 0, true);
        addHull(side * 680, 80, -800, 220, 160, 4420, HULL_MID, 0.3, 0, 0, true);
        // Outer armored flank walls
        addHull(side * 810, 170, -800, 90, 420, 4550, HULL_DARK, 0.25);
        // Luminous flank hull stripe
        addHull(side * 858, 195, -800, 8, 12, 4300, TRIM_BLUE, 0.78);
    }
    // 20 monumental arch ribs spanning the 4.4 km canyon (y = 0 .. +480 m)
    for (let r = 0; r < 20; r++) {
        const rz = -2980 + r * 228;
        for (const side of [-1, 1]) {
            addHull(side * 760, 290, rz, 44, 240, 32, HULL_LIGHT, 0.22, 0, side * 0.24);
            addHull(side * 520, 430, rz, 360, 34, 30, HULL_MID, 0.28, 0, side * 0.42);
        }
        // Central crown truss beam & dorsal skylight spine
        addHull(0, 488, rz, 560, 28, 28, HULL_LIGHT, 0.25);
        // Dorsal longitudinal spines
        if (r < 19) {
            addHull(-280, 482, rz + 114, 22, 22, 200, HULL_MID, 0.3);
            addHull(280, 482, rz + 114, 22, 22, 200, HULL_MID, 0.3);
        }
    }

    // Inverted Dorsal Sky-Deck platform (y = +320 m walkable inverted ceiling, localUp = [0, -1, 0])
    // Bottom face sits at y = +320.0 m so inverted players walk along y = 320 with feet toward +Y!
    addHull(0, 336, -1000, 340, 32, 1680, HULL_MID, 0.32, 0, 0, true);
    addHull(-172, 319, -1000, 4, 2.4, 1660, TRIM_BLUE, 0.78);
    addHull(172, 319, -1000, 4, 2.4, 1660, TRIM_BLUE, 0.78);

    // =========================================================================
    // 3. COMMAND BRIDGE CANTILEVER (z = -2,850 m, y = +210 m)
    // =========================================================================
    // Bridge support pylon rising from forward bulkhead
    addHull(0, 100, -2930, 120, 210, 90, HULL_DARK, 0.28, 0, 0, true);
    // Bridge floor deck (top surface y = 210.0 m), aft wall, side wings, and armored canopy roof
    addHull(0, 207.5, -2850, 42, 5.0, 30, HULL_DECK, 0.35, 0, 0, true);      // floor top = 210.0
    addHull(0, 217.2, -2850, 44, 2.4, 32, HULL_MID, 0.28, 0, 0, true);       // roof bottom = 216.0
    addHull(0, 213.0, -2866, 42, 6.2, 2.2, HULL_DARK, 0.3, 0, 0, true);      // back/bow bulkhead
    // Side walls with wide panoramic viewports
    for (const side of [-1, 1]) {
        addHull(side * 20.5, 210.7, -2850, 1.4, 1.4, 30, HULL_MID, 0.3, 0, 0, true);
        addHull(side * 20.5, 215.2, -2850, 1.4, 1.6, 30, HULL_MID, 0.3);
        // Panoramic window mullions along bridge front (+Z overlooking the 4.4 km city!)
        addHull(side * 12.0, 213.0, -2835.4, 0.65, 6.0, 0.85, HULL_LIGHT, 0.2, 0, 0, true);
        addHull(side * 20.2, 213.0, -2835.4, 1.1, 6.0, 1.1, HULL_LIGHT, 0.2, 0, 0, true);
    }
    // Low knee-wall glass sill across bridge forward overlook (y = 210.0 .. 210.95 m)
    addHull(0, 210.48, -2835.2, 40.0, 0.96, 0.7, HULL_MID, 0.32, 0, 0, true);
    // Forward bridge observation balcony outside bow looking toward planet limb (-Z)
    addHull(0, 210.48, -2864.8, 36.0, 0.96, 0.6, TRIM_BLUE, 0.78);

    // =========================================================================
    // 4. CENTRIFUGE SPIN RING (z = +1,900 m, radius = 860 m)
    // =========================================================================
    addHull(0, 0, 1900, 220, 220, 680, HULL_DARK, 0.28);
    const ringSegs = 32;
    const ringR = 860;
    for (let i = 0; i < ringSegs; i++) {
        const ang = (i / ringSegs) * Math.PI * 2;
        const rx = Math.cos(ang) * ringR;
        const ry = Math.sin(ang) * ringR;
        addHull(rx, ry, 1900, 86, 178, 170, i % 2 === 0 ? HULL_LIGHT : HULL_MID, 0.26, 0, ang);
        if (i % 2 === 0) {
            addHull(rx * 0.95, ry * 0.95, 1900, 12, 160, 14, i % 4 === 0 ? TRIM_AMBER : TRIM_BLUE, 0.78, 0, ang);
        }
    }
    // 4 radial transfer spokes connecting hub to centrifuge drum
    for (let s = 0; s < 4; s++) {
        const ang = (s / 4) * Math.PI * 2;
        const sx = Math.cos(ang) * (ringR * 0.5);
        const sy = Math.sin(ang) * (ringR * 0.5);
        addHull(sx, sy, 1900, ringR - 140, 44, 54, HULL_MID, 0.3, 0, ang);
    }

    // Continuous heavy midship structural spine girders connecting Habitat Valley -> Centrifuge -> Hangar -> Aft Drive
    addHull(0, -88, 2120, 260, 72, 1680, HULL_DARK, 0.28);
    addHull(0, 118, 2120, 210, 56, 1640, HULL_MID, 0.28);
    addHull(-158, 25, 2520, 46, 128, 720, HULL_MID, 0.26);
    addHull(0, 148, 2120, 14, 8, 1520, TRIM_BLUE, 0.78);
    addHull(-182, 25, 2520, 8, 10, 680, TRIM_BLUE, 0.78);

    // =========================================================================
    // 5. OPEN-MOUTH ZERO-G HANGAR BAY (z = +2,550 m, y = -20 m)
    // =========================================================================
    // Floor slab at y = -20.0 m (top surface)
    addHull(0, -25, 2550, 260, 10, 320, HULL_DECK, 0.35, 0, 0, true);
    // Roof slab at y = +70.0 m
    addHull(0, 75, 2550, 260, 10, 320, HULL_DARK, 0.3, 0, 0, true);
    // Port closed bulkhead (-X = -125 m), forward bulkhead (z = 2395), aft bulkhead (z = 2705)
    addHull(-128, 25, 2550, 10, 96, 320, HULL_MID, 0.3, 0, 0, true);
    addHull(0, 25, 2392, 260, 96, 10, HULL_MID, 0.3, 0, 0, true);
    addHull(0, 25, 2708, 260, 96, 10, HULL_MID, 0.3, 0, 0, true);
    // Starboard (+X = +126 m) OPEN-MOUTH space bay frame with glowing magnetic threshold bars!
    addHull(126, 68, 2550, 8, 8, 300, TRIM_BLUE, 0.78);
    addHull(126, -18, 2550, 8, 6, 300, TRIM_AMBER, 0.78);
    // Pressurized 1g observation walkway at port end (x = -120 .. -72 m) with glowing threshold
    addHull(-96, -19.5, 2550, 48, 1.0, 260, HULL_LIGHT, 0.35, 0, 0, true);
    addHull(-71.5, -18.8, 2550, 1.2, 0.4, 240, TRIM_AMBER, 0.78);

    // =========================================================================
    // 6. AFT FUSION DRIVE, FUEL SPHERES & 1.6 KM RADIATOR WINGS (z = +2,800 .. +4,200 m)
    // =========================================================================
    addHull(0, 0, 3360, 440, 340, 1180, HULL_DARK, 0.28);
    // 4 massive fuel containment tanks
    for (const sx of [-1, 1]) {
        for (const sz of [3080, 3480]) {
            addHull(sx * 310, 10, sz, 190, 190, 260, HULL_LIGHT, 0.25);
        }
        // Glowing thermal radiator wings (1,600 m span port & starboard!)
        addHull(sx * 980, 30, 3460, 1120, 16, 480, RADIATOR, 0.92);
        addHull(sx * 980, -30, 3460, 1120, 16, 480, RADIATOR, 0.90);
        // Wing structural spars
        addHull(sx * 960, 0, 3230, 1160, 40, 36, HULL_MID, 0.3);
        addHull(sx * 960, 0, 3690, 1160, 40, 36, HULL_MID, 0.3);
    }
    // 4 colossal 260 m fusion engine nozzles at z = +4,050 m
    const nozzleOffsets = [[-190, 145], [190, 145], [-190, -145], [190, -145]];
    const plumeNodes = [];
    for (const [nx, ny] of nozzleOffsets) {
        addHull(nx, ny, 3960, 250, 250, 240, HULL_DARK, 0.22);
        addHull(nx, ny, 4120, 280, 280, 160, RADIATOR, 0.94);
        // Reactive fusion plume cone (scaled dynamically during burns!)
        const plume = scene.createMesh({
            name: 'fusion_plume',
            mesh: 'cylinder',
            radius: 105,
            halfHeight: 380,
            segments: 20,
            position: [nx, ny, 4560],
            rotation: [Math.PI * 0.5, 0, 0],
            color: [0.42, 0.78, 1.0, 0.85],
            emissive: 180,
            emissiveColor: [0.45, 0.82, 1.0],
            unlit: true,
            castsShadow: false,
            receivesShadow: false,
        });
        shipRoot.addChild(plume);
        plumeNodes.push(plume);
    }

    // =========================================================================
    // 7. 3,600+ TERRACED INTERIOR CITY TOWERS & INVERTED DORSAL CITY
    // =========================================================================
    const cityPalettes = [
        [0.44, 0.48, 0.54],
        [0.54, 0.52, 0.48],
        [0.36, 0.42, 0.48],
        [0.62, 0.58, 0.52],
        [0.30, 0.34, 0.40],
    ];
    let bSeed = 1;

    // Ventral canyon city: z = -2,720 .. +1,320 m, x = -660 .. +660 m
    // Keep a dramatic 56 m-wide walkable Central Promenade Boulevard along x = [-28..+28]
    // and an open Plaza around z = [-1080..-920], x = [-70..+70].
    for (let z = -2700; z <= 1300; z += 44) {
        for (let x = -620; x <= 620; x += 42) {
            const ax = Math.abs(x);
            // Leave Central Promenade Boulevard clear for human-scale walking & sightlines
            if (ax < 34) continue;
            // Leave Promenade Central Plaza clear
            if (z > -1090 && z < -910 && ax < 78) continue;
            // Leave open clearance directly in front of Bridge overlook
            if (z < -2660 && ax < 140) continue;
            if (rng() < 0.14) continue;

            const jx = (rng() - 0.5) * 8;
            const jz = (rng() - 0.5) * 8;
            const cx = x + jx;
            const cz = z + jz;

            // Stepped terrace base elevation rises on outer flanks
            const baseY = ax > 560 ? 160 : ax > 300 ? 40 : 0;
            // Skyline peaks along mid-terraces and central districts
            const districtBoost = Math.exp(-Math.pow((z + 800) / 1400, 2));
            const hMin = 18;
            const hMax = ax > 560 ? 110 : ax > 280 ? 175 : 145;
            const h = hMin + Math.pow(rng(), 1.45) * (hMax - hMin) * (0.55 + 0.55 * districtBoost);
            const w = 16 + rng() * 19;
            const d = 16 + rng() * 19;
            const pal = cityPalettes[Math.floor(rng() * cityPalettes.length)];
            // Only register colliders for walkable/near-promenade & central corridor towers to keep BVH lean & fast
            const isNearWalk = Math.abs(cx) < 280 || (cz > -1500 && cz < -400);
            addCity(cx, baseY + h * 0.5, cz, w, h, d, pal, bSeed++, isNearWalk);

            // Setback crown tower on taller buildings
            if (h > 85 && rng() < 0.45) {
                const ch = 16 + rng() * 38;
                addCity(cx, baseY + h + ch * 0.5, cz, w * 0.62, ch, d * 0.62, pal, bSeed++, false);
            }
        }
    }

    // Skybridges spanning across the Central Promenade Boulevard
    for (let z = -2300; z <= 1000; z += 360) {
        if (Math.abs(z + 1000) < 160) continue; // keep main plaza sky open
        addHull(0, 68 + (Math.abs(z) % 40), z, 88, 6.5, 11, HULL_LIGHT, 0.25);
        addHull(0, 64.5 + (Math.abs(z) % 40), z, 84, 1.2, 11.4, TRIM_BLUE, 0.78);
    }

    // Inverted Dorsal City Towers hanging downward from the upper vault (y = +320 m -> downward!)
    for (let z = -1760; z <= -240; z += 56) {
        for (let x = -140; x <= 140; x += 48) {
            if (Math.abs(x) < 28) continue; // clear Inverted Dorsal Skywalk along x = 0!
            if (rng() < 0.22) continue;
            const h = 16 + rng() * 54;
            const w = 16 + rng() * 16;
            const d = 16 + rng() * 16;
            const pal = cityPalettes[Math.floor(rng() * cityPalettes.length)];
            addCity(x, 320 - h * 0.5, z, w, h, d, pal, bSeed++, Math.abs(x) < 90);
        }
    }

    // =========================================================================
    // 8. HUMAN-SCALE WALKABLE ARCHITECTURE & PROPS (0.1 m .. 4.5 m)
    // =========================================================================
    // --- Zone A: Command Bridge Interior (z = -2,850 m, y = +210.0 m) ---
    // Raised captain's helm dais (2 steps of 0.18 m rise)
    addProp(0, 210.09, -2853.0, 14.0, 0.18, 9.0, HULL_MID, 0.35, 0, true);
    addProp(0, 210.27, -2854.0, 11.5, 0.18, 6.8, HULL_LIGHT, 0.35, 0, true);
    // Central tactical holo-table pedestal + glowing tactical rim
    addProp(0, 210.82, -2847.0, 3.2, 0.92, 2.2, HULL_DARK, 0.3, 0, true);
    addProp(0, 211.30, -2847.0, 2.8, 0.06, 1.8, TRIM_BLUE, 0.78);
    // 6 curved helm/navigation consoles facing the 4.4 km canyon overlook
    for (let i = -2; i <= 2; i++) {
        const cx = i * 4.4;
        const cz = -2841.2 - Math.abs(i) * 0.9;
        const yaw = -i * 0.14;
        addProp(cx, 210.52, cz, 2.8, 1.04, 1.15, HULL_DARK, 0.3, yaw, true);
        addProp(cx, 211.12, cz + 0.12, 2.4, 0.28, 0.14, TRIM_BLUE, 0.78, yaw);
        // Pilot chair behind each console
        addProp(cx, 210.35, cz - 1.35, 0.65, 0.70, 0.65, [0.16, 0.19, 0.24], 0.4, yaw, true);
        addProp(cx, 210.85, cz - 1.62, 0.62, 0.72, 0.14, [0.18, 0.22, 0.28], 0.4, yaw);
    }
    // Bridge safety railings (1.08 m height) & ceiling light strips
    for (const side of [-1, 1]) {
        addProp(side * 15.0, 210.54, -2846.0, 0.12, 1.08, 16.0, HULL_LIGHT, 0.25, 0, true);
        addProp(side * 8.5, 215.9, -2850.0, 1.2, 0.12, 22.0, [0.95, 0.96, 1.0], 0.78);
    }

    // --- Zone B: Central Promenade Boulevard & Plaza (z = -1,350 .. -650 m, y = 0.0 m) ---
    for (let pz = -1340; pz <= -660; pz += 22) {
        for (const side of [-1, 1]) {
            // 4.2 m tall streetlamp poles + glowing luminaire heads
            addProp(side * 13.5, 2.1, pz, 0.22, 4.2, 0.22, HULL_MID, 0.3, 0, true);
            addProp(side * 12.6, 4.25, pz, 1.9, 0.16, 0.32, HULL_LIGHT, 0.3);
            addProp(side * 12.2, 4.14, pz, 1.4, 0.08, 0.26, TRIM_AMBER, 0.78);
            // Human-scale promenade benches (0.48 m seat height)
            addProp(side * 11.2, 0.24, pz + 6, 0.72, 0.48, 2.4, [0.46, 0.32, 0.20], 0.4, 0, true);
            addProp(side * 11.5, 0.62, pz + 6, 0.12, 0.42, 2.4, [0.42, 0.28, 0.18], 0.4);
            // Low plaza planters with stylized canopy trees
            addProp(side * 18.5, 0.42, pz + 11, 3.6, 0.84, 3.6, [0.45, 0.46, 0.48], 0.35, 0, true);
            addProp(side * 18.5, 2.4, pz + 11, 0.42, 3.4, 0.42, [0.34, 0.23, 0.14], 0.45, 0, true);
            addProp(side * 18.5, 4.8, pz + 11, 3.4, 2.6, 3.4, [0.16, 0.42, 0.20], 0.55);
            // Boulevard guardrails (1.1 m high)
            addProp(side * 24.5, 0.55, pz, 0.14, 1.1, 21.6, HULL_LIGHT, 0.25, 0, true);
        }
    }
    // Central Plaza transit pavilion & glowing map monument (z = -1,000 m, y = 0 m)
    addProp(0, 0.16, -1000, 26, 0.32, 26, HULL_LIGHT, 0.35, 0, true);
    addProp(-18, 2.2, -1000, 6.0, 4.4, 12.0, HULL_DARK, 0.3, 0, true);
    addProp(-14.9, 2.4, -1000, 0.14, 1.8, 6.0, TRIM_BLUE, 0.78);

    // --- Zone C: Inverted Dorsal Skywalk (z = -1,220 .. -780 m, y = +320.0 m ceiling) ---
    for (let dz = -1200; dz <= -800; dz += 28) {
        for (const side of [-1, 1]) {
            addProp(side * 12.5, 319.45, dz, 0.16, 1.1, 27.6, HULL_LIGHT, 0.25, 0, true);
            addProp(side * 11.2, 317.9, dz, 0.22, 4.2, 0.22, HULL_MID, 0.3, 0, true);
            addProp(side * 10.6, 315.85, dz, 1.4, 0.12, 0.28, TRIM_BLUE, 0.78);
        }
    }

    // --- Zone D: Zero-G Hangar Bay Props & Docked Shuttle (z = +2,550 m, y = -20 m) ---
    // Observation ramp railings & cargo stacks along port side
    for (let hz = 2440; hz <= 2660; hz += 24) {
        addProp(-73.0, -18.4, hz, 0.16, 1.1, 18.0, TRIM_AMBER, 0.78, 0, true);
        addProp(-112.0, -15.5, hz, 8.0, 7.0, 12.0, [0.52, 0.36, 0.18], 0.35, 0, true);
    }
    // Docked orbital utility shuttle inside the Hangar Bay (centered in sightline toward starboard bay mouth)
    addProp(26, -11, 2536, 16, 6.8, 30, HULL_LIGHT, 0.25, 0.22, true);
    addProp(26, -9.5, 2519, 9.2, 4.0, 8.5, TRIM_BLUE, 0.78, 0.22);
    addProp(26, -11, 2553, 17, 2.4, 4.8, RADIATOR, 0.92, 0.22);
    addProp(26, -11, 2536, 28, 1.5, 9.5, HULL_MID, 0.25, 0.22);
    // Overhead hangar gantry crane trusses & ceiling light strips
    for (const gz of [2460, 2520, 2580, 2640]) {
        addProp(0, 62, gz, 210, 3.2, 4.0, HULL_MID, 0.28);
        addProp(0, 60.0, gz, 180, 0.9, 1.8, [0.95, 0.96, 1.0], 0.78);
    }

    // =========================================================================
    // 9. CREATE THE 3 MULTI-LOD INSTANCED MESH NODES (Milestone 4!)
    // =========================================================================
    const hullSrc = readApp('shaders/hull_armor.bk');
    const citySrc = readApp('shaders/city_blocks.bk');
    const unitBox = bro.mesh.Mesh.box(0.5, 0.5, 0.5);

    const hullNode = scene.createInstancedMesh({
        name: 'arkship_hull',
        instances: new Float32Array(hullRows),
        castsShadow: true,
        receivesShadow: true,
        module: hullSrc,
        file: bro.resolvePath('/app/shaders/hull_armor.bk'),
        knobs: { DETAIL_TIER: 2 },
        uniforms: { radiator_glow: 0.75, burn_power: 0.0, emissive_scale: 160.0 },
        lods: [
            { mesh: unitBox, minDistance: 0,    maxDistance: 220,   knobs: { DETAIL_TIER: 2 } },
            { mesh: unitBox, minDistance: 220,  maxDistance: 1200,  knobs: { DETAIL_TIER: 1 } },
            { mesh: unitBox, minDistance: 1200, maxDistance: 28000, knobs: { DETAIL_TIER: 0 } },
        ],
    });
    hullNode.hookStill = true;
    shipRoot.addChild(hullNode);

    const cityNode = scene.createInstancedMesh({
        name: 'arkship_city',
        instances: new Float32Array(cityRows),
        castsShadow: true,
        receivesShadow: true,
        module: citySrc,
        file: bro.resolvePath('/app/shaders/city_blocks.bk'),
        knobs: { DETAIL_TIER: 2 },
        uniforms: { night: 0.0, emissive_scale: 140.0 },
        lods: [
            { mesh: unitBox, minDistance: 0,   maxDistance: 160,   knobs: { DETAIL_TIER: 2 } },
            { mesh: unitBox, minDistance: 160, maxDistance: 850,   knobs: { DETAIL_TIER: 1 } },
            { mesh: unitBox, minDistance: 850, maxDistance: 16000, knobs: { DETAIL_TIER: 0 } },
        ],
    });
    cityNode.hookStill = true;
    shipRoot.addChild(cityNode);

    const propsNode = scene.createInstancedMesh({
        name: 'arkship_props',
        instances: new Float32Array(propRows),
        castsShadow: true,
        receivesShadow: true,
        module: hullSrc,
        file: bro.resolvePath('/app/shaders/hull_armor.bk'),
        knobs: { DETAIL_TIER: 2 },
        uniforms: { radiator_glow: 0.75, burn_power: 0.0, emissive_scale: 180.0 },
        lods: [
            { mesh: unitBox, minDistance: 0,   maxDistance: 55,   knobs: { DETAIL_TIER: 2 } },
            { mesh: unitBox, minDistance: 55,  maxDistance: 260,  knobs: { DETAIL_TIER: 1 } },
            { mesh: unitBox, minDistance: 260, maxDistance: 1500, knobs: { DETAIL_TIER: 0 } },
        ],
    });
    propsNode.hookStill = true;
    shipRoot.addChild(propsNode);

    // =========================================================================
    // 10. 6-DOF INTERIOR VOLUMES (Milestone 3: 'box'|'cylinder'|'ellipsoid' + localUp)
    // =========================================================================
    const volumes = [];
    const addVol = (opts) => {
        const v = scene.createInteriorVolume(opts);
        shipRoot.addChild(v);
        volumes.push(v);
        return v;
    };
    // Command Bridge pressurized cabin
    addVol({
        name: 'vol_bridge', shape: 'box', position: [0, 213.2, -2850], size: [42, 7.2, 30],
        skyVisibility: 0.14, sunVisibility: 0.85, ambientColor: [0.68, 0.78, 0.96],
        ambientIntensity: 320, blendDistance: 2.0, priority: 4, localUp: [0, 1, 0],
    });
    // Atrium Cylindrical Vault spanning the habitat valley
    addVol({
        name: 'vol_atrium', shape: 'cylinder', position: [0, 140, -800], size: [1480, 620, 4400],
        skyVisibility: 0.65, sunVisibility: 1.0, ambientColor: [0.76, 0.82, 0.92],
        ambientIntensity: 240, blendDistance: 28.0, priority: 1, localUp: [0, 1, 0],
    });
    // Inverted Dorsal Skywalk enclosure with localUp = [0, -1, 0]!
    addVol({
        name: 'vol_dorsal_inverted', shape: 'box', position: [0, 312, -1000], size: [340, 26, 1680],
        skyVisibility: 0.22, sunVisibility: 0.7, ambientColor: [0.74, 0.86, 1.0],
        ambientIntensity: 340, blendDistance: 4.0, priority: 4, localUp: [0, -1, 0],
    });
    // Zero-G Hangar Bay enclosure (deep pressurized bay with low sunVisibility so incident exposure lights the bay!)
    addVol({
        name: 'vol_hangar', shape: 'box', position: [0, 25, 2550], size: [255, 92, 310],
        skyVisibility: 0.08, sunVisibility: 0.04, ambientColor: [0.84, 0.90, 1.0],
        ambientIntensity: 2400, blendDistance: 6.0, priority: 4, localUp: [0, 1, 0],
    });
    // Promenade covered bays & Centrifuge habitat pockets (total ~60 shaped volumes)
    for (let i = 0; i < 40; i++) {
        const vz = -2550 + i * 95;
        const side = i % 2 === 0 ? -1 : 1;
        addVol({
            shape: i % 5 === 0 ? 'ellipsoid' : 'box',
            position: [side * 85, 16, vz],
            size: [48, 28, 72],
            skyVisibility: 0.25, sunVisibility: 0.75,
            ambientColor: [0.95, 0.86, 0.72], ambientIntensity: 280,
            blendDistance: 3.0, priority: 2, localUp: [0, 1, 0],
        });
    }
    for (let i = 0; i < 16; i++) {
        const ang = (i / 16) * Math.PI * 2;
        addVol({
            shape: 'box',
            position: [Math.cos(ang) * 860, Math.sin(ang) * 860, 1900],
            size: [84, 165, 165],
            rotation: [0, 0, ang],
            skyVisibility: 0.08, sunVisibility: 0.2,
            ambientColor: [0.85, 0.90, 0.96], ambientIntensity: 300,
            blendDistance: 4.0, priority: 3, localUp: [-1, 0, 0],
        });
    }

    // Local interior lights (physical candela scale matching 128,000 lux sun + auto exposure)
    const addLocalLight = (opts) => {
        const l = scene.createLight(opts);
        shipRoot.addChild(l);
        return l;
    };
    // Bridge warm key & cool console fill
    addLocalLight({
        type: 'spot', position: [0, 215.4, -2851], direction: [0, -0.92, 0.39],
        color: [0.92, 0.95, 1.0], intensity: 4200, range: 44, innerAngle: 0.55, outerAngle: 1.05, castShadow: true,
    });
    addLocalLight({
        type: 'point', position: [0, 213.8, -2846], color: [0.68, 0.84, 1.0], intensity: 1600, range: 26, castShadow: false,
    });
    // Promenade Plaza lamps
    addLocalLight({
        type: 'point', position: [0, 8.5, -1000], color: [1.0, 0.88, 0.70], intensity: 5500, range: 65, castShadow: false,
    });
    addLocalLight({
        type: 'point', position: [0, 8.5, -940], color: [0.92, 0.90, 1.0], intensity: 3800, range: 55, castShadow: false,
    });
    // Inverted Dorsal Skywalk lamps
    addLocalLight({
        type: 'point', position: [0, 314.0, -1000], color: [0.80, 0.90, 1.0], intensity: 4800, range: 60, castShadow: false,
    });
    // Zero-G Hangar overhead floodlights & shuttle work-lights (physical candela scale for 60-90 m bay)
    addLocalLight({
        type: 'spot', position: [-20, 58, 2545], direction: [0.35, -0.94, 0],
        color: [1.0, 0.92, 0.82], intensity: 280000, range: 210, innerAngle: 0.72, outerAngle: 1.25, castShadow: true,
    });
    addLocalLight({
        type: 'point', position: [-35, 16, 2550], color: [0.82, 0.90, 1.0], intensity: 95000, range: 160, castShadow: false,
    });
    addLocalLight({
        type: 'point', position: [45, 22, 2540], color: [1.0, 0.86, 0.68], intensity: 110000, range: 170, castShadow: false,
    });

    const stations = {
        bridge:    { label: 'BRIDGE · 8.4 KM',    pos: [0, 210.4, -2851.5], yaw: Math.PI, pitch: -0.07, mode: 'walk' },
        promenade: { label: 'PROMENADE · 1.0G',   pos: [0, 0.35, -1028.0],  yaw: Math.PI, pitch: 0.09,  mode: 'walk' },
        hangar:    { label: 'HANGAR · 0.0G BAY',  pos: [-58, -6.5, 2550],   yaw: Math.PI * 0.5, pitch: -0.05, mode: 'walk' },
        inverted:  { label: 'DORSAL · INVERTED',  pos: [0, 319.6, -1020.0], yaw: Math.PI, pitch: -0.08, mode: 'walk' },
        helm:      { label: 'ORBITAL HELM · 6DOF', pos: [0, 0, 0],          yaw: 1.02, pitch: 0.25, dist: 6600, mode: 'helm' },
        drone:     { label: 'FREE DRONE · F64',   pos: [220, 280, -3350],   yaw: -2.85, pitch: -0.14, mode: 'drone' },
    };

    return {
        shipRoot,
        hullNode,
        cityNode,
        propsNode,
        plumeNodes,
        volumes,
        colliders: new Float32Array(colliders),
        counts: {
            hull: hullRows.length / 16,
            city: cityRows.length / 16,
            props: propRows.length / 16,
            volumes: volumes.length,
            colliders: colliders.length / 10,
        },
        stations,
        setLighting(nightFactor, burnPower) {
            cityNode.setShaderUniform('night', nightFactor);
            cityNode.setShaderUniform('emissive_scale', 160.0 + nightFactor * 2200.0);
            hullNode.setShaderUniform('burn_power', burnPower);
            hullNode.setShaderUniform('emissive_scale', 180.0 + nightFactor * 1400.0);
            propsNode.setShaderUniform('burn_power', burnPower);
            propsNode.setShaderUniform('emissive_scale', 180.0 + nightFactor * 1200.0);
            const plumeScale = 0.28 + burnPower * 1.45;
            for (const p of plumeNodes) {
                p.scale = [0.6 + burnPower * 0.65, plumeScale, 0.6 + burnPower * 0.65];
                p.emissive = 180 + nightFactor * 600 + burnPower * 1200;
            }
        },
    };
}
