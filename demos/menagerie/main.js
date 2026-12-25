// Menagerie: every beast lib/nature has, as the places have them, each in its
// paddock on a meadow under the sky. They graze, look up and wander; a beast's
// chip (or its label) takes the eye to it, where it can be asked to walk,
// trot, gallop, graze or call. globalThis.herd also makes a crowd of cows, for
// what a crowd of the engine's creatures costs.
import { asButton } from "/lib/kit/dom.js";
import { sceneViewport, orbitRotation } from "/lib/kit/viewport3d.js";
import { Beast, bodyOf, skinned } from "/lib/nature/beast.js";
import { hook } from "/lib/nature/build.js";
import { BEAR, bearOpts, bearParts } from "/lib/nature/bear.js";
import { COW,COW_DOWN, cowOpts, cowParts } from "/lib/nature/cow.js";
import { DEER, STAG, deerOpts, deerParts } from "/lib/nature/deer.js";
import { HORSE, horseOpts, horseParts } from "/lib/nature/horse.js";
import { LEOPARD, leopardOpts, leopardParts } from "/lib/nature/leopard.js";
import { HARE, hareOpts, hareParts } from "/lib/nature/hare.js";
import { IGUANA, iguanaOpts, iguanaParts } from "/lib/nature/iguana.js";
import { COURSER, courserOpts, courserParts } from "/lib/nature/courser.js";
import { STRIDER, striderOpts, striderParts } from "/lib/nature/strider.js";
import { PUFF, puffOpts, puffParts } from "/lib/nature/puff.js";
import { FAUN, faunOpts, faunParts } from "/lib/nature/faun.js";
import { HEXA, hexaOpts, hexaParts } from "/lib/nature/hexa.js";
import { footing } from "/lib/nature/footing.js";
import { wild } from "./wild.js";
import { BIRDS, createFlock } from "./birds.js";
import { meadowHeron } from "./heron.js";

const smooth = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/** The beasts: what each is made of, its hook, how tall it stands, and whether it lies. */
const KINDS = [
    { id: 'cow', name: 'Cow', frame: COW, parts: () => cowParts(false), opts: () => cowOpts(false), hook: 'cow', uniforms: (i) => ({ own: 3.1 + 7.7 * i, black: 0.5, rain: 0 }), top: 1.75 },
    { id: 'lying', name: 'Cow, lying', frame: COW, parts: () => cowParts(true), opts: () => cowOpts(true), hook: 'cow', uniforms: (i) => ({ own: 3.1 + 7.7 * i, black: 0.56, rain: 0 }), top: 1.25, lies: true },
    { id: 'horse', name: 'Bay horse', frame: HORSE, parts: horseParts, opts: horseOpts, hook: 'horse', uniforms: (i) => ({ tone: 1, own: 5.1 * i }), top: 2.25 },
    { id: 'hind', name: 'Red deer hind', frame: DEER, parts: () => deerParts(false), opts: () => deerOpts(false), hook: 'deer', uniforms: (i) => ({ tone: 1, own: 7.3 * i }), top: 1.7 },
    // (The leopard between the deer, whom it hunts.)
    { id: 'leopard', name: 'Leopard', frame: LEOPARD, parts: leopardParts, opts: leopardOpts, hook: 'leopard', uniforms: (i) => ({ tone: 1, own: 3.7 * i }), top: 0.8 },
    { id: 'stag', name: 'Red deer stag', frame: STAG, parts: () => deerParts(true), opts: () => deerOpts(true), hook: 'deer', uniforms: (i) => ({ tone: 0.95, own: 7.3 * i }), top: 2.3, crown: true },
    { id: 'bear', name: 'Brown bear', frame: BEAR, parts: bearParts, opts: bearOpts, hook: 'bear', uniforms: (i) => ({ tone: 1, own: 2.9 * i }), top: 1.1 },
    { id: 'hare', name: 'Brown hare', frame: HARE, parts: hareParts, opts: hareOpts, hook: 'hare', uniforms: (i) => ({ tone: 1, own: 4.3 * i }), top: 0.45 },
    { id: 'iguana', name: 'Green iguana', frame: IGUANA, parts: iguanaParts, opts: iguanaOpts, hook: 'iguana', uniforms: (i) => ({ tone: 1, own: 2.3 * i }), top: 0.25 },
    { id: 'courser', name: 'Courser', frame: COURSER, parts: courserParts, opts: courserOpts, hook: 'courser', uniforms: (i) => ({ tone: 1, own: 4.1 * i }), top: 1.2 },
    { id: 'strider', name: 'Strider', frame: STRIDER, parts: striderParts, opts: striderOpts, hook: 'fur', uniforms: (i) => ({ tone: 1, own: 3.7 * i }), top: 1.4 },
    { id: 'puff', name: 'Puff', frame: PUFF, parts: puffParts, opts: puffOpts, hook: 'courser', uniforms: (i) => ({ tone: 1, own: 5.3 * i }), top: 1.25 },
    { id: 'faun', name: 'Faun', frame: FAUN, parts: faunParts, opts: faunOpts, hook: 'fur', uniforms: (i) => ({ tone: 1, own: 6.1 * i }), top: 1.45 },
    { id: 'hexa', name: 'Hexa', frame: HEXA, parts: hexaParts, opts: hexaOpts, hook: 'fur', uniforms: (i) => ({ tone: 1, own: 7.3 * i }), top: 1.8 },
];
/** How far apart their paddocks are (m), and how far each wanders in its own. */
const APART = 8.5, ROAM = 2.6;
/** Asked of the one looked at: its pace (m/s) and the circle it goes about its paddock on. */
const ACTS = { walk: [1.0, 2.6], trot: [2.4, 3.6], gallop: [4.6, 4.2] };
/** Looking over them all. */
const ALL = { at: [0, 0.9, 0], dist: 30 };

const vp = sceneViewport('#stage', { orbit: { target: ALL.at, rot: orbitRotation(0, -0.14), dist: ALL.dist, fov: 40, near: 0.1, far: 3000 } });
const { scene } = vp;
const sun = scene.createLight({ type: 'directional', direction: [-0.55, -0.5, -0.45], color: [1, 0.97, 0.92], intensity: 128000, castsShadow: true, name: 'sun' });
scene.setAtmosphere({ groundAlbedo: [0.1, 0.13, 0.05] });
scene.setExposure({ mode: 'auto' });
scene.createMesh({ name: 'meadow', mesh: 'plane', halfW: 600, halfD: 600, color: '#3f5226', roughness: 0.95 });
const land = footing(() => 0);

const each = [];
/** The beasts in their paddocks, each with its label. */
async function gallery() {
    const labels = document.getElementById('labels');
    for (const [i, kind] of KINDS.entries()) {
        const home = [(i - (KINDS.length - 1) / 2) * APART, 0], body = bodyOf(scene, kind.frame, kind.parts(), kind.opts());
        const b = new Beast(scene, { name: kind.name, ...body }, kind.frame, land, ...home, { yaw: (i % 2 ? -1 : 1) * (1.0 + 0.3 * Math.sin(i * 2.1)), height: kind.lies ? -COW_DOWN : 0 });
        await hook(b.node, kind.hook, kind.uniforms(i));
        const label = document.createElement('div');
        label.className = 'label';
        label.textContent = kind.name;
        label.onclick = () => focus(each.indexOf(b));
        asButton(label);
        labels.append(label);
        Object.assign(b, { kind, home, label, left: 1 + 3 * Math.random(), act: null, down: kind.lies ? 0 : 1 });
        b.step(1e-3);
        each.push(b);
    }
}

/** Turn it toward (x, z) at `pace`, slowing as it comes there or turns hard. */
function steer(b, [x, z], pace) {
    const wx = x - b.x, wz = z - b.z, far = Math.hypot(wx, wz);
    if (far < 0.3) { b.going = 0; b.turn = 0; return true; }
    const a = Math.atan2(wx, wz) - b.yaw, bend = Math.atan2(Math.sin(a), Math.cos(a)), most = pace > 1.5 ? 2.0 : 0.8;
    b.turn = Math.max(-most, Math.min(most, 2.5 * bend));
    b.going = pace * smooth(2, 0.6, Math.abs(bend)) * (pace > 1.5 ? 1 : 0.25 + 0.75 * smooth(0, 1.5, far));
    return false;
}

/** What one does: as it is asked, else as it likes. */
function live(b, dt) {
    const { home } = b;
    b.left -= dt;
    if (b.kind.lies) {
        // Lying, she chews and looks about her.
        b.going = b.turn = 0;
        if (b.left < 0) { b.look = Math.random() < 0.5 ? 0 : (Math.random() - 0.5) * 2; b.left = 3 + 6 * Math.random(); }
        return;
    }
    // (Left to itself, it is first as it is with the others: hunting, or bolting from a hunter.)
    if (!b.act && wild(b, each, steer, dt)) return;
    const act = ACTS[b.act];
    if (act) {
        // About its paddock, a little ahead of where it is on the circle.
        const [pace, r] = act, a = Math.atan2(b.x - home[0], b.z - home[1]) + 0.55;
        b.down = 0; b.look = 0;
        steer(b, [home[0] + r * Math.sin(a), home[1] + r * Math.cos(a)], pace);
        return;
    }
    if (b.act === 'graze') { b.down = 1; b.to = null; }
    else if (b.left < 0) {
        const roll = Math.random(), strayed = Math.hypot(b.x - home[0], b.z - home[1]) > ROAM;
        if (strayed) { const a = Math.random() * 6.283, q = ROAM * 0.5 * Math.random(); b.to = [home[0] + q * Math.sin(a), home[1] + q * Math.cos(a)]; b.down = 0.1; b.left = 20; }
        else if (roll < 0.3) { b.down = 0; b.to = null; b.look = (Math.random() - 0.5) * 2; b.left = 3 + 6 * Math.random(); }
        else if (roll < 0.4) { b.down = 0; b.to = null; b.calling = 2.5; b.left = 4; }
        else { const a = b.yaw + (Math.random() - 0.5) * 1.6, q = 0.4 + 1.1 * Math.random(); b.to = [b.x + q * Math.sin(a), b.z + q * Math.cos(a)]; b.down = 1; b.left = 5 + 9 * Math.random(); }
    }
    b.going = b.turn = 0;
    if (b.to && steer(b, b.to, b.down > 0.5 ? 0.35 : 0.95)) b.to = null;
}

// --- the eye and the bar -----------------------------------------------------
let looked = -1, aim = { ...ALL };
const kindsBar = document.getElementById('kinds'), actsBar = document.getElementById('acts');
const button = (row, text, on, fn) => { const el = document.createElement('button'); el.textContent = text; el.className = on ? 'on' : ''; el.onclick = fn; row.append(el); return el; };
function bar() {
    kindsBar.replaceChildren();
    button(kindsBar, 'All', looked < 0, () => focus(-1));
    for (const [i, b] of each.entries()) button(kindsBar, b.kind.name, looked === i, () => focus(i));
    actsBar.replaceChildren();
    const b = each[looked];
    if (!b) return;
    if (!b.kind.lies) for (const act of ['free', 'graze', 'walk', 'trot', 'gallop']) button(actsBar, act[0].toUpperCase() + act.slice(1), (b.act ?? 'free') === act, () => { b.act = act === 'free' ? null : act; b.left = 0; bar(); });
    button(actsBar, 'Call', false, () => { b.calling = 2.5; b.down = 0; });
}
/** Take the eye to beast i, or back over them all (-1). */
function focus(i) {
    looked = i;
    aim = { at: [...vp.cam.pivot], dist: vp.cam.dist, glide: true };
    for (const [k, b] of each.entries()) b.label.classList.toggle('on', k === i);
    bar();
}

let t = 0;
vp.onFrame((dt) => {
    if (globalThis.herdHeld) return;
    globalThis.herd.step(Math.min(dt, 0.05));
});
vp.onView(() => {
    const b = each[looked];
    // (It glides there, then follows the one looked at as far off as the viewer has it.)
    const want = b ? { at: [b.x, 0.55 * b.kind.top, b.z], dist: 3.2 * b.kind.top + 1.5 } : ALL;
    if (aim.glide) {
        aim.at = lerp(aim.at, want.at, 0.06);
        aim.dist += (want.dist - aim.dist) * 0.06;
        aim.glide = Math.abs(aim.dist - want.dist) > 0.02 * want.dist || Math.hypot(...want.at.map((v, k) => v - aim.at[k])) > 0.05;
        vp.reframe(aim.at, aim.dist);
    } else if (b) vp.reframe(want.at, vp.cam.dist);
    // Each label over its beast, fainter the farther.
    for (const o of each) {
        if (!o.label) continue;
        const p = vp.toScreen([o.x, o.kind.top + 0.15, o.z]), el = o.label;
        // (Looking at one, the others' names are not drawn over it.)
        if (!p || p.behind || (b && o !== b)) { el.style.opacity = 0; el.style.pointerEvents = 'none'; continue; }
        el.style.pointerEvents = '';
        el.style.left = `${p.x}px`; el.style.top = `${p.y}px`;
        el.style.opacity = `${0.35 + 0.65 * smooth(70, 8, p.depth)}`;
    }
});

/** A crowd of n cows walking circles, in one plain colour, instead of the gallery (0: none). */
let crowdBody = null;
function add(n) {
    for (const b of each.splice(0)) { b.node.destroy(); b.label?.remove(); }
    looked = -1; bar();
    if (!n) return;
    crowdBody ??= (globalThis.HERD_FLAT ? skinned : (f, p, o) => bodyOf(scene, f, p, o))(COW, cowParts(false), { ...cowOpts(false), coat: () => [0.3, 0.2, 0.12, 1] });
    const side = Math.ceil(Math.sqrt(n));
    for (let i = 0; i < n; i++) {
        const x = (i % side - side / 2) * 4, z = (Math.floor(i / side) - side / 2) * 4;
        const b = new Beast(scene, { name: `cow ${i}`, ...crowdBody }, COW, land, x, z, { yaw: i * 1.7 });
        Object.assign(b, { going: 0.6 + 0.4 * ((i * 7) % 5) / 5, turn: 0.25, down: 0, crowd: true });
        each.push(b);
    }
}

globalThis.herd = {
    scene, vp, sun, each, land, Beast, KINDS, add, focus,
    get looked() { return looked; },
    /** The flocks of birds about them. */
    flocks: [],
    step(dt) { t += dt; for (const b of each) { if (!b.crowd) live(b, dt); b.step(dt); } for (const f of globalThis.herd.flocks) f.update(dt); globalThis.herd.heron?.update(dt); land.tidy(); },
};
await gallery();
// Flocks of starlings and goldfinches feeding about them, up and off as one comes near.
{
    const homes = each.map((b) => b.home), flocks = globalThis.herd.flocks;
    for (const kind of [BIRDS.STARLING, BIRDS.GOLDFINCH]) flocks.push(await createFlock(scene, kind, () => each, homes, () => flocks));
    Object.assign(globalThis.herd, { starlings: flocks[0], goldfinches: flocks[1] });
    // And a heron hunting the grass behind the paddocks.
    globalThis.herd.heron = await meadowHeron(scene, () => each, homes);
}
focus(-1);
globalThis.herd.ready = true;
