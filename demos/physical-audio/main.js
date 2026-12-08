// Physical Audio Lab — Box3D objects knocked, dropped, and slid purely from
// their declared physical materials (no bespoke sound-event script).

const ctx = new AudioContext();
ctx.masterGain = 0.85;

const world = bro.dynamics.createWorld({ gravity: [0, -9.81, 0] });
world.hitSpeed = 0.25;
bro.audio.bindWorld(world);
bro.audio.setListener([0, 2.2, 6.0], [0, -0.2, -1], [0, 1, 0]);

// Ground slab (concrete) and two resonant test tables (steel slab + wood plank).
const floorId = world.addBox({ position: [0, -0.25, 0], half: [12, 0.25, 12], mass: 0, material: 'concrete' });
const steelPlate = world.addBox({ position: [-2.2, 0.6, 0], half: [1.3, 0.04, 0.9], mass: 0, material: 'steel' });
const woodTable = world.addBox({ position: [2.2, 0.6, 0], half: [1.3, 0.06, 0.9], mass: 0, material: 'wood' });

const bodies = [
    { id: floorId, half: [12, 0.25, 12], color: '#39404b' },
    { id: steelPlate, half: [1.3, 0.04, 0.9], color: '#7b8fa6' },
    { id: woodTable, half: [1.3, 0.06, 0.9], color: '#9c6e44' },
];

const COLORS = {
    steel: '#b9cce0',
    glass: '#8be1f2',
    wood: '#b9834e',
    plastic: '#e06b6b',
    concrete: '#8a8f99',
    stone: '#7b7c74',
};

function dropObject(material, x, size = 0.24) {
    const id = world.addBox({
        position: [x, 2.6, (Math.random() - 0.5) * 0.4],
        half: [size, size, size],
        mass: material === 'steel' ? 4.5 : material === 'plastic' ? 0.5 : 1.5,
        restitution: material === 'steel' ? 0.35 : 0.15,
        material,
    });
    bodies.push({ id, half: [size, size, size], color: COLORS[material] || '#ccc' });
    return id;
}

function slideBlock() {
    const id = world.addBox({
        position: [-3.0, 0.85, 0],
        half: [0.28, 0.18, 0.28],
        mass: 3.0,
        friction: 0.45,
        velocity: [4.2, 0, 0],
        material: 'stone',
    });
    bodies.push({ id, half: [0.28, 0.18, 0.28], color: COLORS.stone });
    return id;
}

function rubbleBurst() {
    for (let i = 0; i < 32; i++) {
        const x = (Math.random() - 0.5) * 8;
        const z = -2 - Math.random() * 14;
        const s = 0.12 + Math.random() * 0.18;
        const id = world.addBox({
            position: [x, 2.0 + Math.random() * 2.5, z],
            half: [s, s, s],
            mass: 0.8 + s * 6,
            material: i % 3 === 0 ? 'stone' : 'concrete',
        });
        bodies.push({ id, half: [s, s, s], color: COLORS.concrete });
    }
}

window.physicalAudioDemo = { world, dropObject, slideBlock, rubbleBurst };

document.getElementById('btn-steel').addEventListener('click', () => dropObject('steel', -2.2, 0.22));
document.getElementById('btn-glass').addEventListener('click', () => dropObject('glass', -1.8, 0.16));
document.getElementById('btn-wood').addEventListener('click', () => dropObject('wood', 2.2, 0.24));
document.getElementById('btn-plastic').addEventListener('click', () => dropObject('plastic', -2.2, 0.22));
document.getElementById('btn-slide').addEventListener('click', () => slideBlock());
document.getElementById('btn-rubble').addEventListener('click', () => rubbleBurst());

const canvas = document.getElementById('viewport');
const g2d = canvas.getContext('2d');
const statsEl = document.getElementById('stats');

function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
}
resize();
window.addEventListener('resize', resize);

// Seed an initial demonstration drop on startup.
dropObject('steel', -2.2, 0.22);
dropObject('wood', 2.2, 0.26);

function frame() {
    world.step(1 / 60, 4);

    // Simple 2D side-projection view of the Box3D bodies.
    const w = canvas.width, h = canvas.height;
    g2d.fillStyle = '#14171d';
    g2d.fillRect(0, 0, w, h);
    const scale = Math.min(w / 14, h / 8);
    const ox = w * 0.5, oy = h * 0.78;
    for (const b of bodies) {
        if (!world.hasBody(b.id)) continue;
        const pose = world.pose(b.id);
        const px = ox + pose[0] * scale;
        const py = oy - pose[1] * scale;
        const bw = b.half[0] * 2 * scale;
        const bh = b.half[1] * 2 * scale;
        g2d.fillStyle = b.color;
        g2d.fillRect(px - bw * 0.5, py - bh * 0.5, bw, bh);
    }

    const st = bro.audio.stats();
    const tl = bro.audio.timelineStats();
    statsEl.textContent =
        `voices: ${st.activeVoices} active / ${st.virtualEmitters} virtual / ${st.clusteredVoices} cluster\n` +
        `emitters: ${st.totalEmitters}  cpu: ${(st.estimatedCpuLoad * 100).toFixed(2)}%\n` +
        `scheduled: ${tl.totalScheduled}  late: ${tl.pipelineLateEvents}`;

    requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
