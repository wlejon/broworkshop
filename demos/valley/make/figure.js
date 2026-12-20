// figure.js — one that goes on two legs, from its proportions: a troll, a
// giant, a goblin, a scarecrow come alive, a wanderer in a long coat. Like a
// beast (beast.js) it is a frame (lib/nature/beast.js), flesh over it
// (person.js) and colours by the part of it they are on; and it has arms, poses
// it can take, and hands, a head and a back that carry things.
// It stands with its way +z, its feet on y 0, metres.
import { Beast, frameOf } from "/lib/nature/beast.js";
import { measures } from "/app/make/person.js";
export { figureOpts, figureParts } from "/app/make/person.js";

const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** The places of it that can have a colour of their own, and what it can wear. */
const PLACES = ['face', 'belly', 'hands', 'feet', 'nose', 'hair', 'beard', 'horns', 'ears'], WEARS = ['coat', 'robe', 'trousers', 'boots', 'gloves', 'belt', 'cloak', 'trim'];
/** What may be told of it: [least, most] of a number; or of an object's, by name. */
const TOLD = {
    high: [0.1, 12], stout: [0.5, 2.5], leg: [0.2, 0.6], broad: [0.6, 1.8], shape: [0, 1], arms: [0.6, 1.6], stoop: [0, 1], hands: [0.6, 2], feet: [0.6, 2], fur: [0, 0.3],
    head: { size: [0.08, 0.4], wide: [0.7, 1.5], jaw: [0, 1], brow: [0, 1] }, nose: { long: [0, 1], thick: [0.2, 3] }, ears: { long: [0, 1.5], point: [0, 1], out: [0, 1] },
    hair: { long: [0, 1], bun: [0, 2] }, beard: { long: [0, 1] }, horns: { long: [0.05, 2], out: [-0.5, 1], back: [-1, 1] }, tusks: { long: [0.02, 0.5] }, eyes: { size: [0.3, 3] },
};
/** The poses it can take, by me.pose. */
export const POSES = ['sit', 'wave', 'point', 'cheer', 'fold', 'hold', 'play', 'bow'];

/** `o`, what kit.figure was given, checked: each thing that is wrong said in words by `want` (kit.js). Its hat is the kit's to make. */
export function wantFigure(o, want, say) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) throw new TypeError(`figure: give its proportions in an object, not ${say(o)}`);
    const told = { upright: true }, known = [...Object.keys(TOLD), 'tint', 'colors', 'wears', 'hat'];
    const only = (v, all, what) => {
        if (!v || typeof v !== 'object' || Array.isArray(v)) throw new TypeError(`figure's ${what} must be { ${all.join(', ')} }, not ${say(v)}`);
        for (const k of Object.keys(v)) if (!all.includes(k)) throw new TypeError(`figure's ${what} has no ${k}; it has ${all.join(', ')}`);
    };
    for (const k of Object.keys(o)) if (!known.includes(k)) throw new TypeError(`figure has no option ${k}; it has ${known.join(', ')}`);
    for (const [k, of] of Object.entries(TOLD)) {
        if (o[k] === undefined || o[k] === null || o[k] === false) continue;
        if (Array.isArray(of)) { told[k] = want.number(o[k], `figure's ${k}`, ...of); continue; }
        only(o[k], [...Object.keys(of), ...(k === 'eyes' ? ['color', 'glow'] : [])], k);
        told[k] = Object.fromEntries(Object.keys(of).filter((n) => o[k][n] !== undefined).map((n) => [n, want.number(o[k][n], `figure's ${k}'s ${n}`, ...of[n])]));
    }
    if (told.high === undefined) throw new TypeError('figure: say how high it is to its crown: { high: 1.75, ... }');
    for (const k of ['color', 'glow']) if (o.eyes?.[k]) told.eyes[k] = want[k === 'glow' ? 'light' : 'color'](o.eyes[k], `figure's eyes' ${k}`);
    told.tint = want.color(o.tint ?? [0.8, 0.62, 0.5], "figure's tint");
    for (const [k, all] of [['colors', PLACES], ['wears', WEARS]]) {
        if (o[k]) only(o[k], all, k);
        told[k] = Object.fromEntries(Object.entries(o[k] ?? {}).filter(([, v]) => v).map(([n, v]) => [n, want.color(v, `figure's ${n}'s color`)]));
    }
    return told;
}

/** Its frame, as lib/nature/beast.js has one, its proportions `b` (wantFigure's). */
export function figureFrame(b) {
    const { H, B, spine, chin, face, arm, leg, hh } = measures(b), neck = (t) => lerp(spine(1), chin, t), m = ([x, y, z]) => [-x, y, z];
    const ear = (s) => face(0.33 * s, 0.5, 0.02);
    return frameOf({
        spine: [
            ['pelvis', [0, B + 0.02 * H, 0], -1], ['loin', spine(0.25), 0], ['chest', spine(0.6), 1],
            ['neck0', neck(0), 2], ['neck1', neck(0.35), 3], ['neck2', neck(0.7), 4], ['head', [0, chin[1] + 0.1 * hh, chin[2]], 5], ['ear+', ear(1), 6], ['ear-', ear(-1), 6],
            ['arm+', arm[0], 2], ['arm-', m(arm[0]), 2], ['fore+', arm[1], 9], ['fore-', m(arm[1]), 10],
        ],
        hind: leg,
        neck: { up: [0, 0, 0, 0], down: [0.45, 0.3, 0.15, 0.25] },
        stride: 0.95 * B,
        // (It goes on the whole of its foot, its heel lifting only as it swings.)
        step: { hind: { lean: 0.12, fold: -0.3, slide: 0.02 * B } },
        swish: [0, 0, 0],
        gaits: {
            walk: { stride: [0.95, 0.28], bob: 0.02, lift: 0.07 * B, duty: 0.62 },
            trot: { from: 2.2 * Math.sqrt(B), speed: 3 * Math.sqrt(B), stride: [1.2, 0.36], lift: 0.14 * B },
            gallop: { from: 4 * Math.sqrt(B), speed: 5.5 * Math.sqrt(B), duty: 0.32, stride: [1.3, 0.36], lift: 0.2 * B },
        },
    });
}

/** How wide, high and deep it is. */
export function figureSize(b) {
    const { H, arm, hh, chin, belly } = measures(b);
    return [2 * arm[2][0] + 0.04 * H, chin[1] + hh * (1 + 0.8 * (b.horns?.long ?? 0)), Math.max(0.25 * H, chin[2] + hh) + belly];
}

/** One on the land, as a Beast is, that can also take a pose, sit, and carry what is in its hands. */
export class Figure extends Beast {
    constructor(scene, body, b, footing, x, z, { yaw = 0 } = {}) {
        super({ createCreature: (o) => scene.createCreature({ ...o, poses: [...o.poses, ...OWN] }) }, body, figureFrame(b), footing, x, z, { yaw });
        Object.assign(this, { m: measures(b), pose: null, seat: null, sat: 0, sits: 0, atOnce: false, idle: { t: 7 * ((x * 1.7 + z * 2.3) % 1), side: 0, glance: 0 } });
    }
    step(dt) {
        // (It sits when it has a seat, whatever its arms are doing.)
        const c = this.creature, { B, H, limb } = this.m, { pose } = this, sits = (pose === 'sit' || this.seat !== null) && this.going < 0.05;
        const set = (p, w) => (this.atOnce ? c.pose(p, w, 1e4) : c.pose(p, w));
        for (const p of POSES) if (p !== 'sit') set(p, pose === p ? 1 : 0);
        // (An arm that has nothing to do lies in its lap.)
        const free = !pose || pose === 'sit' || pose === 'bow';
        set('lap-', sits && free ? 1 : 0); set('lap+', sits && (free || pose === 'wave' || pose === 'point') ? 1 : 0);
        // One who only stands there rests on one leg and then on the other, and looks about now and then.
        const rests = !sits && !pose && this.going < 0.05 && !this.atOnce, { idle } = this;
        idle.t += dt;
        const turn = Math.floor(idle.t / 6.5), part = idle.t / 6.5 - turn, hash = (k) => { const s = Math.sin(turn * 12.99 + k * 78.2 + this.m.H * 37.7) * 43758.5; return s - Math.floor(s); };
        set('rest+', rests && hash(1) > 0.5 ? 1 : 0); set('rest-', rests && hash(1) <= 0.5 ? 1 : 0);
        const glance = rests && this.look === 0 && part < 0.45 ? 1.1 * (hash(2) - 0.5) : 0;
        idle.glance += (glance - idle.glance) * Math.min(1, 2.5 * dt);
        // Seated, its hips come down to the seat and its knees are bent so that its feet come to the ground, or near it.
        this.sits += (Number(sits) - this.sits) * (this.atOnce ? 1 : Math.min(1, 3 * dt));
        if (this.sits < 0.002) this.sits = 0;
        // (Getting up, it rises from where it sat.)
        if (sits) this.sat = this.seat ?? 0;
        const under = 0.055 * H * limb, hips = (this.seat ?? this.sat) + under, lift = Math.asin(clamp((0.53 * B - hips) / (0.47 * B), -0.2, 0.93));
        set('sit', sits ? 1 : 0); set('knees', sits ? (Math.PI / 2 + lift) / 2.8 : 0);
        c.grounded(sits ? 0 : 1, undefined, this.atOnce);
        c.height -= this.sits * (B - hips);
        const { look } = this;
        this.look += idle.glance;
        super.step(dt);
        this.look = look;
    }
}

/** The poses a figure has beside those of every rig: what its arms, its back and its legs do. */
const OWN = (() => {
    const turn = (bone, rot, more = {}) => ({ bone, rot, ...more }), both = (bone, [x, y, z], more) => [turn(`${bone}+`, [x, y, z], more), turn(`${bone}-`, [x, -y, -z], more)];
    return [
        { name: 'sit', ease: 3, bones: [turn('loin', [0.12, 0, 0])] },
        ...[['+', 1], ['-', -1]].map(([side, s]) => ({ name: `lap${side}`, ease: 3, bones: [turn(`arm${side}`, [-0.55, 0, 0]), turn(`fore${side}`, [-0.55, -0.25 * s, 0])] })),
        // (Its weight on one leg: its loin leans that way and its chest back, and the arm of that side hangs a little more bent.)
        ...[['+', 1], ['-', -1]].map(([side, s]) => ({ name: `rest${side}`, ease: 1.2, rate: 0.22, bones: [turn('loin', [0.01, 0.05 * s, -0.045 * s], { swing: [0.012, 0, 0.008] }), turn('chest', [-0.01, -0.07 * s, 0.065 * s], { swing: [0.012, 0, 0] }), turn('head', [0.02, 0, -0.03 * s]), turn(`arm${side}`, [-0.1, 0, 0.03 * s]), turn(`fore${side}`, [-0.22, 0, 0])] })),
        { name: 'knees', ease: 3, bones: [0, 1].flatMap((i) => [turn(`leg${i}.0`, [-2.8, 0, 0]), turn(`leg${i}.1`, [2.8, 0, 0])]) },
        { name: 'wave', ease: 5, rate: 1.5, bones: [turn('arm-', [-0.3, 0, -1.9]), turn('fore-', [-0.2, 0, -0.75], { swing: [0, 0, 0.38] })] },
        { name: 'point', ease: 4, bones: [turn('arm-', [-1.45, 0, 0]), turn('fore-', [0.15, 0, 0])] },
        { name: 'cheer', ease: 5, rate: 1.2, bones: [...both('arm', [-0.2, 0, 2.3], { swing: [0.1, 0, 0] }), ...both('fore', [-0.3, 0, 0.2])] },
        { name: 'fold', ease: 4, bones: [...both('arm', [-0.62, 0, -0.12]), ...both('fore', [-1.25, -1.0, 0])] },
        { name: 'hold', ease: 4, bones: [...both('arm', [-0.35, 0, 0]), ...both('fore', [-1.2, 0, 0])] },
        // (Its left hand up the neck of a lute, its right at the strings before its belly.)
        { name: 'play', ease: 4, rate: 2.2, bones: [turn('arm+', [-0.45, 0, 0.25]), turn('fore+', [-1.5, 0.35, 0]), turn('arm-', [-0.2, 0, -0.2]), turn('fore-', [-1.35, 0.95, 0], { swing: [0.16, 0, 0] })] },
        { name: 'bow', ease: 3, bones: [turn('loin', [0.35, 0, 0]), turn('chest', [0.35, 0, 0]), turn('head', [0.2, 0, 0])] },
    ];
})();

/** Where what it carries is: { bone, at: from the bone, as it stands, level: whether it is kept upright }, by the part's name; none of another name. */
export function figureCarries(b, name) {
    const { arm: [shoulder, , wrist, tip], face, spine, H, limb, belly } = measures(b), frame = figureFrame(b), side = name === 'right hand' ? -1 : 1;
    const at = { head: () => face(0, 0.97, -0.02), shoulder: () => [0.92 * shoulder[0], shoulder[1] + 0.034 * H * limb, shoulder[2]], back: () => spine(0.75, -0.06 * H * limb - 0.2 * belly), belly: () => spine(0.42, 0.062 * H * limb + belly), 'right hand': () => lerp(wrist, tip, 0.45), 'left hand': () => lerp(wrist, tip, 0.45) }[name]?.();
    if (!at) return null;
    const bone = { head: 'head', shoulder: 'chest', back: 'chest', belly: 'chest', 'right hand': 'fore-', 'left hand': 'fore+' }[name];
    return { bone, at: [at[0] * side, at[1], at[2]].map((v, i) => v - frame.at[frame.of[bone]][i]), level: name.endsWith('hand') };
}
