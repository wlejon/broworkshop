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
import { underpaint } from '/lib/paint/passage.js';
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
    { name: 'small in a wide place', eye: { long: 0.5, level: 0.4, high: 1.8, center: 0.42 }, mirror: true, tall: 0.3, suits: (s) => s.snow || s.people.length === 1 },
];
/** The first block of a print, by the hour. */
const BLOCK = { morning: { ochre: 1, vermilion: 0.35 }, noon: { viridian: 0.9, ochre: 0.6 }, afternoon: { ochre: 1.1, vermilion: 0.5 }, dusk: { vermilion: 1, crimson: 0.3, ochre: 0.3 }, night: { ultramarine: 0.8, viridian: 0.7 } };

/** One composition worked out: its place, its people, its plan with the lead's clothes chosen so that it reads, and how good it is: { ..., score, said }. */
function composed(scene, sheet, n, way, cells) {
    const { width, height } = sheet, own = airOf(HOURS[scene.hour], scene), hour = way.flip ? { ...own, light: [-own.light[0], own.light[1], own.light[2]] } : own;
    // (The lane lets its own snow fall. What people wear is no leaf: the season does not turn it.)
    const at = weathered(ALL_PLACES[scene.place]({ width, height, hour, eye: way.eye, framed: way.framed, wind: scene.wind, snow: scene.snow, ...(scene.lamplit ? { lamplit: true } : {}), laid: Math.max(1, Math.min(2, atTable(scene.people))) }), { ...scene, hour, falls: scene.snow && scene.place !== 'lane' }), air = { ...hour, ...at.hour, season: null }, tint = tinted(air), warm = at.warm ?? air.warm;
    if (way.mirror) { at.mirror = true; at.spots = at.spots.map(([x, z]) => [-x, z]); }
    const { list, looks, hands, unread, marks, crowd, beasts, lead } = placed(scene, at, n), g = gather(at.cam, list, { light: at.light, hands, page: at.page, cells }), living = [...crowd, ...beasts], underfoot = at.shapes.find(([name]) => ['quay', 'road', 'meadow', 'ground', 'floor'].includes(name));
    // Everything stands in the hour's own light.
    const inAir = () => Object.fromEntries(Object.entries(looks).map(([who, own]) => [who, Object.fromEntries(Object.entries(own).map(([k, c]) => [k, tint(c)]))]));
    const plan = () => {
        const out = createPlan(sheet);
        out.horizon(at.cam.horizon);
        for (const [name, outline, color, edges = 'hard'] of at.shapes) if (outline.length > 2) out.shape(name, outline, { color, edges });
        for (const q of [...living].sort((a, b) => g.who(b.called).at[1] - g.who(a.called).at[1])) { const o = g.outline(q.called, q.main), whole = o.length > 2 ? o : g.outline(q.called); if (whole.length > 2) out.shape(q.called, whole, { color: tint(looks[q.called][q.main]) }); }
        if (at.frame) out.shape(at.frame.name, at.frame.outline, { color: at.frame.color });
        return out;
    };
    let best = null;
    // (An animal keeps its own coat.)
    for (const c of [looks[lead.called][lead.main], ...(crowd.length ? CLOTH : [])]) { looks[lead.called][lead.main] = c; const t = tryPlan(plan(), { focus: lead.called }), rank = t.pulls.findIndex((q) => q.name === lead.called), pull = t.pulls[rank]?.pull ?? 0; if (!best || Number(t.reads) > Number(best.t.reads) || (t.reads === best.t.reads && pull > best.pull)) best = { c, t, pull }; if (t.reads) break; }
    looks[lead.called][lead.main] = best.c;
    // Whether it reads, how strongly, whom it hides or cuts off, whether who is looked at stands a third across or in the dead middle, and how large.
    const [x, y, w, h] = boxOf(g.outline(lead.called)), cut = living.filter((q) => { const o = g.outline(q.called); if (!o.length) return true; const [a, b, c, d] = boxOf(o); return a < 4 || a + c > width - 4 || b + d > height - 4; }).length, off = Math.abs((x + w / 2) / width - 0.5);
    const score = (best.t.reads ? 2 : 0) + Math.min(1, best.pull * 4) - g.notes.reduce((s, q) => s + ({ page: 3, hidden: 2 }[q.kind] ?? 0.4), 0) - 1.2 * cut - 3 * Math.abs(off - 0.15) - 1.5 * Math.abs(h / height - way.tall) + (way.suits(scene) ? 0.5 : 0) - 0.3 * best.t.said.split('\n').filter((l) => !/^it reads|^the eye goes/.test(l)).length;
    const said = [...new Set([g.said, best.t.said, ...(cut ? [`${cut} of them cut off by the edge of the page, or hidden`] : [])])].join('\n');
    return { way, at, air, tint, warm, hour, looks, unread, marks, crowd, living, g, lead, underfoot, inAir, plan, said, score: Math.round(score * 100) / 100 };
}

/**
 * A sentence as a painting: { title, sheet, brief, plan(), paint(p) } as those of apps/painting are, with `scene` (what was read), `unread` words,
 * `group`, and `said`, what gather() and tryPlan() find wrong. The first person named (or animal, when there is nobody) is looked at first: their clothes
 * take the colour that makes the plan read. Each of COMPOSITIONS is tried small, and the best by its own plan's checks is painted, or the one asked for by
 * its number: `compositions` [{ name, score, said, plan() }] are all of them, `chosen` which. `style` is one of STYLES (styles.js). Those that
 * need a study first look at the page as they paint, so they are painted on it at once, and not put by with p.plan().
 */
export function paintingOf(sentence, { width = 1200, height = 840, seed = null, style = 'gouache', composition = null } = {}) {
    const material = styleOf(style), scene = readScene(sentence), n = seed ?? [...sentence].reduce((s, c) => (s * 7 + c.charCodeAt(0)) % 9973, 1), sheet = { width, height, surface: material.surface, palette: ['ochre', 'vermilion', 'crimson', 'burntSienna', 'ultramarine', 'viridian', 'umber', 'white'] };
    if (composition !== null && !COMPOSITIONS[composition]) throw new RangeError(`no composition ${composition}; there are ${COMPOSITIONS.map((c, i) => `${i} (${c.name})`).join(', ')}`);
    const tried = COMPOSITIONS.map((way) => composed(scene, sheet, n, way, 150)), chosen = composition ?? tried.reduce((m, t, i) => (t.score > tried[m].score ? i : m), 0);
    const { way, at, air, tint, warm, hour, looks, unread, marks, crowd, living, g, lead, underfoot, inAir, plan, said } = composed(scene, sheet, n, COMPOSITIONS[chosen], 330);
    const others = living.length - 1, brief = commission(sentence, {
        moment: `${lead.does}${others ? `, with ${others === 1 ? 'one other' : `${others} others`} by` : ', alone'}`, place: at.words, light: scene.lamplit || (at.table && hour.dark > 0.2) ? 'one lamp over the table, and dark away from it' : `${scene.hour}: from the ${at.light[0] < 0 ? 'left' : 'right'}, ${at.light[1] > -0.45 ? 'low, with long shadows' : 'high'}`,
        eye: `${way.name}: ${at.cam.height} m up, some four metres away`, focus: lead.called, values: `${at.shapes[0][0]} and ${underfoot[0]} as they are, ${lead.called} set against them`, medium: material.says, leave: 'whatever the sentence does not name and the place does not need',
    });
    const { cam } = at, spotOf = (q) => g.who(q.called).at, heads = crowd.map((q) => { const h = g.who(q.called).placed.head; return [...h.to([0, 0, 0]).slice(0, 2), h.size * 0.55]; });
    /** The outlines a pen or a gouge goes round: whole figures, and what they wear, each with what stands before it. */
    const lines = () => living.flatMap((q) => {
        const own = g.solids.findIndex((l) => l.names.includes(q.called)), { s } = g.solids[own], nearer = g.solids.slice(own + 1), hidden = (x, y) => x < 3 || y < 3 || x > width - 3 || y > height - 3 || (at.frame && within(at.frame.outline, x, y)) || nearer.some((l) => l.s.on(x, y) !== null), whole = g.outline(q.called);
        return [...(whole.length > 2 ? [{ outline: whole, hidden, whole: true }] : []), ...s.names.filter((l) => l.split(' ')[1] === q.called).flatMap((l) => s.outlines(l)).filter((o) => o.length > 12).map((outline) => ({ outline, hidden, whole: false }))];
    });
    return {
        title: sentence, style, sheet, brief, scene, unread, group: g, plan, said, chosen, compositions: tried.map((t) => ({ name: t.way.name, score: t.score, said: t.said, plan: t.plan })),
        paint(page) {
            if (!material.after) { marksOn(material.wear(page)); return; }
            page.passage('study', () => marksOn(page));
            const study = page.image(), front = g.outline(lead.called, lead.main);
            page.undo('passage');
            material.after(page, study, { people: lines(), focus: front.length > 2 ? { outline: front, paint: looks[lead.called][lead.main] } : null, colour: BLOCK[scene.hour] });
        },
    };
    function marksOn(p) {
        underpaint(p, underfoot[2], { how: 'flat', medium: 'gouache' });
        plan().sketch(p, { only: living.map((q) => q.called), paint: { umber: 0.8 }, press: 0.5, twice: false });
        at.back(p);
        at.ground?.(p, crowd.filter((q) => q.coming).map(spotOf));
        p.use({ medium: 'gouache', brush: 'filbert', layer: 'people' });
        const nets = Object.fromEntries(marks.map(([work, whose]) => { const under = g.solids.find((q) => q.names.includes(whose)).s; return [work, (to, s) => paintNet(to, s, `net ${work}`, { light: tint(looks[work].net), dark: between([tint('#3c4440'), air.shade], 0.4), gap: Math.max(6, cam.size(4) * 0.042), clear: (x, y, d) => under.on(x, y) === null || (!/ hand$/.test(under.on(x, y)) && under.depth(x, y) <= d + 3) })]; }));
        paintGroup(p, g, { looks: { ...inAir(), ...nets }, dark: between(['#241c22', air.shade], 0.35), warm, much: air.much, seed: n % 97 });
        at.feet?.(p, crowd.filter((q) => q.stands).map((q) => { const [x, z] = spotOf(q); return [...cam.at([x, 0, z]), cam.size(z)]; }));
        at.front?.(p, { heads });
        at.frame?.paint(p);
    }
}
