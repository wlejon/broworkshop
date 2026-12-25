// play.js — a staged scene as something to be asked for at any time: people, the things they hold, who speaks.
//
//   const play = createPlay({ script, cast: { mia: { person, x: -900, she: true } }, places, things, takes });
//   play.at(4.2);                    // { people: { mia: ... }, things: { tree: { x, y, z, open, tilt, by } } }
//   drawPlay(ctx, play, 4.2, { paint, things: { tree: (ctx, thing, how) => ... } });
//   play.end; play.cues; play.lines; // for shots, captions and sound
//
// `script`, `cast`, `places`, `things` and `takes` are as stage.js has them, each of the cast with the `person`
// that people.js made. A thing with a `lap`, [x, y, z] from who sits, lies there while they hold it sitting. A script with something in it that is not understood does not begin: it says what.

import { bump, smooth } from './motion.js';
import { createPath, createPerformer } from './perform.js';
import { stageWords } from './stage.js';

const WAYS = { down: [0, 0], left: [-900, -330], right: [900, -330], us: [0, -330, 900], away: [0, -330, -900], back: [0, -330, -900], round: [0, -330, -900], around: [0, -330, -900] };

export function createPlay({ script, cast, places = {}, things = {}, takes = null, edges, wind, loose = false }) {
    const people = Object.fromEntries(Object.entries(cast).map(([n, { person, ...rest }]) => [n, rest]));
    const plan = stageWords(script, { cast: people, places, things, takes, ...(edges ? { edges } : {}) });
    if (plan.unknown.length && !loose) throw new Error(plan.unknown.map((u) => `animate: line ${u.line}, "${u.words.trim()}": ${u.why}`).join('\n'));
    const names = Object.keys(cast), until = plan.end + 8, players = {}, paths = {};

    // Where someone or something looked at is, by its name.
    const place = (to, self) => {
        if (!to || to.way === 'ahead' || to.way === 'forward') return null;
        if (to.person) return (t) => players[to.person].seenAt(t);
        if (to.thing) return (t) => { const q = seen(to.thing, t); return [q.x, q.y - (things[to.thing].tall || 60) * 0.6, q.z]; };
        if (to.place) { const p = places[to.place]; return () => [p.x, p.y || 0, p.z || 0]; }
        // Up is over what one stands before, not over us.
        if (to.way === 'up') return (t) => { const p = paths[self].where(t); return [p.x + 300 * Math.sin(p.yaw), -900, p.z + 300 * Math.cos(p.yaw)]; };
        return (t) => { const [x, y, z] = WAYS[to.way] || WAYS.us, p = paths[self].where(t); return [p.x + x, y, p.z + (z || 60)]; };
    };
    for (const name of names) {
        const { person, x, z, yaw, seat, mood, look } = cast[name], begins = plan.cast[name], acts = plan.acts[name];
        paths[name] = createPath({ x: begins.x === undefined ? x : begins.x, z, yaw }, acts);
        const own = acts.map((a) => (a.do === 'look' || a.do === 'gesture' ? { ...a, to: place(a.to, name) } : a));
        players[name] = createPerformer(person, { path: paths[name], acts: own, until, seed: 3 + names.indexOf(name) * 5, ...(wind ? { wind } : {}), start: { seat, mood, look: place(look, name) } });
    }

    /** What had been done with a thing by a time: where it was, where it is, and how far on its way. */
    function moveOf(name, t) {
        let from = { x: things[name].x || 0, y: things[name].y || 0, z: things[name].z || 0 }, to = from, at = -100, open = things[name].open ? 1 : 0;
        for (const m of plan.moves[name]) {
            if (m.at > t) break;
            if (m.open !== undefined) { const u = smooth((t - m.at) / 0.35); open += (m.open - open) * u; continue; }
            [from, to, at] = [to, m, m.at];
        }
        return { from, to, open, u: smooth((t - at) / 0.32), s: t - at };
    }
    /** Where a thing is taken to be by those who look at it: with whoever has it, but not where their hand is, which hangs on the look. */
    function seen(name, t) {
        const { to } = moveOf(name, t);
        if (!to.by) return to;
        const p = paths[to.by].where(t), { lap } = things[name];
        if (lap && players[to.by].sits(t)) return { x: p.x + lap[0], y: lap[1], z: p.z + lap[2] };
        return { x: p.x + 90 * Math.sin(p.yaw), y: -230, z: p.z + 90 * Math.cos(p.yaw) };
    }
    function at(t) {
        const now = Object.fromEntries(names.map((n) => [n, players[n].at(t)])), out = {};
        const gripped = (m, grip, lap) => {
            if (!m.by) return m;
            const p = now[m.by], { L, R } = p.hands, h = m.hand === 'both' ? L.map((v, e) => (v + R[e]) / 2) : m.hand === 'L' ? L : R, on = lap ? Math.min(1, p.sit) : 0;
            const [x, y, z] = h.map((v, e) => (v - grip[e]) * (1 - on) + (on ? lap[e] + [p.x, 0, p.z][e] : 0) * on);
            return { x, y, z };
        };
        for (const name of Object.keys(things)) {
            const grip = things[name].grip || [0, 0, 0], { from, to, open, u, s } = moveOf(name, t), a = gripped(from, grip, things[name].lap), b = gripped(to, grip, things[name].lap), mix = (e) => a[e] + (b[e] - a[e]) * u;
            // From hand to hand it goes by an arc, and rocks when it is there.
            out[name] = { name, x: mix('x'), y: mix('y') - (u < 1 && s < 1 ? 26 * bump(s, 0.32) : 0), z: mix('z'), open, by: u > 0.5 ? to.by || null : from.by || null, tilt: s > 0 && s < 1.4 ? 0.09 * Math.exp(-3.2 * s) * Math.sin(s * 17) : 0 };
        }
        return { t, people: now, things: out };
    }
    return { ...plan, players, places, at, people: Object.fromEntries(names.map((n) => [n, cast[n].person])) };
}

/**
 * Draw the people and the things of a play as it is at `t`, those behind first. `things[name](ctx, thing, how)` draws
 * a thing about 0, 0, its own place. `paint` is as lib/draw/figure.js takes it (texture.js makes one); the hand's line is
 * drawn again `boil` times a second. `only` leaves the others out; `shade` is the colour of what lies under their feet.
 */
export function drawPlay(ctx, play, t, { paint, things = {}, boil = 8, only = null, shade = 'rgba(38,28,40,0.2)', wander = 1.1, tilt = 0.12 } = {}) {
    const now = play.at(t), seed = 1 + Math.floor(t * boil + 1e-6) % 97, list = [];
    for (const [name, p] of Object.entries(now.people)) if (!only || only.includes(name)) list.push({ z: p.z - 40 * p.sit, order: 1, name, p });
    // What is held is before whoever holds it, if it is.
    for (const q of Object.values(now.things)) if (things[q.name] && (!only || !q.by || only.includes(q.by))) { const p = q.by && now.people[q.by]; list.push({ z: p ? p.z - 40 * p.sit + (q.z - p.z > -12 ? 0.1 : -0.1) : q.z, order: 2, q }); }
    list.sort((a, b) => a.z - b.z || a.order - b.order);
    // What lies under them first, so that nobody's falls on another.
    for (const { p } of list) {
        if (!p) continue;
        const up = Math.max(0, -Math.max(p.pose.limbs.shoeL[0][1], p.pose.limbs.shoeR[0][1]) - 14), wide = 74 / (1 + up / 90);
        ctx.fillStyle = shade;
        ctx.beginPath();
        ctx.ellipse(p.x, p.z * tilt + 4, wide * (1 + 0.25 * p.sit), wide * 0.17, 0, 0, 7);
        ctx.fill();
    }
    for (const { p, q, name } of list) {
        if (p) play.people[name].draw(ctx, p.pose, { x: p.x, y: p.z * tilt, scale: 1, seed: seed + name.length * 11, tilt, wander, ...(paint ? { paint } : {}) });
        else { ctx.save(); ctx.translate(q.x, q.y + q.z * tilt); ctx.rotate(q.tilt); things[q.name](ctx, q, { t, seed, paint }); ctx.restore(); }
    }
    return now;
}
