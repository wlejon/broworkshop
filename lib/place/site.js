// lib/place/site.js: the best places for something, by wishes that are said, with what
// speaks for each and against it.

import { dice } from '/lib/journey/common.js';
import { KINDS, kindNamed } from './kinds.js';
import { nearestTo, toNearest } from './near.js';
import { errands } from './missing.js';
import { largest, onFoot } from './walk.js';
import { sunOn, sunsOf } from './shade.js';
import { Answer, capital, clamp, counted, far, listed, minutes, share } from './words.js';

const MOST = 1500, WALK = 10;      // points that are looked at, and minutes to homes
const MAIN = 5000;                 // vehicles a day on a main road

/** What is wished for things when nobody says. */
export const USUAL = {
    playground: 'near homes, quiet, shady, level, dry, away from a main road, away from a playground',
    kindergarten: 'near homes, quiet, sunny, level, dry, away from a main road, away from a kindergarten',
    school: 'near homes, quiet, level, dry, near a stop, step-free',
    cafe: 'busy, sunny, quiet, away from a café',
    bench: 'busy, shady, view',
    garden: 'near homes, sunny, dry, level',
    park: 'near homes, quiet, away from a park',
    doctor: 'near homes, near a stop, near a pharmacy, step-free, level',
    pharmacy: 'near homes, near a doctor, busy, step-free, away from a pharmacy',
    food: 'near homes, busy, near a stop, step-free, away from a grocer',
    market: 'busy, level, near a stop, step-free',
    home: 'quiet, sunny, dry, near a stop, near a grocer, near a school',
    library: 'near homes, near a school, near a stop, quiet, step-free',
};
const NAMES = [['market', /\bmarket\b/], ['garden', /\bgardens?\b|\ballotments?\b/], ['home', /\b(house|home|flat|housing|dwelling)s?\b/]];

/** Wishes from words: 'quiet, sunny, within 5 minutes of a school, not near a main road'. Each may begin with 'must be', 'above all' or 'if possible'. */
export function wishesOf(text) {
    const list = Array.isArray(text) ? text : String(text).split(/[,;]|\band\b/);
    return list.map((s) => String(s).trim().toLowerCase()).filter(Boolean).map((said) => {
        const must = /^(must|has to|have to|needs? to|only)\b/.test(said), weight = /\b(above all|very|most of all|important)\b/.test(said) ? 2 : /\b(if possible|rather|perhaps|ideally)\b/.test(said) ? 0.5 : 1, base = { said: said.replace(/^(it )?(must|has to|have to|needs? to)( be| have| lie)?\s+|\b(above all|most of all|if possible|ideally|perhaps)\b\s*/g, '').trim(), must, weight };
        const away = /\b(away from|far from|not near|not close to|not by|not beside)\s+(?:an?\s+|the\s+|any\s+)?(.+)$/.exec(said), metres = /(\d+)\s*(m|metres?|meters?)\b/.exec(said), time = /(\d+)\s*min/.exec(said);
        if (away) {
            const road = /\b(roads?|traffic|cars)\b/.test(away[2]), kind = road ? 'road' : kindNamed(away[2]);
            if (!kind) throw unknown(said);
            return { ...base, kind: 'away', of: kind, metres: metres ? Number(metres[1]) : road ? 80 : 400 };
        }
        const near = /\b(near|close to|next to|by|within .*? of|at most .*? from)\s+(?:an?\s+|the\s+|many\s+)?(.+)$/.exec(said);
        if (/\b(homes?|houses|people|residents|families)\b/.test(said)) return { ...base, kind: 'homes' };
        if (near) {
            const kind = kindNamed(near[2]);
            if (!kind) throw unknown(said);
            return { ...base, kind: 'near', of: kind, minutes: time ? Number(time[1]) : metres ? Number(metres[1]) / 80 : 10 };
        }
        for (const [kind, words] of PLAIN) if (words.test(said)) return { ...base, kind };
        throw unknown(said);
    });
}
const PLAIN = [['quiet', /\b(quiet|calm|silent|peaceful)\b/], ['shade', /\b(shad(y|e|ed)|cool)\b/], ['sun', /\b(sunny|sun|bright|light)\b/], ['level', /\b(level|flat|even)\b/], ['dry', /\b(dry|floods?|flooding)\b/], ['wheels', /\b(step-free|wheelchairs?|accessible|barrier-free)\b/], ['busy', /\b(busy|passers-by|lively|central|much used)\b/], ['view', /\b(views?|open|overlook(ing)?)\b/]];
const unknown = (said) => new RangeError(`place: the wish '${said}' is not understood; there are quiet, sunny, shady, level, dry, step-free, busy, view, near homes, near (or within some minutes of) something, away from something or from a main road; with 'must be', 'above all' or 'if possible' before them. Things: ${Object.values(KINDS).map((k) => k.one).join(', ')}`);

/**
 * Ranks places. `what` is a name ('playground'), with wishes after a colon ('a bench: shady,
 * near a park'), or { name, wishes }. `area` is a box, a layer of areas (of several, such as
 * plots, each gets one place) or left out for all of the map. Results: `sites` [{ rank, at,
 * score (0 to 100), marks: [{ wish, value, score, said }], plot, sure }].
 */
export function siteFor(here, what, area, { most = 3, apart = 150 } = {}) {
    const { surface, ways } = here, [head, ...tail] = typeof what === 'string' ? what.split(':') : [what.name, ...(what.wishes ? [what.wishes] : [])], name = String(head || 'something').trim().replace(/^(an?|the)\s+/i, '');
    const known = Object.keys(USUAL).find((k) => k === name.toLowerCase()) || (NAMES.find(([, r]) => r.test(name.toLowerCase())) || [])[0] || kindNamed(name), given = tail.length ? tail[0] : '', wishes = wishesOf(given && given.length ? given : USUAL[known] || '');
    if (!wishes.length) throw new RangeError(`place: say what is wished for ${name}, as in '${name}: quiet, near homes'; it is known for ${Object.keys(USUAL).join(', ')}`);

    // Points on open ground near a way, on a grid over the area.
    const layer = area && !Array.isArray(area) ? bro.geo.from(area) : null, box = layer ? layer.bounds : area || here.box, [x0, y0] = surface.xy([box[0], box[1]]), [x1, y1] = surface.xy([box[2], box[3]]);
    const size = layer ? layer.area().reduce((a, b) => a + b, 0) : (x1 - x0) * (y1 - y0), step = Math.max(6, Math.sqrt(Math.max(1, size) / MOST)), waters = here.of('water').filter((t) => t.area), points = [];
    const inWater = (at) => waters.some((t) => bro.geo.at(t.layer, at).includes(t.i));
    const look = (x, y) => {
        if (!surface.within(x, y) || surface.building[surface.at(x, y)] >= 0) return;
        const at = surface.place(x, y), plots = layer ? bro.geo.at(layer, at) : null;
        if (plots && !plots.length || waters.length && inWater(at)) return;
        const road = ways.near(x, y, { within: 12, which: (s) => s.cars });
        if (road && road.metres < 6) return;
        const on = here.on(x, y, 150);
        if (on) points.push({ x, y, at, on, plot: plots ? plots[0] : -1 });
    };
    for (let y = Math.max(0, y0) + step / 2; y < Math.min(surface.high, y1); y += step) for (let x = Math.max(0, x0) + step / 2; x < Math.min(surface.wide, x1); x += step) look(x, y);
    // Plots that are smaller than the grid's step.
    if (layer && layer.length > 1) for (let i = 0; i < layer.length; i++) if (!points.some((p) => p.plot === i)) look(...surface.xy(layer.labelPoint(i)));
    if (!points.length) throw new RangeError('place: there is no open ground in that area with a way near it');

    const measures = wishes.map((w) => { const m = MEASURES[w.kind](here, w, points); return { ...m, wish: w }; }), total = wishes.reduce((n, w) => n + w.weight, 0);
    let list = points.map((p, i) => ({ ...p, marks: measures.map((m) => ({ wish: m.wish.said, value: m.value[i], score: m.score(m.value[i]), must: m.wish.must, weight: m.wish.weight, said: m.say(m.value[i], i) })) }));
    const all = list.length;
    list = list.filter((p) => p.marks.every((m) => !m.must || m.score >= 0.5));
    // One thing that is quite wrong is not made good by all of the others.
    const scoreOf = (p, weights) => { let sum = 0, all_ = 0, worst = 1; p.marks.forEach((m, k) => { const w = weights ? weights[k] : m.weight; sum += w * m.score; all_ += w; if (m.weight >= 1) worst = Math.min(worst, m.score); }); return 100 * sum / all_ * (0.75 + 0.25 * worst); };
    for (const p of list) p.score = scoreOf(p);
    list.sort((a, b) => b.score - a.score);
    const sites = [];
    for (const p of list) {
        if (sites.length >= most) break;
        if (sites.some((s) => (layer && layer.length > 1 ? s.plot === p.plot : Math.hypot(s.x - p.x, s.y - p.y) < apart))) continue;
        sites.push({ ...p, rank: sites.length + 1 });
    }
    const plotName = (s) => (s.plot >= 0 && layer.length > 1 ? layer.get(s.plot, 'name') || `plot ${s.plot + 1}` : ''), whereOf = (s) => (plotName(s) ? `${plotName(s)}, at ${here.spot(s.x, s.y)}` : here.spot(s.x, s.y));

    // How often the first stays first when the wishes weigh from half to twice as much.
    const roll = dice(7), rounds = 60;
    let stays = 0;
    for (let k = 0; k < rounds && sites.length > 1; k++) {
        const weights = wishes.map((w) => w.weight * 2 ** (roll() * 2 - 1)), scores = sites.map((s) => scoreOf(s, weights));
        if (scores[0] >= Math.max(...scores) - 1e-9) stays++;
    }
    const sentences = [], musts = wishes.filter((w) => w.must);
    if (!sites.length) {
        const hardest = musts.map((w) => [w.said, points.filter((p, i) => { const m = measures[wishes.indexOf(w)]; return m.score(m.value[i]) >= 0.5; }).length]).sort((a, b) => a[1] - b[1])[0];
        sentences.push(`No place there meets all that ${name} must have; '${hardest[0]}' is the hardest, met by ${share(hardest[1] / all)} of the ground.`);
    } else {
        const [first] = sites, others = sites.slice(1);
        sentences.push(`The best place for ${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name} is ${whereOf(first)} (${Math.round(first.score)} of 100).`);
        for (const s of sites) {
            const good = s.marks.filter((m) => m.score >= 0.6).sort((a, b) => b.score * b.weight - a.score * a.weight).slice(0, 4).map((m) => m.said), bad = s.marks.filter((m) => m.score < 0.45).sort((a, b) => a.score - b.score).slice(0, 2).map((m) => m.said);
            const reasons = [good.length ? `for it: ${listed(good)}` : '', bad.length ? `against it: ${listed(bad)}` : good.length ? 'nothing speaks against it' : ''].filter(Boolean).join('; ') || 'nothing about it stands out';
            sentences.push(s === first ? `${capital(reasons)}.` : `${s.rank === 2 ? 'Second' : s.rank === 3 ? 'Third' : `Number ${s.rank}`} is ${whereOf(s)} (${Math.round(s.score)}), ${reasons}.`);
        }
        if (others.length) sentences.push(stays > 0.9 * rounds ? 'The first stays first even when the wishes are given other weights.' : `With other weights for the wishes the first stays first in ${share(stays / rounds)} of the cases, so it is worth looking at ${others.length > 1 ? 'the others' : 'the other'} too.`);
    }
    return new Answer(here, {
        sentences, sites, wishes, looked: all, sure: sites.length > 1 ? stays / rounds : 1,
        assumed: [`${all.toLocaleString('en-US')} points about ${Math.round(step)} m apart were looked at, off roads, houses and water. Who owns the ground, what is allowed there and how much room there is are not known.`, wishes.some((w) => w.kind === 'quiet') ? 'Noise is that of roads by day.' : '', wishes.some((w) => w.kind === 'dry') ? 'Dry means after 50 mm of rain at once.' : ''],
        draw: () => ({
            title: `Places for ${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name}`,
            layers: [
                ...(layer ? [{ data: layer, as: 'area', fill: '#00000000', stroke: '#5a6470', width: 1.2, label: false }] : []),
                ...(list.length > 1 ? [{ data: here.points(list, (p) => ({ score: p.score })), as: 'place', value: 'score', classes: [35, 50, 65, 80], ramp: ['#e4d9c8', '#c9d3ab', '#7fbd8f', '#2b7a78', '#0f4c4a'], radius: clamp(step / Math.max(surface.wide / 960, 0.1) / 2.4, 1.2, 5), stroke: null, width: 0, opacity: 0.75, title: 'Points of 100' }] : []),
                ...(sites.length ? [{ data: here.points(sites, (s) => ({ name: `${s.rank}. ${capital(plotName(s) || here.spot(s.x, s.y))}` })), as: 'place', fill: '#b3402a', radius: 7, label: 'name', textSize: 13 }] : []),
            ],
        }),
    });
}

// ---- what each wish is measured by -------------------------------------------------------------
// Each gives { value: by point, score(value) from 0 to 1, say(value) }.

const down = (good, bad) => (v) => clamp((bad - v) / (bad - good));
const MEASURES = {
    quiet(here, w, points) {
        const heard = here.heard || (here.heard = here.noise()), r = heard.raster;
        // Beside a house the grid has no level: then it is reckoned for the point.
        const value = points.map((p) => { const v = r.at(p.at); return v === null || v !== v ? heard.at(p.at) : v; });
        return { value, score: down(45, 65), say: (v) => (v < 35 ? 'hardly any road noise' : `${Math.round(v)} dB(A) of road noise`) };
    },
    sun(here, w, points) {
        // From spring to autumn: the day when day and night are as long, from 9 to 17.
        const suns = sunsOf(here, here.sky.lat >= 0 ? '2027-03-21' : '2027-09-23', 9, 17).filter((s) => s.alt > 3), value = points.map((p) => suns.reduce((n, s) => n + sunOn(here, s, p.x, p.y), 0));
        return { value, score: (v) => clamp(v / 7), say: (v) => (v < 0.6 ? 'hardly any sun in March' : `${counted(v, 'hour')} of sun on a day in March`) };
    },
    shade(here, w, points) {
        const suns = sunsOf(here, here.sky.lat >= 0 ? '2027-07-21' : '2027-01-21', 12, 17), value = points.map((p) => 1 - suns.reduce((n, s) => n + sunOn(here, s, p.x, p.y), 0) / suns.length);
        return { value, score: (v) => clamp(v / 0.7), say: (v) => (v < 0.05 ? 'no shade on a summer afternoon' : `shade for ${share(v)} of a summer afternoon`) };
    },
    level(here, w, points) {
        const across = Math.max(20, here.fine);
        return { value: points.map((p) => here.surface.steep(p.x, p.y, across)), score: down(0.02, 0.1), say: (v) => (v < 0.015 ? 'level ground' : `a slope of ${Math.round(v * 100)}%`) };
    },
    dry(here, w, points) {
        if (!here.heights) throw new RangeError('place: whether it is dry is told by heights; give the place a raster of them');
        const wet = here.rained || (here.rained = here.water()), { streams } = wet;
        const value = points.map((p) => {
            const deep = wet.depthAt(p.x, p.y);
            if (deep > 0.05) return -deep;
            const [hit] = streams.length ? bro.geo.nearest(streams, p.at, { count: 1, within: 40 }) : [];
            return hit ? hit.distance : 40;
        });
        return { value, score: (v) => (v < 0 ? 0 : clamp(v / 20)), say: (v) => (v < 0 ? `water ${(-v).toFixed(1)} m deep after heavy rain` : v < 20 ? `the path of rainwater ${far(v)} away` : 'dry after heavy rain') };
    },
    homes(here, w, points) {
        const value = points.map((p) => { const found = here.ways.search([p.on], onFoot(), { limit: WALK * 60 }); return here.homes.reduce((n, h) => n + (h.on && here.ways.valueAt(found, h.on).value <= WALK * 60 ? h.homes : 0), 0); }), most = Math.max(1, ...value);
        return { value, score: (v) => v / most, say: (v) => `${counted(v, 'home')} within ${WALK} minutes on foot` };
    },
    near(here, w, points) {
        const things = here.of(w.of), { one } = KINDS[w.of], found = things.length ? toNearest(here, things, onFoot()) : null, whose = [];
        const value = points.map((p) => { const n = found ? nearestTo(here, found, p.on) : { seconds: Infinity, thing: null }; whose.push(n.thing); return n.seconds + p.on.metres * 0.72; });
        // Half of the time is as good as at the door; beyond it, it is soon too far.
        return { value, score: (v) => clamp(v <= w.minutes * 60 ? 1 - 0.3 * clamp(v / (w.minutes * 60) * 2 - 1) : 0.49 - (v / (w.minutes * 60) - 1)), say: (v, i) => (v === Infinity ? `no way to ${one}` : `${whose[i] && whose[i].name || one} ${minutes(v)} away`) };
    },
    away(here, w, points) {
        const things = w.of === 'road' ? [] : here.of(w.of), one = w.of === 'road' ? 'a main road' : KINDS[w.of].one;
        const value = points.map((p) => {
            if (w.of !== 'road') return Math.min(Infinity, ...things.map((t) => Math.max(0, Math.hypot(t.x - p.x, t.y - p.y) - Math.sqrt(t.area) / 2)));
            const s = here.ways.near(p.x, p.y, { within: Math.max(300, w.metres), which: (q) => q.cars && q.traffic >= MAIN });
            return s ? s.metres : Infinity;
        });
        return { value, score: (v) => clamp(v / w.metres), say: (v) => (v === Infinity || v > 3 * w.metres ? `far from ${one}` : `${one} ${v < 5 ? 'right there' : `${far(v)} away`}`) };
    },
    wheels(here, w, points) {
        const main = largest(here.ways, (s) => s.wheels.grade !== 'no'), grade = { easy: 1, hard: 0.55, no: 0 };
        const value = points.map((p) => (main.has(p.on.piece.a) ? grade[p.on.piece.wheels.grade] : 0));
        return { value, score: (v) => v, say: (v) => (v === 1 ? 'reached with ease in a wheelchair' : v ? 'hard to reach in a wheelchair' : 'not reached in a wheelchair') };
    },
    busy(here, w, points) {
        const { passing } = errands(here), value = points.map((p) => passing[p.on.piece.i] / (1 + p.on.metres / 30)), most = Math.max(1, ...value);
        return { value, score: (v) => Math.sqrt(v / most), say: (v, i) => { const n = passing[points[i].on.piece.i]; return n ? `${counted(n, 'daily walk')} from homes passing ${far(points[i].on.metres)} away` : 'hardly anybody passing'; } };
    },
    view(here, w, points) {
        // How far one sees over the ground, on the average of all sides, up to 500 m.
        const { surface } = here, value = points.map((p) => {
            const z = surface.height(p.x, p.y) + 1.7;
            let sum = 0;
            for (let a = 0; a < 24; a++) {
                const dx = Math.sin(a * Math.PI / 12), dy = Math.cos(a * Math.PI / 12);
                let d = 4;
                for (; d < 500; d += surface.cell * 1.5) {
                    const x = p.x + dx * d, y = p.y + dy * d;
                    if (!surface.within(x, y)) break;
                    const i = surface.at(x, y);
                    if (surface.ground[i] + surface.walls[i] > z || surface.crowns[i] && surface.ground[i] + surface.crowns[i] > z && z - surface.ground[i] > 2.5) break;
                }
                sum += Math.min(d, 500);
            }
            return sum / 24;
        }), most = Math.max(100, ...value);
        return { value, score: (v) => v / most, say: (v) => `a view of ${far(v)} on the average` };
    },
};
