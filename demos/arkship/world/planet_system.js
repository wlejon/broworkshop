// Planetary orbital system:
// - Aurelia: R = 6,360 km procedural cube-sphere planet via bro.tiles + Hillaire atmosphere
// - Selene: R = 1,100 km cratered moon in high orbit
// - Velocity-Verlet f64 orbital integrator keeping sub-millimetre precision at 7.66 km/s

const fs = require('fs');

export const PLANET_RADIUS = 6360000.0;
export const PLANET_MU = 3.986004418e14;
const TILE = 32;
const BORDER = 2;
const CELLS = TILE + 2 * BORDER; // 36
const CAPACITY = 384;            // divisible by atlas^2 = 4 (96 layers)
const MAX_LEVEL = 14;
const PRODUCE_PER_UPDATE = 16;

const MOON_RADIUS = 1100000.0;
const MOON_POS_PLANET = [15500000.0, 4200000.0, -14800000.0];

function readApp(rel) {
    return fs.readFileSync(bro.resolvePath('/app/' + rel), 'utf-8');
}

function buildPatchMesh(tile) {
    const N = tile + 1;
    const pos = [];
    const idx = [];
    for (let j = 0; j < N; j++) {
        for (let i = 0; i < N; i++) pos.push(i, 0, j);
    }
    for (let j = 0; j < tile; j++) {
        for (let i = 0; i < tile; i++) {
            const a = j * N + i, b = a + 1, c = a + N, d = c + 1;
            // Cube-sphere (u x v) points outward on all 6 faces -> CCW outward winding is (a, b, d), (a, d, c).
            idx.push(a, b, d, a, d, c);
        }
    }
    // Edge skirts drop inward along -radial to hide cracks between adjacent levels.
    const edges = [[], [], [], []];
    for (let k = 0; k < N; k++) {
        edges[0].push([k, 0]);
        edges[1].push([tile, k]);
        edges[2].push([tile - k, tile]);
        edges[3].push([0, tile - k]);
    }
    for (const e of edges) {
        const base = pos.length / 3;
        for (const [i, j] of e) pos.push(i, 1, j);
        for (let k = 0; k + 1 < e.length; k++) {
            const t0 = e[k][1] * N + e[k][0];
            const t1 = e[k + 1][1] * N + e[k + 1][0];
            idx.push(t0, base + k, t1, t1, base + k, base + k + 1);
        }
    }
    const normals = new Float32Array(pos.length);
    for (let i = 1; i < normals.length; i += 3) normals[i] = 1;
    return new bro.mesh.Mesh({
        positions: new Float32Array(pos),
        normals,
        indices: new Uint32Array(idx),
    });
}

function norm3(v) {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
}

export function createPlanetSystem(scene) {
    const produceSrc = readApp('shaders/planet_produce.bk');
    const drawSrc = readApp('shaders/planet_mesh.bk');
    const moonSrc = readApp('shaders/moon.bk');

    const kMod = bro.kernel.compile(produceSrc, {
        file: bro.resolvePath('/app/shaders/planet_produce.bk'),
        modules: { tiles: bro.tiles.module },
    });
    const kTile = kMod.kernel('k_planet_tile');

    const cache = bro.tiles.createCache({
        domain: { type: 'cubeSphere', radius: PLANET_RADIUS, center: [0, 0, 0] },
        tileSize: TILE,
        border: BORDER,
        capacity: CAPACITY,
        maxLevel: MAX_LEVEL,
        minHeight: -500,
        maxHeight: 8000,
        pixelsPerCell: 6.0,
        producePerUpdate: PRODUCE_PER_UPDATE,
        layers: { position: 16, surface: 16 },
        produce(batch) {
            kTile.dispatch(
                [CELLS, CELLS, batch.count],
                batch.table,
                this.layer('position'),
                this.layer('surface'),
            );
        },
    });

    const planetNode = scene.createInstancedMesh({
        name: 'aurelia_planet',
        mesh: buildPatchMesh(TILE),
        capacity: CAPACITY,
        instances: new Float32Array(0),
        color: [1, 1, 1],
        castsShadow: false,
        receivesShadow: false,
        doubleSided: false,
    });
    planetNode.setCullBounds([-3.2e7, -3.2e7, -3.2e7], [3.2e7, 3.2e7, 3.2e7]);
    planetNode.drawOrder = 30;
    planetNode.setShaderModule(drawSrc, bro.resolvePath('/app/shaders/planet_mesh.bk'));
    planetNode.setShaderTexture('pos_tex', {
        buffer: cache.layer('position'),
        width: CELLS, height: CELLS, layers: CAPACITY, atlas: 2, channels: 4, format: 'float32',
    });
    planetNode.setShaderTexture('surf_tex', {
        buffer: cache.layer('surface'),
        width: CELLS, height: CELLS, layers: CAPACITY, atlas: 2, channels: 4, format: 'float32',
    });
    planetNode.setShaderBuffer('tiles', cache.drawList);

    // Cratered moon Selene positioned via f64 node.origin relative to ship co-moving space.
    const moonNode = scene.createMesh({
        name: 'selene_moon',
        mesh: 'sphere',
        radius: MOON_RADIUS,
        segments: 48,
        rings: 32,
        castsShadow: false,
        receivesShadow: false,
    });
    moonNode.setShaderModule(moonSrc, bro.resolvePath('/app/shaders/moon.bk'));
    moonNode.drawOrder = 35;

    // Directional sun (physical 128,000 lux above the atmosphere).
    const sunDir = norm3([0.55, 0.72, -0.42]);
    const sunLight = scene.createLight({
        name: 'sol_sun',
        type: 'directional',
        direction: [-sunDir[0], -sunDir[1], -sunDir[2]],
        color: [1.0, 0.98, 0.95],
        intensity: 128000,
        castShadow: true,
        shadowDistance: 10000,
        shadowBias: 0.0005,
        shadowNormalBias: 0.04,
    });

    scene.setStarfield({ starCount: 1800, starSize: 1.15 });

    // f64 orbital state in planet-centered coordinates:
    // Ship orbits Aurelia with Aurelia directly "below" (-Y) in the initial day preset
    // so the curved blue horizon sweeps cleanly underneath the 8.4 km hull and through the skylights.
    const orbitPosD = new Float64Array(3);
    const orbitVelD = new Float64Array(3);
    let currentPreset = 'day';
    let nightFactor = 0.0;

    function setOrbitPreset(preset) {
        currentPreset = preset;
        const alt = preset === 'terminator' ? 390000.0 : preset === 'night' ? 450000.0 : 420000.0;
        const r = PLANET_RADIUS + alt;
        const vCirc = Math.sqrt(PLANET_MU / r); // ~7,660 m/s

        // Position the ship on the +Y orbital pole relative to Aurelia so Aurelia sits
        // directly below (-Y) the ventral hull, and vary sun elevation for Day / Terminator / Night.
        orbitPosD[0] = 0.0;
        orbitPosD[1] = r;
        orbitPosD[2] = 0.0;
        // Prograde orbital velocity along -Z (nose-forward) at ~7,660 m/s!
        orbitVelD[0] = 0.0;
        orbitVelD[1] = 0.0;
        orbitVelD[2] = -vCirc;

        let sDir;
        if (preset === 'terminator') {
            sDir = norm3([0.88, 0.11, -0.46]);
            nightFactor = 0.58;
        } else if (preset === 'night') {
            sDir = norm3([0.42, -0.58, -0.69]);
            nightFactor = 1.0;
        } else {
            sDir = norm3([0.52, 0.76, -0.39]);
            nightFactor = 0.0;
        }
        sunDir[0] = sDir[0]; sunDir[1] = sDir[1]; sunDir[2] = sDir[2];
        sunLight.direction = [-sDir[0], -sDir[1], -sDir[2]];
    }

    function gravAccel(p, out) {
        const r2 = Math.max(1e-6, p[0] * p[0] + p[1] * p[1] + p[2] * p[2]);
        const r = Math.sqrt(r2);
        const inv = -PLANET_MU / (r2 * r);
        out[0] = p[0] * inv;
        out[1] = p[1] * inv;
        out[2] = p[2] * inv;
    }

    const a0 = new Float64Array(3);
    const a1 = new Float64Array(3);

    function stepOrbit(dt, thrustAccelWorldD) {
        const tx = thrustAccelWorldD ? thrustAccelWorldD[0] : 0.0;
        const ty = thrustAccelWorldD ? thrustAccelWorldD[1] : 0.0;
        const tz = thrustAccelWorldD ? thrustAccelWorldD[2] : 0.0;
        gravAccel(orbitPosD, a0);
        a0[0] += tx; a0[1] += ty; a0[2] += tz;
        const hdt2 = 0.5 * dt * dt;
        orbitPosD[0] += orbitVelD[0] * dt + a0[0] * hdt2;
        orbitPosD[1] += orbitVelD[1] * dt + a0[1] * hdt2;
        orbitPosD[2] += orbitVelD[2] * dt + a0[2] * hdt2;
        gravAccel(orbitPosD, a1);
        a1[0] += tx; a1[1] += ty; a1[2] += tz;
        const hdt = 0.5 * dt;
        orbitVelD[0] += (a0[0] + a1[0]) * hdt;
        orbitVelD[1] += (a0[1] + a1[1]) * hdt;
        orbitVelD[2] += (a0[2] + a1[2]) * hdt;
    }

    const eyeInPlanet = [0, 0, 0];
    const camHi = [0, 0, 0, 0];
    const camLo = [0, 0, 0, 0];

    function updateRender(camCoMovingD, camFwd, camUp, fovDeg, vw, vh) {
        eyeInPlanet[0] = orbitPosD[0] + camCoMovingD[0];
        eyeInPlanet[1] = orbitPosD[1] + camCoMovingD[1];
        eyeInPlanet[2] = orbitPosD[2] + camCoMovingD[2];

        cache.update({
            position: eyeInPlanet,
            forward: camFwd,
            up: camUp,
            fov: fovDeg,
            viewportWidth: vw,
            viewportHeight: vh,
        });
        if (planetNode.instanceCount !== cache.drawCount) {
            planetNode.setInstanceCount(cache.drawCount);
        }

        for (let k = 0; k < 3; k++) {
            const hi = Math.fround(eyeInPlanet[k]);
            camHi[k] = hi;
            camLo[k] = eyeInPlanet[k] - hi;
        }
        planetNode.setShaderUniform('cam_hi', camHi);
        planetNode.setShaderUniform('cam_lo', camLo);
        planetNode.setShaderUniform('sun_dir', [sunDir[0], sunDir[1], sunDir[2], 0]);
        planetNode.setShaderUniform('planet_center', [-orbitPosD[0], -orbitPosD[1], -orbitPosD[2], 0]);

        // Keep Hillaire atmosphere shell locked to Aurelia in co-moving f64 scene space.
        scene.setAtmosphere({
            enabled: true,
            planetRadius: PLANET_RADIUS,
            thickness: 100000,
            planetCenter: [-orbitPosD[0], -orbitPosD[1], -orbitPosD[2]],
            turbidity: 4.5,
            groundAlbedo: [0.14, 0.22, 0.34],
            sunDirection: [sunDir[0], sunDir[1], sunDir[2]],
            sunColor: [1.0, 0.98, 0.95],
            sunIntensity: 128000,
            sunAngularRadius: 0.004675,
        });

        // Place Selene relative to ship co-moving origin using f64 node.origin.
        moonNode.origin = [
            MOON_POS_PLANET[0] - orbitPosD[0],
            MOON_POS_PLANET[1] - orbitPosD[1],
            MOON_POS_PLANET[2] - orbitPosD[2],
        ];
    }

    setOrbitPreset('day');

    return {
        cache,
        planetNode,
        moonNode,
        sunLight,
        orbitPosD,
        orbitVelD,
        setOrbitPreset,
        stepOrbit,
        updateRender,
        getPreset: () => currentPreset,
        getNightFactor: () => nightFactor,
        getAltitude: () => Math.hypot(orbitPosD[0], orbitPosD[1], orbitPosD[2]) - PLANET_RADIUS,
        getSpeed: () => Math.hypot(orbitVelD[0], orbitVelD[1], orbitVelD[2]),
        getSunDir: () => sunDir,
    };
}
