// look.js — sheets to judge a beast's form and motion by, headless:
//
//   bro-headless demos/menagerie demos/menagerie/look.js -- <id>... [--dress] [--motion] [--out=<dir>]
//
// <id> is a KINDS id in main.js (cow, lying, hind, stag, horse), or all. For
// each it writes <out>/<id>_form.png: in clay under a raking sun, from its
// side, front, back and above square on (orthographic), from three quarters
// before and behind, its head from the side, the front and below, its hind
// legs from behind and the side, its fore legs from the front (<out> is the
// app's cache folder's look/ unless given; the app writes only its own). --dress: the
// same in its coat and hook (<id>_dress.png). --motion: its side, from a little above over its ground, as it walks,
// trots and gallops, ten frames to one whole stride, the eye going with it
// (<id>_walk.png, _trot, _gallop). --ref: its outline from the side, front
// and back against its reference pictures' (<refs>/<id>_side.png ...: the
// cache folder's refs/ unless --refs=<dir>), <id>_ref.png. And what
// inspect.js finds in its flesh, and how deep each eye is set in it.
// --birds: each flock feeding and flying (birds.png). --nocontact: no contact
// shadows, to tell a shadow from a shape: close up, the sun's march catches a
// head's shadow on its neck just behind it, a dark collar under the raking sun.
import { Beast, bodyOf } from "/lib/nature/beast.js";
import { hook } from "/lib/nature/build.js";
import { COW_DOWN } from "/lib/nature/cow.js";
import { depth, topology } from "/lib/nature/inspect.js";
import { framed, measure, overlay, profile, trace } from "/lib/nature/silhouette.js";

const args = bro.app.argv, flag = (f) => args.includes(`--${f}`);
const out = args.find((a) => a.startsWith('--out='))?.slice(6) ?? `${bro.app.cacheDir}/look`;
for (let i = 0; i < 4000 && !globalThis.herd?.ready; i++) { wallSleep(10); advanceTime(16); }
const { herd } = globalThis, { scene, vp, land } = herd;
globalThis.herdHeld = true;
herd.add(0);
// (A beast's sheets without the flocks: feeding about it they were specks on its ground to blind readers.)
if (!flag('birds')) for (const f of herd.flocks.splice(0)) { f.still.visible = false; f.flying.visible = false; }
// (No bar over it, and a fixed exposure: clay against the dark of a square-on view would meter it white.)
document.getElementById('bar').style.display = 'none';
scene.setExposure({ mode: 'fixed', ev: 15 });
if (flag('nocontact')) scene.setShadowQuality({ contactShadows: 0 });
let ids = args.filter((a) => !a.startsWith('-'));
if (!ids.length || ids.includes('all')) ids = herd.KINDS.map((k) => k.id);

let view = null;
vp.onView((v) => {
    if (!view) return;
    Object.assign(v, { mode: 'perspective', up: [0, 1, 0] }, view);
    delete v.quaternion;
});
const panels = [];
/** A panel: `eye` to `to`, square on (`size` m high) or in perspective (`fov`). */
function shoot(label, eye, to, { size, fov = 30, up } = {}) {
    view = { position: eye, target: to, ...(size ? { mode: 'orthographic', size } : { fov }), ...(up ? { up } : {}) };
    for (let i = 0; i < 8; i++) { advanceTime(1000 / 60); flush(); }
    const path = `${out}/_panel${panels.length}.png`;
    screenshot(path);
    panels.push({ path, label });
}
function sheet(name) {
    bro.eye.visualize(panels.map((p) => p.path), { mode: 'sheet', layout: 'grid', labels: panels.map((p) => p.label), maxPanelDim: 640, path: `${out}/${name}.png` });
    console.log(`LOOK wrote ${out}/${name}.png`);
    panels.length = 0;
}

/** One of `kind`, clay or dressed, standing at the origin facing +z with its head up. */
async function make(kind, dress) {
    const opts = kind.opts(), body = bodyOf(scene, kind.frame, kind.parts(), dress ? opts : { ...opts, hair: null, coat: () => [0.55, 0.52, 0.5, 0], clay: [0.55, 0.52, 0.5] }, [[1, Infinity]]);
    const b = new Beast(scene, { name: `look ${kind.id}`, ...body, flesh: dress }, kind.frame, land, 0, 0, { yaw: 0, height: kind.lies ? -COW_DOWN : 0 });
    if (dress) await hook(b.node, kind.hook, kind.uniforms(0));
    else b.node.roughness = 0.6;
    Object.assign(b, { going: 0, turn: 0, down: 0, look: 0 });
    for (let i = 0; i < 90; i++) b.step(1 / 30);
    // (A tail on springs: how far each of its bones' tips has settled from where it rests, standing still.)
    const tails = kind.frame.bones.filter(([n]) => /^tail\d+$/.test(n)).map(([n]) => n);
    if (!dress && tails.length) {
        const at = (n) => Array.from(b.creature.boneWorld(n).slice(12, 15)), rest = (n) => kind.frame.at[kind.frame.of[n]];
        console.log(`LOOK ${kind.id} tail settled ${tails.map((n) => `${n} ${at(n).map((v, k) => (v - rest(n)[k]).toFixed(2)).join(',')}`).join('; ')} (m from rest)`);
    }
    return b;
}

/** The middle and size of what of its flesh its head bone carries most of, as it stands now. */
function headOf(b, kind, made) {
    const hb = kind.frame.of.head, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], rest = kind.frame.at[hb], m = b.creature.boneWorld('head');
    for (let i = 0; i < made.positions.length / 3; i++) {
        if (made.bones[4 * i] !== hb || made.weights[4 * i] < 0.5) continue;
        // (From where it was made to where its head is now.)
        const d = [0, 1, 2].map((k) => made.positions[3 * i + k] - rest[k]), p = [0, 1, 2].map((k) => m[12 + k] + m[k] * d[0] + m[4 + k] * d[1] + m[8 + k] * d[2]);
        for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
    }
    return { at: lo.map((v, k) => (v + hi[k]) / 2), size: Math.max(hi[1] - lo[1], hi[2] - lo[2]) };
}

/** Its form from every side that shows it. */
function form(b, kind, made) {
    const H = kind.top, zs = kind.frame.at.map((p) => p[2]), z0 = Math.min(...zs), z1 = Math.max(...zs), zc = (z0 + z1) / 2, L = z1 - z0;
    const { at: head, size: hs } = headOf(b, kind, made), hind = kind.frame.legs.find((l) => !l.fore).at[2][2];
    const fore = (kind.frame.legs.find((l) => l.fore) ?? kind.frame.legs[0]).at[2][2], big = Math.max(H, 0.62 * L) * 1.12;
    shoot('side', [8, 0.5 * H, zc], [0, 0.5 * H, zc], { size: big });
    shoot('front', [0, 0.5 * H, 8], [0, 0.5 * H, 0], { size: 1.1 * H });
    shoot('back', [0, 0.5 * H, -8], [0, 0.5 * H, 0], { size: 1.1 * H });
    shoot('above', [0, 8, zc], [0, 0, zc], { size: 0.62 * L * 1.2, up: [0, 0, 1] });
    shoot('3/4 before', [1.5 * H, 1.05 * H, zc + 1.7 * H], [0, 0.5 * H, zc], { fov: 32 });
    shoot('3/4 behind, low', [-1.5 * H, 0.32 * H, zc - 1.7 * H], [0, 0.55 * H, zc], { fov: 32 });
    shoot('head, side', [6, head[1], head[2]], head, { size: 1.35 * hs });
    shoot('head, front', [0, head[1], 6], head, { size: 1.35 * hs });
    shoot('head, from below', [0.7 * hs, head[1] - 0.5 * hs, head[2] + 1.6 * hs], head, { fov: 34 });
    shoot('hind legs, behind', [0, 0.36 * H, -6], [0, 0.36 * H, hind], { size: 0.78 * H });
    shoot('hind leg, side', [6, 0.36 * H, hind], [0, 0.36 * H, hind], { size: 0.78 * H });
    shoot('fore legs, front', [0, 0.32 * H, 6], [0, 0.32 * H, fore], { size: 0.7 * H });
}

// A reference photograph cut from its white ground by a matting model (bro.vision's BiRefNet,
// its weights at --matte=<file>, else brovisionml's beside this checkout), so a white patch on a
// black and white beast stays the beast; with no weights, traced by colour from its edges.
let birefnet;
function matteOf(ref) {
    if (birefnet === undefined) {
        const path = args.find((a) => a.startsWith('--matte='))?.slice(8) ?? `${bro.app.dir}/../../../brovisionml/weights/triposplat/background_removal/birefnet.safetensors`;
        try { birefnet = bro.vision.loadBirefnet(path, { modelSize: 1024 }); } catch (e) { console.log(`LOOK no matting model (${e.message}): references traced by colour`); birefnet = null; }
    }
    return birefnet ? birefnet.removeBackground({ width: ref.width, height: ref.height, data: ref.pixels }).mask : null;
}

/**
 * Its outline against its reference pictures' (<refs>/<id>_side.png, _front,
 * _back: photographs on white), square on: the reference, it, and the two laid
 * over one another (silhouette.js), and how they differ.
 */
function against(b, kind, refs, made) {
    const H = kind.top, zs = kind.frame.at.map((p) => p[2]), zc = (Math.min(...zs) + Math.max(...zs)) / 2;
    // Its head beside the reference's (<id>_head_side.png, _head_front), framed as form() frames it.
    const { at: head, size: hs } = headOf(b, kind, made);
    for (const [view, eye] of [['head_side', [6, head[1], head[2]]], ['head_front', [0, head[1], 6]]]) {
        const refPath = `${refs}/${kind.id}_${view}.png`;
        if (!bro.image.decodeOriented(refPath).width) continue;
        panels.push({ path: refPath, label: `${view.replace('_', ', ')}: reference` });
        shoot(`${view.replace('_', ', ')}: it`, eye, head, { size: 1.35 * hs });
    }
    for (const [view, eye] of [['side', [8, 0.5 * H, zc]], ['front', [0, 0.5 * H, 8]], ['back', [0, 0.5 * H, -8]]]) {
        const refPath = `${refs}/${kind.id}_${view}.png`, ref = bro.image.decodeOriented(refPath);
        if (!ref.width) continue;
        shoot(`${view}, it`, eye, [eye[0] ? 0 : 0, 0.5 * H, eye[0] ? zc : 0], { size: 1.6 * H });
        const mine = bro.image.decodeOriented(panels.pop().path), crown = { crown: !!kind.crown }, tm = { ...trace(mine, { on: 'black' }), ...crown }, tr = { ...trace(ref, { on: 'white', matte: matteOf(ref) }), ...crown };
        const o = overlay(tm, tr), save = (name, img) => { const path = `${out}/_${name}_${view}.png`; bro.image.encodePngFile(path, img.pixels, img.width, img.height, 4); return path; };
        // The reference and it on one grid (tenths of the withers' height), and their outlines laid over one another.
        panels.push({ path: save('ref', framed(ref, tr)), label: `${view}, reference (grid: 0.1 withers)` });
        panels.push({ path: save('it', framed(mine, tm)), label: `${view}, it` });
        panels.push({ path: save('vs', o), label: `${view}: reference only red, it only cyan; iou ${o.iou}` });
        console.log(`LOOK ${kind.id} ${view}: iou ${o.iou} by band ${JSON.stringify(o.bands)}`);
        if (view === 'side') {
            // Its outline and the reference's in its own metres: the eye looks at
            // 0.5 H high, at zc, from +x, so its head (+z) is to the left.
            const g = measure(tm).ground, mpp = 0.5 * H / (g - mine.height / 2), zOf = (X) => zc - (X - mine.width / 2) * mpp;
            const cols = [];
            for (let X = 0; X < mine.width; X += Math.max(1, Math.round(0.05 / mpp))) cols.push(X);
            const f = (p) => (p ? `${(p[0] * mpp).toFixed(2)}/${(p[1] * mpp).toFixed(2)}` : '   -     ');
            const rows = profile(tm, tr, cols).filter((p) => p.model || p.ref).map((p) => `z ${zOf(p.X).toFixed(2)}: it ${f(p.model)}  ref ${f(p.ref)}`);
            console.log(`LOOK ${kind.id} profile (top/under, m):\n  ${rows.join('\n  ')}`);
        }
        console.log(`LOOK ${kind.id} ${view}: it ${JSON.stringify(o.model)} / reference ${JSON.stringify(o.ref)} (withers heights)`);
    }
}

/**
 * Whether its legs cross as it goes, over `span` s (two strides): how near each
 * foot comes to the line under its middle (its fetlock and the joint above, at
 * their least; below 0 it crosses under it), and how near each hind foot comes
 * to the fore foot on its side (striking it, below a few cm).
 */
function crossing(b, kind, gait, span) {
    const at = (i, k) => b.creature.boneWorld(`leg${i}.${k}`).slice(12, 15), legs = kind.frame.legs;
    const near = { fore: Infinity, hind: Infinity }, strike = [Infinity, Infinity];
    // (And how it carries itself: its head's rise and fall against its withers,
    // its body's pitch (the line from its hips to its chest), and how far its
    // back bends, loin against chest; degrees.)
    const W = (n) => b.creature.boneWorld(n), pitch = (m) => Math.atan2(-m[9], Math.hypot(m[8], m[10])) * 180 / Math.PI;
    const span3 = () => ({ lo: Infinity, hi: -Infinity }), head = span3(), body = span3(), flex = span3();
    // (And how far its head swings side to side, and turns: a bear's walk swings it.)
    const swing = span3(), turnsTo = span3();
    // (And how low and high its chest and hips ride, for their height standing: a body sinking
    // between legs that cannot reach its stride.)
    const rest = (n) => kind.frame.at[kind.frame.of[n]][1], ride = { chest: span3(), pelvis: span3() };
    const note = (r, v) => { r.lo = Math.min(r.lo, v); r.hi = Math.max(r.hi, v); };
    // (And how far each foot, its fetlock, slides over the ground while it stands: its most in one stance.)
    const slide = legs.map(() => 0), from = legs.map(() => null);
    const n = Math.ceil(span * 60);
    for (let s = 0; s < n; s++) {
        b.step(span / n);
        b.creature.feet.forEach((f, i) => {
            const p = at(i, 3);
            if (f.lifted) { from[i] = null; return; }
            if (!from[i]) { from[i] = p; return; }
            slide[i] = Math.max(slide[i], Math.hypot(p[0] - from[i][0], p[2] - from[i][2]));
        });
        const ch = W('chest'), lo = W('loin');
        const pe = W('pelvis'), line = Math.atan2(ch[13] - pe[13], Math.hypot(ch[12] - pe[12], ch[14] - pe[14])) * 180 / Math.PI;
        note(head, W('head')[13] - ch[13]); note(body, line); note(flex, pitch(lo) - pitch(ch));
        const hd = W('head'); note(swing, hd[12] - b.x); note(turnsTo, Math.atan2(hd[8], hd[10]) * 180 / Math.PI);
        note(ride.chest, ch[13] / rest('chest')); note(ride.pelvis, pe[13] / rest('pelvis'));
        // (It faces +z, its middle at b.x.)
        legs.forEach((l, i) => { for (const k of [2, 3]) near[l.fore ? 'fore' : 'hind'] = Math.min(near[l.fore ? 'fore' : 'hind'], l.side * (at(i, k)[0] - b.x)); });
        for (const side of [1, -1]) {
            const h = legs.findIndex((l) => !l.fore && l.side === side), f = legs.findIndex((l) => l.fore && l.side === side), j = side > 0 ? 0 : 1;
            strike[j] = Math.min(strike[j], Math.hypot(...[0, 1, 2].map((c) => at(h, 3)[c] - at(f, 3)[c])));
        }
    }
    console.log(`LOOK ${kind.id} ${gait} legs: nearest the middle fore ${(100 * near.fore).toFixed(1)} cm, hind ${(100 * near.hind).toFixed(1)} cm; hind foot to fore ${strike.map((v) => (100 * v).toFixed(1)).join(' / ')} cm`);
    const name = (l) => `${l.side > 0 ? 'L' : 'R'}${l.fore ? 'F' : 'H'}`;
    console.log(`LOOK ${kind.id} ${gait} feet slide standing: ${legs.map((l, i) => `${name(l)} ${(100 * slide[i]).toFixed(1)}`).join(', ')} cm`);
    const r = (x, k = 1) => (k * (x.hi - x.lo)).toFixed(1);
    console.log(`LOOK ${kind.id} ${gait} carriage: head rises and falls ${r(head, 100)} cm on its withers, swings ${r(swing, 100)} cm side to side, turning ${r(turnsTo)}°; body pitches ${r(body)}°, back bends ${r(flex)}°`);
    const pc = (x) => `${Math.round(100 * x.lo)}-${Math.round(100 * x.hi)}%`;
    console.log(`LOOK ${kind.id} ${gait} rides: chest ${pc(ride.chest)}, hips ${pc(ride.pelvis)} of their height standing`);
}

/** Its side as it goes at each gait, a frame every `gap` s. */
function motion(b, kind, made) {
    const H = kind.top;
    // (Ten frames to a stride: its length as beast.js rigOf's gaits have it, a + b * speed, times its frame's stride.)
    const S = kind.frame.stride;
    for (const [gait, pace, a, bb] of [['walk', 1.0, 0.9, 0.25], ['trot', 3, 0.6, 0.32], ['gallop', 8, 1.1, 0.3]]) {
        const gap = (a + bb * pace) * S / pace / 10;
        b.put(0, 0);
        Object.assign(b, { going: pace, turn: 0, down: 0, look: 0 });
        for (let i = 0; i < 150; i++) b.step(1 / 60);
        if (kind.frame.legs.length === 4) crossing(b, kind, gait, gap * 20);
        for (let f = 0; f < 10; f++) {
            const n = Math.ceil(gap * 60);
            for (let i = 0; i < n; i++) b.step(gap / n);
            // (From 10 degrees above, the ground a strip under it and its feet's shadows on it: a foot
            // off it is seen to be, and a flight; edge on, the ground was not there at all.)
            shoot(`${gait} ${(f * gap).toFixed(2)} s, ${b.speed.toFixed(1)} m/s`, [b.x + 8, 0.5 * H + 1.41, b.z], [b.x, 0.5 * H, b.z], { size: 1.25 * H });
            // (Walking, from behind and above too, its trunk's roll and swing seen as they are not from its side.)
            if (gait === 'walk') shoot(`walk ${(f * gap).toFixed(2)} s, behind`, [b.x + 1.2 * H, 1.6 * H, b.z - 3 * H], [b.x, 0.5 * H, b.z], { fov: 30 });
        }
        sheet(`${kind.id}_${gait}`);
    }
    // Grazing, its head let down to the grass: from its side, from before it and from its quarter, as it lowers and once it is down.
    b.put(0, 0);
    Object.assign(b, { going: 0, turn: 0, down: 0, look: 0 });
    for (let i = 0; i < 120; i++) b.step(1 / 60);
    b.down = 1;
    for (const [t, n] of [['lowering', 30], ['down', 150]]) {
        for (let i = 0; i < n; i++) b.step(1 / 60);
        shoot(`graze ${t}, side`, [b.x + 8, 0.5 * H, b.z], [b.x, 0.5 * H, b.z], { size: 1.25 * H });
        shoot(`graze ${t}, before`, [b.x + 1.2 * H, 0.6 * H, b.z + 2.6 * H], [b.x, 0.4 * H, b.z], { fov: 30 });
        shoot(`graze ${t}, quarter`, [b.x + 2.4 * H, 0.45 * H, b.z + 1.4 * H], [b.x, 0.45 * H, b.z], { fov: 30 });
    }
    // (How near the grass its muzzle comes, the lowest of its head's flesh, for its knees' height.)
    const hb = kind.frame.of.head, rest = kind.frame.at[hb], m = b.creature.boneWorld('head');
    let low = Infinity;
    for (let i = 0; i < made.positions.length / 3; i++) {
        if (made.bones[4 * i] !== hb || made.weights[4 * i] < 0.5) continue;
        const d = [0, 1, 2].map((k) => made.positions[3 * i + k] - rest[k]);
        low = Math.min(low, m[13] + m[1] * d[0] + m[5] * d[1] + m[9] * d[2]);
    }
    const knee = kind.frame.legs.find((l) => l.fore)?.at[1]?.[1];
    console.log(`LOOK ${kind.id} graze: its muzzle ${(100 * low).toFixed(1)} cm above the ground${knee ? `, its knees at ${(100 * knee).toFixed(0)} cm` : ''}`);
    sheet(`${kind.id}_graze`);
}

// --birds: each flock feeding, close and low beside it, and in flight from below and from the side (birds.png).
if (flag('birds')) {
    scene.setExposure({ mode: 'fixed', ev: 13 });
    for (const f of herd.flocks) {
        for (let i = 0; i < 600 && (f.aloft || !f.place); i++) f.update(0.1);
        for (let i = 0; i < 30; i++) f.update(1 / 30);
        const p = f.place.at;
        shoot(`${f.kind}, feeding`, [p[0] + 1.1, 0.25, p[2] + 1.1], [p[0], 0.03, p[2]], { fov: 40 });
        shoot(`${f.kind}, one close`, [f.each[0].at[0] + 0.35, 0.1, f.each[0].at[2] + 0.35], [f.each[0].at[0], 0.04, f.each[0].at[2]], { fov: 30 });
        f.leave();
        for (let i = 0; i < 45; i++) f.update(1 / 30);
        const a = f.at;
        shoot(`${f.kind}, going up`, [a[0] + 6, a[1] * 0.5, a[2] + 6], a, { fov: 30 });
        for (let i = 0; i < 30; i++) f.update(1 / 30);
        const one = f.each.find((b) => b.path)?.at ?? f.at;
        shoot(`${f.kind}, one flying`, [one[0] + 1.2, one[1], one[2] + 1.2], one, { fov: 30 });
    }
    // The heron, hunting, then put up by its place's own reasons and rowing off.
    const h = herd.heron;
    for (let i = 0; i < 400 && h.aloft; i++) h.update(0.1);
    for (let i = 0; i < 60; i++) h.update(1 / 30);
    let [x, y, z] = h.at;
    shoot(`heron, ${h.doing}`, [x + 2.2, 0.75, z + 2.2], [x, 0.55, z], { fov: 40 });
    shoot('heron, side', [x + 3.2, 0.6, z], [x, 0.55, z], { fov: 30 });
    h.leave([x, 0, z]);
    for (let i = 0; i < 60; i++) h.update(1 / 30);
    [x, y, z] = h.at;
    shoot(`heron, ${h.doing}`, [x + 3, y, z + 3], [x, y, z], { fov: 40 });
    for (let i = 0; i < 45; i++) h.update(1 / 30);
    [x, y, z] = h.at;
    shoot(`heron, ${h.doing}, below`, [x + 2.5, y - 2, z + 2.5], [x, y, z], { fov: 40 });
    sheet('birds');
    scene.setExposure({ mode: 'fixed', ev: 15 });
}

for (const id of ids) {
    const kind = herd.KINDS.find((k) => k.id === id);
    if (!kind) { console.log(`LOOK no kind ${id}`); continue; }
    const opts = kind.opts(), made = bro.creature.flesh(kind.parts(), { cell: opts.cell, melt: opts.melt, share: opts.share }), { pieces, holes } = topology(made, kind.frame);
    const loose = pieces.slice(1).map((p) => `${p.vertices} vertices at ${p.at.map((v) => v.toFixed(2))}`).join('; ');
    console.log(`LOOK ${id}: ${pieces.length} piece(s)${loose ? ` (loose: ${loose})` : ''}, genus ${pieces.map((p) => p.genus).join(', ')}, ${pieces[0].over} pinched edges; holes ${holes.map((h) => `${h.bones.join('+')} at ${h.at}`).join('; ') || 'none'}`);
    // Its eyes (the balls its more() adds): how far each one's middle is outside
    // its skin as it would be with no sockets carved (about its radius in: set well).
    const eyes = [];
    opts.more?.({ vertex: () => 0, sheet: () => {}, ear: () => {}, locks: () => {}, ball: (at, r) => eyes.push({ at, r: Math.max(...r) }) });
    const uncut = eyes.length ? bro.creature.flesh(kind.parts().filter((p) => !p.cut), { cell: opts.cell, melt: opts.melt, share: opts.share }) : null;
    for (const { at, r } of eyes) { const d = depth(uncut, at, 0.12); console.log(`LOOK ${id} eye at ${at.map((v) => v.toFixed(3))}: its middle ${d === null ? 'far from its skin' : `${(1000 * d).toFixed(0)} mm ${d < 0 ? 'within' : 'outside'} its skin`} (radius ${(1000 * r).toFixed(0)} mm)`); }
    let b = await make(kind, false);
    form(b, kind, made);
    sheet(`${id}_form`);
    if (flag('ref')) { against(b, kind, args.find((a) => a.startsWith('--refs='))?.slice(7) ?? `${bro.app.cacheDir}/refs`, made); sheet(`${id}_ref`); }
    if (flag('motion') && !kind.lies) motion(b, kind, made);
    b.node.destroy();
    if (flag('dress')) {
        // (A coat is far darker than the clay: about two stops more light.)
        scene.setExposure({ mode: 'fixed', ev: 13 });
        b = await make(kind, true);
        form(b, kind, made);
        sheet(`${id}_dress`);
        scene.setExposure({ mode: 'fixed', ev: 15 });
        b.node.destroy();
    }
}
