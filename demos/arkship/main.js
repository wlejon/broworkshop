// Arkship Hyperion — 8.4 km Orbital City-Vessel with Human-Level Walkable Detail.
// Exercises all four engine milestones together:
//   1. bro.dynamics nested f64 Frames, 4 spatial GravityZones, sleeping props, transferBody
//   2. bro.scene f64 floating-origin node.origin + cameraOrigin with warm virtual shadow pages
//   3. 6-DOF frame-anchored voxel GI (setBounce({ frame })) + 60+ shaped InteriorVolumeNodes
//   4. InstancedMeshNode per-LOD .bk shader specialization (city, hull, human props)
//   + bro.tiles GPU cubeSphere planet (Aurelia, R=6,360 km) & cratered moon (Selene)

import { createPlanetSystem } from "/app/world/planet_system.js";
import { buildArkship, SHIP_LENGTH } from "/app/world/ship_builder.js";
import { createShipPhysics } from "/app/world/ship_physics.js";
import { createArkshipController } from "/app/player/controller.js";

const canvas = document.getElementById('stage');
canvas.width = window.innerWidth || 1600;
canvas.height = window.innerHeight || 960;

const scene = canvas.getContext('scene');
if (!scene || !bro.tiles || !bro.dynamics || !bro.kernel) {
    document.getElementById('unavailable').hidden = false;
    document.getElementById('hud').hidden = true;
    throw new Error('Arkship requires bro.scene, bro.tiles, bro.dynamics, and bro.kernel');
}

// Physical HDR pipeline: ACES tonemap, incident auto-exposure, SSR, bloom, 6-DOF bounce GI.
scene.setToneMap({ mode: 'aces', gamma: 2.2 });
scene.setExposure({ mode: 'auto', meter: 'incident', minEv: -5.5, maxEv: 16, speedUp: 4.5, speedDown: 2.2 });
scene.setBloom({ threshold: 1.4, intensity: 0.22, radius: 1.0 });
scene.setSSR({ enabled: true, maxDistance: 28, steps: 32, thickness: 0.35, intensity: 0.65 });
scene.setAmbient({ color: [0.02, 0.03, 0.05] });

const planets = createPlanetSystem(scene);
const ship = buildArkship(scene);
const physics = createShipPhysics(scene, ship);
const controller = createArkshipController(canvas, ship, physics);

// Lock 6-DOF voxel GI clipmap to shipRoot so interior color bounce stays warm at 7.66 km/s & tumble!
scene.setBounce({ intensity: 1.15, voxel: 0.5, frame: ship.shipRoot });

// HUD wiring
const hudEl = document.getElementById('hud');
const hintEl = document.getElementById('hudHint');
const reticleEl = document.getElementById('reticle');
const badgeEl = document.getElementById('stationBadge');
const telemetryEl = document.getElementById('telemetry');
const btnBurn = document.getElementById('btnBurn');
const btnEject = document.getElementById('btnEject');
const btnImpulse = document.getElementById('btnImpulse');

function syncButtons() {
    const st = controller.getStation();
    const orb = planets.getPreset();
    for (const b of document.querySelectorAll('#stationBtns .ark-btn')) {
        b.classList.toggle('active', b.dataset.station === st);
    }
    for (const b of document.querySelectorAll('#orbitBtns .ark-btn')) {
        b.classList.toggle('active', b.dataset.orbit === orb);
    }
    badgeEl.textContent = ship.stations[st]?.label || st.toUpperCase();
    reticleEl.hidden = controller.getMode() !== 'walk';
}

function selectStation(id) {
    if (controller.setStation(id)) syncButtons();
}

function selectOrbit(preset) {
    planets.setOrbitPreset(preset);
    syncButtons();
}

document.getElementById('stationBtns').addEventListener('click', (e) => {
    const id = e.target?.dataset?.station;
    if (id) selectStation(id);
});
document.getElementById('orbitBtns').addEventListener('click', (e) => {
    const orb = e.target?.dataset?.orbit;
    if (orb) selectOrbit(orb);
});
btnBurn.addEventListener('click', () => physics.triggerBurn(17.6, 2.6));
btnEject.addEventListener('click', () => physics.ejectHangarPod());
btnImpulse.addEventListener('click', () => {
    const pose = controller.cameraPose(physics.getShipQuat());
    physics.fireImpulse(pose.eyeLocal, pose.fwdLocal);
});

let hudHidden = false;
window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    if (e.code === 'Digit1') selectStation('bridge');
    else if (e.code === 'Digit2') selectStation('promenade');
    else if (e.code === 'Digit3') selectStation('hangar');
    else if (e.code === 'Digit4') selectStation('inverted');
    else if (e.code === 'Digit5') selectStation('helm');
    else if (e.code === 'KeyV') selectStation('drone');
    else if (e.code === 'Digit6') selectOrbit('day');
    else if (e.code === 'Digit7') selectOrbit('terminator');
    else if (e.code === 'Digit8') selectOrbit('night');
    else if (e.code === 'KeyB') physics.triggerBurn(17.6, 2.6);
    else if (e.code === 'KeyE') physics.ejectHangarPod();
    else if (e.code === 'KeyF') {
        const pose = controller.cameraPose(physics.getShipQuat());
        physics.fireImpulse(pose.eyeLocal, pose.fwdLocal);
    } else if (e.code === 'KeyH') {
        hudHidden = !hudHidden;
        hudEl.hidden = hudHidden;
        hintEl.hidden = hudHidden;
    }
});

window.addEventListener('resize', () => {
    canvas.width = window.innerWidth || 1600;
    canvas.height = window.innerHeight || 960;
});

syncButtons();

// Main simulation & render loop
let lastMs = performance.now();
let lastHudMs = 0;
let fpsSmooth = 60;
let frameCount = 0;
let overrideMove = null;

function tick(nowMs) {
    const rawDt = (nowMs - lastMs) / 1000;
    lastMs = nowMs;
    const dt = Math.max(0.001, Math.min(0.033, rawDt > 0 ? rawDt : 1 / 60));
    if (rawDt > 0) fpsSmooth = fpsSmooth * 0.9 + (1 / rawDt) * 0.1;

    const angCmd = controller.step(dt, overrideMove);
    const phys = physics.step(dt, angCmd);

    // Integrate real f64 Keplerian orbit around Aurelia + main-engine thrust acceleration.
    planets.stepOrbit(dt, phys.burnWorldAccel);
    ship.setLighting(planets.getNightFactor(), phys.burnPower);

    // Update camera in co-moving f64 space (eye = [0,0,0], origin = camOriginD) -> warm shadows!
    const cam = controller.cameraPose(phys.shipQuat);
    const fov = 62;
    scene.setCamera({
        eye: [0, 0, 0],
        origin: cam.camOriginD,
        quaternion: cam.camQuat,
        fov,
        near: 0.12,
        far: 50000000,
    });

    // Update Aurelia cube-sphere tile cache, atmosphere planetCenter, and Selene f64 origin.
    planets.updateRender(cam.camOriginD, cam.fwdWorld, cam.upWorld, fov, canvas.width, canvas.height);

    // Update HUD at 4 Hz so hot frames never trigger DOM layout flushes.
    if (nowMs - lastHudMs >= 250 || frameCount < 2) {
        lastHudMs = nowMs;
        const cs = scene.cullStats();
        const zone = physics.zoneNameAt(controller.getLocalPos());
        const altKm = (planets.getAltitude() / 1000).toFixed(1);
        const velMs = planets.getSpeed().toFixed(0);
        btnBurn.classList.toggle('burn-active', physics.isBurning());
        telemetryEl.textContent =
            `Orbit  ${altKm} km  ·  ${velMs} m/s  (${planets.getPreset()})\n` +
            `Zone   ${zone.name}  ·  ${phys.awakeDeck}/${phys.totalDeck} awake  ·  ${phys.ejectedCount} pods\n` +
            `Shadow ${cs.shadowPagesResident} res / ${cs.shadowPagesDrawn} drawn  ·  ${cs.shadowMoving.length} moving\n` +
            `Tiles  ${planets.cache.drawCount} drawn / ${planets.cache.resident} res  ·  ${fpsSmooth.toFixed(0)} fps`;
    }

    frameCount++;
    requestAnimationFrame(tick);
}

requestAnimationFrame(tick);

// Programmatic test & inspection hook for headless verification.
globalThis.__arkship = {
    SHIP_LENGTH,
    scene,
    planets,
    ship,
    physics,
    controller,
    setStation: selectStation,
    setOrbitPreset: selectOrbit,
    triggerBurn: (a, d) => physics.triggerBurn(a, d),
    ejectPod: () => physics.ejectHangarPod(),
    fireImpulse: () => {
        const pose = controller.cameraPose(physics.getShipQuat());
        return physics.fireImpulse(pose.eyeLocal, pose.fwdLocal);
    },
    setOverrideMove: (m) => { overrideMove = m; },
    stats: () => ({
        frameCount,
        altitude: planets.getAltitude(),
        speed: planets.getSpeed(),
        awakeDeck: physics.getAwakeDeck(),
        totalDeck: physics.getTotalDeck(),
        ejectedCount: physics.getEjectedCount(),
        cull: scene.cullStats(),
        counts: ship.counts,
    }),
};
