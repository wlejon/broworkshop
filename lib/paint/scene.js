// scene.js — a picture from a sentence alone: who is in it, what they do, where and at what hour are read from its words;
// what it does not say is settled as a painter would, tried as a plan, and painted.
//
//   const it = paintingOf('An old man mends a net by the harbour at dusk, a child watches');
//   console.log(it.brief, it.unread, it.said);           // the answers it gave to commission.js, words it did not know, what is wrong
//   const p = await createPainting(it.sheet);   it.paint(p);   looker(p, { plan: it.plan() });
//
// The words are read by sentence.js and everyone put in place by placing.js. It knows the places of places.js and outdoors.js, the hours of HOURS, the
// people of KINDS, the animals of creatures.js, the things of things.js, and what posture.js and doing.js know them to do.
import { commission, tryPlan } from '/lib/paint/commission.js';
import { createPlan } from '/lib/paint/plan.js';
import { glaze, rim, underpaint } from '/lib/paint/passage.js';
import { moodFor, moodOf, seenIn } from '/lib/paint/moods.js';
import { within } from '/lib/paint/form.js';
import { between } from '/lib/paint/palette.js';
import { boxOf } from '/lib/paint/painting.js';
import { HOURS, PLACES, tinted } from '/lib/paint/places.js';
import { OUTDOORS } from '/lib/paint/outdoors.js';
import { airOf, weathered } from '/lib/paint/weather.js';
import { gather, paintGroup } from '/lib/paint/group.js';
import { CLOTH, atTable, placed } from '/lib/paint/placing.js';
import { KINDS, readScene } from '/lib/paint/sentence.js';
import { styleOf } from '/lib/paint/styles.js';

export { KINDS, readScene };
/** Every place there is: ({ width, height, hour, ... }) => the place. */
export const ALL_PLACES = { ...PLACES, ...OUTDOORS };

/**
 * A net: its cords and a rope along its edge, and between them whatever is behind it. `clear` (x, y, depth) says where nothing stands before it;
 * `light` and `dark` are the cord's colours, `gap` how far apart cords are.
 */
export function paintNet(p, s, name, { light, dark, gap = 9, clear = () => true }) {
    return p.passage('a net', () => {
        mesh(p, s, name, dark, { gap, size: 1.8, shift: 1.6, clear });
        mesh(p, s, name, light, { gap, size: 1.5, clear });
        for (const line of s.outlines(name)) {
            let run = [];
            const put = () => { if (run.length > 3) p.brush(run, light, { brush: 'round', size: Math.max(2.4, gap * 0.28), manner: 'draw evenly', reach: 9000 }); run = []; };
            for (const q of [...line, line[0]]) if (clear(...q, s.depth(...q) ?? 0)) run.push(q); else put();
            put();
        }
    });
}
/** Fine crossing lines over a thing of a solid, bent by its form: a net, a coarse weave. `shift` lays them so far down and to the right. */
export function mesh(p, s, name, paint, { gap = 9, size = 1.4, shift = 0, clear = () => true, ...o } = {}) {
    const all = s.outlines(name).flat();
    if (!all.length) return null;
    const [x0, y0, w, h] = boxOf(all), far = Math.hypot(w, h) / 2, mid = [x0 + w / 2, y0 + h / 2];
    return p.passage('mesh', () => {
        for (const a of [0.7, -0.75]) for (let k = -far; k < far; k += gap) {
            let run = [];
            const put = () => { if (run.length > 2) p.brush(run, paint, { medium: 'pen', brush: 'nib', ...o, size, manner: 'draw evenly' }); run = []; };
            for (let t = -far; t < far; t += 5) {
                const x = mid[0] + Math.cos(a) * t - Math.sin(a) * k, y = mid[1] + Math.sin(a) * t + Math.cos(a) * k, d = s.depth(x, y) ?? 0, u = x - Math.sin(a) * d * 0.12, v = y + Math.cos(a) * d * 0.12;
                if (s.on(u, v) === name && clear(u, v, d)) run.push([u + shift, v + shift]); else put();
            }
            put();
        }
    });
}

/**
 * Ways of standing before a scene: where the eye is and how far it sees, whether the light comes from the other side (`flip`), whether people stand
 * the other way about (`mirror`), and whether something large and near is cut by the edge of the page (`framed`). `tall` is how much of the page's
 * height the first person should have, and `suits` which scenes ask for it.
 */
export const COMPOSITIONS = [
    { name: 'as one comes upon it', eye: {}, tall: 0.48, suits: () => false },
    { name: 'past something near', eye: { long: 0.94, level: 0.37, center: 0.58 }, framed: true, tall: 0.58, suits: (s) => s.people.some((q) => /\b(watch|mend|sew|sweep|talk|chat|read)/.test(q.does)) },
    { name: 'from low down, large against the sky', eye: { long: 1.04, level: 0.63, high: 0.75, center: 0.5 }, flip: true, tall: 0.64, suits: (s) => s.wind || s.people.some((q) => /\brun|\bwav/.test(q.does)) },
    { name: 'small in a wide place', eye: { long: 0.62, level: 0.44, high: 1.6, center: 0.42 }, mirror: true, tall: 0.36, suits: (s) => s.snow || (s.people.length === 1 && !s.cast.some((u) => u.type === 'animal')) },
    { name: 'close by', eye: { long: 1.4, level: 0.31, high: 1.4, center: 0.5 }, tall: 0.74, suits: (s) => s.people.length < 3 && s.people.some((q) => /\b(hug|talk|feed|strok|play|kneel|cook|shak|danc)/.test(q.does)) },
];
const ease = (v) => { const t = Math.min(1, Math.max(0, v)); return t * t * (3 - 2 * t); };
/** The first block of a print, by the hour. */
const BLOCK = { morning: { ochre: 1, vermilion: 0.35 }, noon: { viridian: 0.9, ochre: 0.6 }, afternoon: { ochre: 1.1, vermilion: 0.5 }, dusk: { vermilion: 1, crimson: 0.3, ochre: 0.3 }, night: { ultramarine: 0.8, viridian: 0.7 } };

/** One composition worked out, its colours as `see` has them: its place, its people, its plan with the lead's clothes chosen so that it reads, and how good it is: { ..., score, said }. */
function composed(scene, sheet, n, way, cells, see) {
    const { width, height } = sheet, own = { ...airOf(HOURS[scene.hour], scene), seed: n }, hour = way.flip ? { ...own, light: [-own.light[0], own.light[1], own.light[2]] } : own;
    // (The lane lets its own snow fall. What people wear is no leaf: the season does not turn it.)
    const at = weathered(ALL_PLACES[scene.place]({ width, height, hour, eye: way.eye, framed: way.framed, wind: scene.wind, snow: scene.snow, ...(scene.lamplit ? { lamplit: true } : {}), laid: Math.max(1, Math.min(2, atTable(scene.people))) }), { ...scene, hour, falls: scene.snow && scene.place !== 'lane' }), air = { ...hour, ...at.hour, season: null }, tint = tinted(air), warm = at.warm ?? air.warm;
    if (way.mirror) { at.mirror = true; at.spots = at.spots.map(([x, z]) => [-x, z]); }
    const { list, looks, hands, unread, marks, crowd, beasts, lead } = placed(scene, at, n), g = gather(at.cam, list, { light: at.light, hands, page: at.page, cells, deepest: at.deep }), living = [...crowd, ...beasts], underfoot = at.shapes.find(([name]) => ['quay', 'road', 'meadow', 'ground', 'floor'].includes(name));
    // Everything stands in the hour's own light.
    const inAir = () => Object.fromEntries(Object.entries(looks).map(([who, own]) => [who, Object.fromEntries(Object.entries(own).map(([k, c]) => [k, tint(c)]))]));
    const plan = () => {
        const out = createPlan(sheet);
        out.horizon(at.cam.horizon);
        for (const [name, outline, color, edges = 'hard'] of at.shapes) if (outline.length > 2) out.shape(name, outline, { color: see(color), edges });
        for (const q of [...living].sort((a, b) => g.who(b.called).at[1] - g.who(a.called).at[1])) { const o = g.outline(q.called, q.main), whole = o.length > 2 ? o : g.outline(q.called); if (whole.length > 2) out.shape(q.called, whole, { color: see(tint(looks[q.called][q.main])) }); }
        if (at.frame) out.shape(at.frame.name, at.frame.outline, { color: see(at.frame.color) });
        return out;
    };
    let best = null;
    // (An animal keeps its own coat, and whoever has a name their own clothes.)
    for (const c of [looks[lead.called][lead.main], ...(crowd.length && !lead.name ? CLOTH : [])]) { looks[lead.called][lead.main] = c; const t = tryPlan(plan(), { focus: lead.called }), rank = t.pulls.findIndex((q) => q.name === lead.called), pull = t.pulls[rank]?.pull ?? 0; if (!best || Number(t.reads) > Number(best.t.reads) || (t.reads === best.t.reads && pull > best.pull)) best = { c, t, pull }; if (t.reads) break; }
    looks[lead.called][lead.main] = best.c;
    // Whether it reads, how strongly, whom it hides or cuts off, whether who is looked at stands a third across or in the dead middle, and how large.
    const [x, y, w, h] = boxOf(g.outline(lead.called)), cut = living.filter((q) => { const o = g.outline(q.called); if (!o.length) return true; const [a, b, c, d] = boxOf(o); return a < 4 || a + c > width - 4 || b + d > height - 4; }).length, off = Math.abs((x + w / 2) / width - 0.5);
    // Someone partly behind another, and something large and near, are what gives a picture its depth.
    const boxes = living.map((q) => g.outline(q.called)).filter((o) => o.length > 2).map((o) => boxOf(o)), laps = boxes.some((p, i) => boxes.slice(i + 1).some((q) => p[0] < q[0] + q[2] && q[0] < p[0] + p[2] && p[1] < q[1] + q[3] && q[1] < p[1] + p[3]));
    // Nor should the page be empty under everyone's feet.
    const foot = Math.max(0, ...living.map((q) => g.outline(q.called)).filter((o) => o.length > 2).map((o) => { const b = boxOf(o); return (b[1] + b[3]) / height; }));
    const score = (best.t.reads ? 2 : 0) - 4 * Math.max(0, 0.84 - foot) + (laps ? 0.25 : 0) + (at.frame ? 0.25 : 0) + Math.min(1, best.pull * 4) - g.notes.reduce((s, q) => s + ({ page: 3, hidden: 2 }[q.kind] ?? 0.4), 0) - 1.2 * cut - 3 * Math.abs(off - 0.15) - 1.5 * Math.abs(h / height - way.tall) + (way.suits(scene) ? 0.5 : 0) - 0.3 * best.t.said.split('\n').filter((l) => !/^it reads|^the eye goes/.test(l)).length;
    const said = [...new Set([g.said, best.t.said, ...(cut ? [`${cut} of them cut off by the edge of the page, or hidden`] : [])])].join('\n');
    return { way, at, air, tint, warm, hour, looks, unread, marks, crowd, living, g, lead, underfoot, inAir, plan, said, across: (x + w / 2) / width, score: Math.round(score * 100) / 100 };
}
/** A way of standing with the look turned a little, so that who is looked at first comes a third across the page; the way itself where that is no better. */
function onThird(scene, sheet, n, tried, see) {
    const plain = () => composed(scene, sheet, n, tried.way, 330, see), to = tried.across < 0.5 ? 1 / 3 : 2 / 3, by = Math.max(-0.14, Math.min(0.14, to - tried.across));
    if (tried.at.indoors || Math.abs(by) < 0.03) return plain();
    const turned = composed(scene, sheet, n, { ...tried.way, eye: { ...tried.way.eye, center: tried.at.cam.center / sheet.width + by } }, 330, see);
    return turned.score > tried.score - 0.05 ? turned : plain();
}

/**
 * A sentence as a painting: { title, sheet, brief, plan(), paint(p) } as those of apps/painting are, with `scene` (what was read), `unread` words,
 * `group`, and `said`, what gather() and tryPlan() find wrong. The first person named (or animal, when there is nobody) is looked at first: their clothes
 * take the colour that makes the plan read. Each of COMPOSITIONS is tried small, and the best by its own plan's checks is painted, or the one asked for by
 * its number: `compositions` [{ name, score, said, plan() }] are all of them, `chosen` which. `style` is one of STYLES (styles.js), and `mood` one of
 * MOODS (moods.js), the palette it is painted from, chosen by the hour and the weather if it is not said. Those that
 * need a study first look at the page as they paint, so they are painted on it at once, and not put by with p.plan().
 */
export function paintingOf(sentence, { width = 1200, height = 840, seed = null, style = 'gouache', composition = null, mood = null } = {}) {
    const material = styleOf(style), scene = readScene(sentence), feeling = mood ?? moodFor(scene), tone = moodOf(feeling), see = seenIn(feeling), n = seed ?? [...sentence].reduce((s, c) => (s * 7 + c.charCodeAt(0)) % 9973, 1), sheet = { width, height, surface: material.surface, palette: [...tone.pigments] };
    if (composition !== null && !COMPOSITIONS[composition]) throw new RangeError(`no composition ${composition}; there are ${COMPOSITIONS.map((c, i) => `${i} (${c.name})`).join(', ')}`);
    const tried = COMPOSITIONS.map((way) => composed(scene, sheet, n, way, 150, see)), chosen = composition ?? tried.reduce((m, t, i) => (t.score > tried[m].score ? i : m), 0);
    const { way, at, air, tint, warm, hour, looks, unread, marks, crowd, living, g, lead, underfoot, inAir, plan, said } = onThird(scene, sheet, n, tried[chosen], see);
    const others = living.length - 1, brief = commission(sentence, {
        moment: `${lead.does}${others ? `, with ${others === 1 ? 'one other' : `${others} others`} by` : ', alone'}`, place: at.words, light: scene.lamplit || (at.table && hour.dark > 0.2) ? 'one lamp over the table, and dark away from it' : `${scene.hour}: from the ${at.light[0] < 0 ? 'left' : 'right'}, ${at.light[1] > -0.45 ? 'low, with long shadows' : 'high'}`,
        eye: `${way.name}: ${at.cam.height} m up, some four metres away`, focus: lead.called, values: `${at.shapes[0][0]} and ${underfoot[0]} as they are, ${lead.called} set against them; ${tone.says}`, medium: material.says, leave: 'whatever the sentence does not name and the place does not need',
    });
    const { cam } = at, spotOf = (q) => g.who(q.called).at, heads = crowd.map((q) => { const h = g.who(q.called).placed.head; return [...h.to([0, 0, 0]).slice(0, 2), h.size * 0.55]; });
    /** The solid someone is in, and whether anything stands before a place on it. */
    const seenOf = (q) => { const own = g.solids.findIndex((l) => l.names.includes(q.called)), nearer = g.solids.slice(own + 1); return { s: g.solids[own].s, hidden: (x, y) => x < 3 || y < 3 || x > width - 3 || y > height - 3 || (at.frame && within(at.frame.outline, x, y)) || nearer.some((l) => l.s.on(x, y) !== null) }; };
    /** The outlines a pen or a gouge goes round: whole figures, and what they wear, each with what stands before it. */
    const lines = () => living.flatMap((q) => {
        const { s, hidden } = seenOf(q), whole = g.outline(q.called);
        return [...(whole.length > 2 ? [{ outline: whole, hidden, whole: true }] : []), ...s.names.filter((l) => l.split(' ')[1] === q.called).flatMap((l) => s.outlines(l)).filter((o) => o.length > 12).map((outline) => ({ outline, hidden, whole: false }))];
    });
    return {
        title: sentence, style, mood: feeling, sheet, brief, scene, unread, group: g, plan, said, chosen, compositions: tried.map((t) => ({ name: t.way.name, score: t.score, said: t.said, plan: t.plan })),
        paint(page) {
            const inMood = (p) => { const was = page.tune(see); try { marksOn(p); } finally { page.tune(was); } };
            if (!material.after) { inMood(material.wear(page)); return; }
            page.passage('study', () => inMood(page));
            const study = page.image(), front = g.outline(lead.called, lead.main);
            page.undo('passage');
            material.after(page, study, { people: lines(), focus: front.length > 2 ? { outline: front, paint: see(looks[lead.called][lead.main]) } : null, colour: BLOCK[scene.hour] });
        },
    };
    function marksOn(p) {
        underpaint(p, underfoot[2], { how: 'flat', medium: 'gouache' });
        plan().sketch(p, { only: living.map((q) => q.called), paint: { umber: 0.8 }, press: 0.5, twice: false });
        at.back(p);
        at.wet?.(p, upsideDown());
        at.ground?.(p, crowd.filter((q) => q.coming).map(spotOf));
        p.use({ medium: 'gouache', brush: 'filbert', layer: 'people' });
        const nets = Object.fromEntries(marks.map(([work, whose]) => { const under = g.solids.find((q) => q.names.includes(whose)).s; return [work, (to, s) => paintNet(to, s, `net ${work}`, { light: tint(looks[work].net), dark: between([tint('#3c4440'), air.shade], 0.4), gap: Math.max(6, cam.size(4) * 0.042), clear: (x, y, d) => under.on(x, y) === null || (!/ hand$/.test(under.on(x, y)) && under.depth(x, y) <= d + 3) })]; }));
        paintGroup(p, g, { looks: { ...inAir(), ...nets }, dark: between(['#241c22', air.shade], 0.35), warm, much: air.much, seed: n % 97, each: softer() });
        if (scene.lamplit || (at.warm && hour.dark > 0.2) || (!hour.flat && (hour.glow ?? 0) > 0.4)) edged(p);
        at.feet?.(p, crowd.filter((q) => q.stands).map((q) => { const [x, z] = spotOf(q); return [...cam.at([x, 0, z]), cam.size(z)]; }));
        quieted(p);
        at.front?.(p, { heads });
        at.frame?.paint(p);
    }
    /**
     * Who is not looked at first is painted with a broader brush and has more edges lost in the shade, the farther off the more. (Edges only of one who
     * stands alone: one shared with a chair is the chair's.)
     */
    function softer() {
        const own = spotOf(lead)[1];
        return Object.fromEntries(living.map((q) => {
            const first = q.called === lead.called, off = Math.max(0, spotOf(q)[1] - own), alone = g.solids.find((l) => l.names.includes(q.called)).names.length === 1;
            return [q.called, { broad: first ? 1 : Math.min(1.5, 1.12 + 0.12 * off), ...(alone ? { lost: first ? 1 : Math.min(5, 2 + Math.round(off)) } : {}) }];
        }));
    }
    /** What of everyone and everything is seen upside down at a place on wet ground: a colour, or null. */
    function upsideDown() {
        const own = inAir(), near = [...g.solids].reverse().flatMap(({ s, names }) => names.map((n) => { const [x, z] = g.who(n).at; return { s, n, foot: cam.at([x, 0, z])[1] }; }));
        return (x, y) => {
            for (const { s, n, foot } of near) {
                if (y < foot - 2) continue;
                const [word, whose] = s.on(x, 2 * foot - y)?.split(' ') ?? [], c = whose === n ? own[n]?.[word] : null;
                if (typeof c === 'string') return c;
            }
            return null;
        };
    }
    /** Where the light is low or there is a lamp, it is caught along the edges that face it. */
    function edged(p) {
        p.use({ medium: 'gouache', brush: 'round', layer: 'edges in the light' });
        for (const q of living) { const whole = g.outline(q.called), { hidden } = seenOf(q); if (whole.length > 8) rim(p, whole, between([tint(looks[q.called][q.main]), warm], 0.78), { light: [at.light[0], at.light[1]], least: 0.55, size: Math.max(2, cam.size(spotOf(q)[1]) * 0.014), where: (x, y) => !hidden(x, y) }); }
    }
    /** The light gathered about who is looked at first: a thin shade over the rest of the page, more toward its edges. */
    function quieted(p) {
        const [x, y, w, h] = boxOf(g.outline(lead.called)), cx = x + w / 2, cy = y + h * 0.4, [paint, much] = tone.edge;
        glaze(p, [[-9, -9], [width + 9, -9], [width + 9, height + 9], [-9, height + 9]], paint, { much, soft: 1, ragged: 0, uneven: 0.12, layer: 'the light', tone: (u, v) => ease((Math.hypot((u - cx) / width, (v - cy) / height * 0.85) - 0.2) / 0.5) });
    }
}
