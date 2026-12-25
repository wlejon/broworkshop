// scene.js — a picture from a sentence alone: who is in it, what they do, where and at what hour are read from its words;
// what it does not say is settled as a painter would, tried as a plan, and painted.
//
//   const it = paintingOf('An old man mends a net by the harbour at dusk, a child watches');
//   console.log(it.brief, it.unread, it.said);           // the answers it gave to commission.js, words it did not know, what is wrong
//   const p = await createPainting(it.sheet);   it.paint(p);   looker(p, { plan: it.plan() });
//
// It knows the places of places.js, the hours of HOURS, the people of KINDS and what posture.js knows them to do.
import { commission, tryPlan } from '/lib/paint/commission.js';
import { createPlan } from '/lib/paint/plan.js';
import { underpaint } from '/lib/paint/passage.js';
import { between } from '/lib/paint/palette.js';
import { boxOf } from '/lib/paint/painting.js';
import { HOURS, PLACES, tinted } from '/lib/paint/places.js';
import { gate, mending } from '/lib/paint/furniture.js';
import { postureOf } from '/lib/paint/posture.js';
import { gather, paintGroup } from '/lib/paint/group.js';

/** People by the word for them: age, what they wear, their hair. */
export const KINDS = {
    man: { age: 43, wear: ['shirt', 'trousers'], hair: 'short' }, woman: { age: 35, wear: ['jumper', 'skirt'], hair: 'bun' },
    boy: { age: 10, wear: ['t-shirt', 'shorts'], hair: 'short' }, girl: { age: 10, wear: ['dress'], hair: 'braid' }, child: { age: 7, wear: ['jumper', 'trousers'], hair: 'bob' },
    mother: { age: 34, wear: ['jacket', 'skirt'], hair: 'low bun' }, father: { age: 38, wear: ['jacket', 'trousers'], hair: 'short', beard: 0.3 },
    grandmother: { age: 74, wear: ['jumper', 'skirt'], hair: 'bun' }, grandfather: { age: 76, wear: ['jacket', 'trousers', 'cap'], hair: 'receding' },
    farmer: { age: 56, wear: ['shirt', 'trousers', 'cap'], hair: 'short' }, fisherman: { age: 60, wear: ['jumper', 'trousers', 'cap'], hair: 'short', beard: 0.5 }, baker: { age: 50, wear: ['shirt', 'trousers', 'apron'], hair: 'short' },
    friend: { age: 30, wear: ['shirt', 'trousers'], hair: 'curls' }, neighbour: { age: 52, wear: ['jumper', 'trousers'], hair: 'bob' },
};
const MANY = { men: 'man', women: 'woman', children: 'child', fishermen: 'fisherman' }, COUNT = { two: 2, three: 3, four: 4, five: 5 };
const LIKE = 'old|young|little|small|tall|stout|tired|weary|sleepy|happy|cheerful|sad|lonely|proud|shy|cold|angry|thoughtful', AIR = 'sunny|windy|late|early|warm|cold|quiet|still|grey|bright|snowy|busy|long|summer|winter|autumn|spring|cafe|village|harbour';
const WHERE = [['harbour', 'harbou?r|quay|pier|port'], ['cafe', 'cafe|coffee house|inn'], ['kitchen', 'kitchen'], ['lane', 'lane|village|snow'], ['street', 'street|market|town|shops?'], ['fields', 'fields?|meadows?|hills?|countryside']];
const WHEN = [['night', 'night|midnight|moonlight'], ['night', 'lamp ?light|lamp|candle ?light|candle'], ['dusk', 'dusk|evening|sunset|twilight'], ['morning', 'morning|dawn|sunrise|breakfast'], ['noon', 'noon|midday'], ['afternoon', 'afternoon']];
const phrase = (words) => new RegExp(`\\b(?:(?:by|in|at|on|over|across|through|along|near|beside|under|during|before|from|down)\\s+)*(?:(?:the|a|an)\\s+)?(?:(?:${AIR})\\s+)*(?:${words})\\b(?:\\s+table)?`, 'g');
const PASSING = /\b(past|home|alone|together|towards?|them|him|each|other|quietly|slowly|to|for|some|about)\b/g;

/**
 * What a sentence says: { place, hour, lamplit, snow, wind, people: [{ noun, like, does, group }], assumed }. People who share a verb ('a
 * mother and a child walk') are of one `group`; `assumed` tells what was not said and was filled in.
 */
export function readScene(sentence) {
    const raw = ` ${sentence.toLowerCase().replace(/é/g, 'e').replace(/[^a-z,;. ]+/g, ' ').replace(/ +/g, ' ')} `, assumed = [], has = (words) => new RegExp(`\\b(?:${words})\\b`).test(raw);
    const snow = has('snow|snowy'), wind = has('wind|windy'), lamplit = has('lamp ?light|lamp|candle ?light|candle'), place = WHERE.find(([, words]) => has(words))?.[0] ?? (assumed.push('the place: a street'), 'street'), hour = WHEN.find(([, words]) => has(words))?.[0] ?? (assumed.push('the hour: afternoon'), 'afternoon');
    let left = raw;
    for (const [, words] of [...WHERE, ...WHEN]) left = left.replace(phrase(words), ' ');
    const nouns = [...Object.keys(MANY), ...Object.keys(KINDS).map((k) => `${k}s?`)].join('|'), found = [...left.matchAll(new RegExp(`\\b(?:(a|an|one|the|his|her|their|two|three|four|five)\\s+)?((?:(?:${LIKE})\\s+)*)(${nouns})\\b`, 'g'))];
    if (!found.length) throw new Error(`nobody is in '${sentence}'; there can be ${Object.keys(KINDS).join(', ')}`);
    const does = found.map((m, i) => left.slice(m.index + m[0].length, found[i + 1]?.index ?? left.length).replace(/[.,;]|\b(and|while|as|when)\b/g, ' ').replace(PASSING, ' ').replace(/ +/g, ' ').trim());
    const people = [];
    for (let i = found.length - 1, group = i; i >= 0; i--) {
        // (With nothing said of them before the next is named, they do what the next does.)
        if (does[i] || i === found.length - 1) group = i; else does[i] = does[i + 1];
        const [, count, like, word] = found[i], noun = MANY[word] ?? (KINDS[word] ? word : word.slice(0, -1)), n = COUNT[count] ?? (noun === word ? 1 : 2);
        people.unshift(...Array.from({ length: n }, () => ({ noun, like: like.trim(), does: does[i] || 'stands', group })));
    }
    return { place, hour, lamplit, snow, wind, people, assumed };
}

const CLOTH = ['#a8443a', '#3f6f8a', '#c49a3e', '#5f7a5c', '#8a5a7c', '#d8cdb4', '#b0663c', '#47566b'], LOW = ['#4a4658', '#5a4c3c', '#3e4a52', '#6a5a48'], SKIN = ['#cf9c7e', '#8d5c3e', '#d5a688', '#b57c58', '#c48e6c'], HAIR = ['#5b3322', '#2b1e1a', '#8f5c30', '#4a332a', '#6d4a30'];
const HELD = { cup: '#ece4d2', glass: '#c8d6d4', pen: '#2f3440', stick: '#6b4a30', broom: '#a0763f', handle: '#8a6240', iron: '#5a5f68', spoon: '#a0763f', book: '#7a3530', page: '#ece4d2', bag: '#6b4a30', basket: '#a9793f', umbrella: '#7a3540', stem: '#5f7a4c', flower: '#d0564a' };

/** Fine crossing lines over a thing of a solid, bent by its form: a net, a coarse weave. */
export function mesh(p, s, name, paint, { gap = 9, size = 1.4, ...o } = {}) {
    const all = s.outlines(name).flat();
    if (!all.length) return null;
    const [x0, y0, w, h] = boxOf(all), far = Math.hypot(w, h) / 2, mid = [x0 + w / 2, y0 + h / 2];
    return p.passage('mesh', () => {
        for (const a of [0.7, -0.75]) for (let k = -far; k < far; k += gap) {
            let run = [];
            const put = () => { if (run.length > 2) p.brush(run, paint, { medium: 'pen', brush: 'nib', ...o, size, manner: 'draw evenly' }); run = []; };
            for (let t = -far; t < far; t += 5) {
                const x = mid[0] + Math.cos(a) * t - Math.sin(a) * k, y = mid[1] + Math.sin(a) * t + Math.cos(a) * k, d = s.depth(x, y) ?? 0, u = x - Math.sin(a) * d * 0.12, v = y + Math.cos(a) * d * 0.12;
                if (s.on(u, v) === name) run.push([u, v]); else put();
            }
            put();
        }
    });
}

/** Everyone put in their place, in gather()'s own words, with the things they need and the colours of it all. */
function placed(said, at, seed) {
    const list = [], looks = {}, hands = [], unread = new Set(), marks = [], free = [...at.spots], seats = [...(at.table?.seats ?? [])], towards = ([x, z], [u, v]) => Math.atan2(u - x, z - v) * 0.7;
    const cold = said.snow, crowd = said.people.map((q, i) => ({ ...q, i, called: `${q.noun}${i + 1}` })), strolls = (q) => /\b(walk|stroll|run|hurr)/.test(q.does), mates = (q) => crowd.filter((r) => r.group === q.group);
    // Two who walk together walk side by side; all others stand where the place has room, or sit at its table.
    const where = crowd.map((q) => {
        const pair = strolls(q) && !/\brun/.test(q.does) && mates(q).length === 2 ? mates(q).indexOf(q) : -1;
        if (pair >= 0) { if (pair === 0) free.splice(0, 1); return { at: at.walk[pair], face: pair ? -0.12 : 0.1 }; }
        if (seats.length && !strolls(q) && /\b(sit|talk|chat|read|eat|drink|writ|sew|knit|wait)/.test(q.does)) { const [x, z, face] = seats.shift(); return { at: [x, z], face, table: true }; }
        return { at: free.shift() ?? [2.2 + 0.8 * chanceOf(q.i), 6.6] };
    });
    crowd.forEach((q, i) => {
        const base = KINDS[q.noun], old = /\bold\b/.test(q.like), man = ['man', 'father', 'grandfather', 'farmer', 'fisherman', 'baker', 'boy'].includes(q.noun) || (['friend', 'neighbour'].includes(q.noun) && i % 2 === 1), child = base.age < 14, age = old ? Math.max(76, base.age) : /\byoung\b/.test(q.like) && !child ? 22 : base.age + (child ? (i * 2) % 5 - 1 : 0), grey = age > 68;
        const spot = where[i], x = spot.at[0], one = ['friend', 'neighbour'].includes(q.noun) && !man, thing = /\b(net|sail|shirt|cloth|dress|jumper)s?\b/.exec(q.does)?.[1], leans = /\bgate|\bfence/.test(q.does), plain = q.does.replace(/\b((net|sail|shirt|cloth|dress|jumper)s?|stand(s|ing)?)\b/g, ' ').replace(spot.table ? /\bsit(s|ting)?\b/g : /$^/, ' ');
        const say = `standing ${old && !strolls(q) ? '' : q.like.replace(/\b(old|young|little|small|tall|stout)\b/g, '')} ${spot.table ? 'sitting' : ''} ${plain}`, posture = postureOf(say);
        for (const w of posture.unread) unread.add(w);
        // Whom they look at: who watches, the first; who talks, the one they talk with. Everyone else minds what they do.
        const other = mates(q).find((r) => r !== q) ?? crowd.find((r) => r !== q), looksAt = /\bwatch|\blook/.test(q.does) ? (i ? crowd[0] : other) : /\b(talk|chat|speak|wav|listen)/.test(q.does) ? other : null;
        const face = spot.face ?? (leans ? (x > 0 ? -0.35 : 0.35) : looksAt ? towards(spot.at, where[looksAt.i].at) : /\brun/.test(q.does) ? 0.85 + 0.12 * (i % 3) : strolls(q) ? (x > 0 ? -1.05 : 1.05) : x > 0 ? -0.45 : 0.5), set = spot.table ? 'table' : `with ${q.called}`;
        const main = CLOTH[(seed + i * 3) % CLOTH.length], wear = cold ? ['coat', 'trousers', i % 2 ? 'scarf' : 'woolly hat', ...(i % 2 ? ['woolly hat'] : ['scarf'])] : old && man ? ['jacket', 'trousers', 'cap'] : one ? ['jumper', 'skirt'] : base.wear;
        const hair = cold ? (man ? 'short' : 'bob') : old && man ? 'receding' : one ? 'bob' : base.hair;
        list.push({ called: q.called, age, at: spot.at, face, set, say, wear, feet: cold ? 'boot' : 'shoe', stout: /\bstout\b/.test(q.like) ? 1.15 : 1, head: { hair, ...(base.beard ? { beard: base.beard } : {}), part: i % 2 ? -0.4 : 0.4, nose: 0.96 + 0.1 * chanceOf(i + seed), jaw: man && !child ? 1.05 : 0.97 }, ...(looksAt ? { looks: looksAt.called } : {}) });
        looks[q.called] = { ...HELD, skin: SKIN[(seed + i * 2) % SKIN.length], hair: grey ? '#c6c1b6' : HAIR[(seed + i * 3) % HAIR.length], shoe: '#33282a', apron: '#e2d9c4' };
        wear.forEach((w, k) => { const n = w.split(' ').pop(); looks[q.called][n] = k === 0 ? main : n === 'apron' ? '#e2d9c4' : n === 'trousers' || n === 'skirt' || n === 'shorts' ? LOW[(seed + i) % LOW.length] : n === 'scarf' ? CLOTH[(seed + i * 3 + 5) % CLOTH.length] : CLOTH[(seed + i * 3 + 3) % CLOTH.length]; });
        q.main = wear[0].split(' ').pop();
        const add = (called, make, more, at2 = spot.at) => { list.push({ called, thing: make, at: at2, face, set }); looks[called] = more; };
        if (posture.pose.seat) { const s = at.seat(); add(`seat${i + 1}`, s.make, s.looks); }
        if (/\b(mend|sew|knit)/.test(q.does)) { const net = thing === 'net'; add(`work${i + 1}`, mending({ name: 'net', much: net ? 1 : 0.55 }), { net: net ? '#8f9a86' : CLOTH[(seed + 4) % CLOTH.length] }); if (net) marks.push(`work${i + 1}`); }
        if (leans) add(`gate${i + 1}`, gate(), { gate: '#8a7a64' }, [x + Math.sin(face) * 0.5, spot.at[1] - Math.cos(face) * 0.5]);
        // A grown person and a child who walk together hold hands.
        const [a, b] = mates(q); if (q === a && b && mates(q).length === 2 && where[b.i].at === at.walk[1] && (KINDS[a.noun].age < 14) !== (KINDS[b.noun].age < 14)) hands.push([a.called, 'left', b.called, 'right']);
    });
    for (const { looks: own, ...thing } of at.things) { list.push(thing); looks[thing.called] = own; }
    return { list, looks, hands, unread: [...unread], marks, crowd };
}
const chanceOf = (n) => (Math.sin(n * 12.9898 + 4.1) * 43758.5453) % 1 * 0.5 + 0.5;

/**
 * A sentence as a painting: { title, sheet, brief, plan(), paint(p) } as those of apps/painting are, with `scene` (what was read), `unread` words,
 * `group`, and `said`, what gather() and tryPlan() find wrong. The first person named is looked at first: their clothes take the colour
 * that makes the plan read.
 */
export function paintingOf(sentence, { width = 1200, height = 840, seed = null } = {}) {
    const scene = readScene(sentence), n = seed ?? [...sentence].reduce((s, c) => (s * 7 + c.charCodeAt(0)) % 9973, 1), hour = HOURS[scene.hour], sheet = { width, height, surface: 'board', palette: ['ochre', 'vermilion', 'crimson', 'burntSienna', 'ultramarine', 'viridian', 'umber', 'white'] };
    const table = scene.people.filter((q) => /\b(sit|talk|chat|read|eat|drink|writ|sew|knit|wait)/.test(q.does)).length;
    const at = PLACES[scene.place]({ width, height, hour, wind: scene.wind, snow: scene.snow, ...(scene.lamplit ? { lamplit: true } : {}), laid: Math.max(1, Math.min(2, table)) }), air = { ...hour, ...at.hour }, tint = tinted(air), warm = at.warm ?? air.warm;
    const { list, looks, hands, unread, marks, crowd } = placed(scene, at, n), g = gather(at.cam, list, { light: at.light, hands, page: at.page, cells: 330 }), lead = crowd[0], underfoot = at.shapes.find(([name]) => ['quay', 'road', 'meadow', 'ground', 'floor'].includes(name));
    // Everything stands in the hour's own light.
    const inAir = () => Object.fromEntries(Object.entries(looks).map(([who, own]) => [who, Object.fromEntries(Object.entries(own).map(([k, c]) => [k, tint(c)]))]));
    const plan = () => {
        const out = createPlan(sheet);
        out.horizon(at.cam.horizon);
        for (const [name, outline, color, edges = 'hard'] of at.shapes) if (outline.length > 2) out.shape(name, outline, { color, edges });
        for (const q of [...crowd].sort((a, b) => g.who(b.called).at[1] - g.who(a.called).at[1])) { const o = g.outline(q.called, q.main), whole = o.length > 2 ? o : g.outline(q.called); if (whole.length > 2) out.shape(q.called, whole, { color: tint(looks[q.called][q.main]) }); }
        return out;
    };
    let best = null;
    for (const c of [looks[lead.called][lead.main], ...CLOTH]) { looks[lead.called][lead.main] = c; const t = tryPlan(plan(), { focus: lead.called }), rank = t.pulls.findIndex((q) => q.name === lead.called), pull = t.pulls[rank]?.pull ?? 0; if (!best || Number(t.reads) > Number(best.t.reads) || (t.reads === best.t.reads && pull > best.pull)) best = { c, t, pull }; if (t.reads) break; }
    looks[lead.called][lead.main] = best.c;
    const others = crowd.length - 1, brief = commission(sentence, {
        moment: `${lead.does}${others ? `, with ${others === 1 ? 'one other' : `${others} others`} by` : ', alone'}`, place: at.words, light: scene.lamplit || (at.table && hour.dark > 0.2) ? 'one lamp over the table, and dark away from it' : `${scene.hour}: from the ${at.light[0] < 0 ? 'left' : 'right'}, ${at.light[1] > -0.45 ? 'low, with long shadows' : 'high'}`,
        eye: `standing, ${at.cam.height} m up, some four metres away`, focus: lead.called, values: `${at.shapes[0][0]} and ${underfoot[0]} as they are, ${lead.called} set against them`, medium: 'gouache, which covers and keeps its shapes', leave: 'whatever the sentence does not name and the place does not need',
    });
    return {
        title: sentence, sheet, brief, scene, unread, group: g, plan, said: [...new Set([g.said, best.t.said])].join('\n'),
        paint(p) {
            const colours = inAir(), drawn = plan();
            underpaint(p, underfoot[2], { how: 'flat', medium: 'gouache' });
            drawn.sketch(p, { only: crowd.map((q) => q.called), paint: { umber: 0.8 }, press: 0.5, twice: false });
            at.back(p);
            p.use({ medium: 'gouache', brush: 'filbert', layer: 'people' });
            paintGroup(p, g, { looks: colours, dark: between(['#241c22', air.shade], 0.35), warm, much: air.much, seed: n % 97 });
            for (const m of marks) mesh(p, g.solids.find((q) => q.names.includes(m)).s, `net ${m}`, tint('#4d5a50'), { gap: Math.max(6, at.cam.size(4) * 0.04) });
            at.front?.(p);
        },
    };
}
