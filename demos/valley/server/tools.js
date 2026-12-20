// tools.js — what the keeper of the valley can do in it. Each takes plain
// words and answers in them. Making a thing is one call: all that could be
// wrong with it is looked for before it answers (world/trial.js), and what it
// looks like comes with the answer.
import { lacks } from "/app/server/meant.js";
import { shotsOf } from "/app/server/views.js";
import { hourOf, landAbout, skyOf } from "/app/server/situation.js";
import { KINDS, moduleOf, over, roomOf } from "/app/make/kinds.js";
import { placesOn } from "/app/make/bodies.js";
import { createActs, downFrom, passTo, placeFor, streamAt, wrongWithAct } from "/app/world/acts.js";
import { ROLES, WAYS, given, wrongWithDoes } from "/app/world/roles.js";
import { drivenAs } from "/app/world/ways.js";
import { arranged } from "/app/world/arrange.js";
import { minds as lives } from "/app/world/shop.js";
import { SPELLS } from "/app/world/spells.js";
import { errorResult, textResult } from "/lib/kit/agent.js";

const string = (description) => ({ type: 'string', description }), number = (description) => ({ type: 'number', description });

/** The most copies of a thing that are put there at once. */
const COPIES = 12;
/** How often a thing is tried for one wish before the keeper is reminded of the wish. */
const TRIES = 3;
/** How often it is refused before the keeper is told to do with less. */
const GIVES_UP = 4;

/** How high a hill may be, m, and still be raised under whoever asks for it. */
const STEEP = 15;

/** Line `line` of `text`, with the number before it. */
const cited = (text, line) => (line && text.split('\n')[line - 1] !== undefined ? `\nLine ${line} is: ${text.split('\n')[line - 1].trim().slice(0, 200)}` : '');

/**
 * The tools over the world of `host` (world/host.js). `land()` is the land as
 * it lies, `visitor()` who is there, `paint(shots)` resolves to their pictures
 * or null, `become(self)` has the visitor be, ride or go otherwise (self.js),
 * `onMade({ id, what, ok, says, ms, pictures })` is told of each change tried.
 * `drafts` holds what was last refused of each thing, { name, x, z, yaw, text }, for edit to mend.
 * `wish` is what is being seen to: { said, tries: how often each thing was tried for it }.
 * With a `shop` (world/shop.js), one of whose two worlds `host` is, what is written for the valley is tried in the
 * chamber first, and what is made in either is in the satchel; `progress` (progress.js) is told how far it is.
 */
export function keeperTools(host, { land, visitor, paint, become = () => {}, onMade = () => {}, drafts = new Map(), wish = { said: '', tries: new Map() }, shop = null, progress = null }) {
    const room = shop?.chamber === host ? 'chamber' : 'valley', parts = ({ name, text, kind, options, does }) => ({ name, text, kind, options, does });
    /** Said after a change too many to one thing, so that what was asked for is not lost over it. */
    const enough = (id) => { const n = wish.tries.get(id) ?? 0; return n < TRIES || !wish.said ? '' : `\nThat was try ${n} at the ${id}. The visitor is waiting, and said: "${wish.said}" If anything of that is not there yet, make it now; if all of it is, leave the ${id} as it is and end.`; };
    const images = (pictures) => pictures.map((image) => ({ type: 'image', image }));

    /** Try a thing as `put` has it, and let it in if all is well: the answer, with pictures. */
    async function make(id, put, alone = false, seen = true, minds = []) {
        const t0 = Date.now(), was = host.things[id], tell = (ok, says, pictures = []) => onMade({ id, what: was ? 'changed' : 'made', ok, says, ms: Date.now() - t0, pictures });
        // (What is refused is kept, so that a slip in it is mended and not the whole of it written again.)
        const keep = () => { drafts.set(id, { ...(was ?? {}), ...put }); return ` Your code is kept: mend it with edit, which changes what you have just written.${(wish.tries.get(id) ?? 0) >= GIVES_UP ? ` That was refused ${wish.tries.get(id)} times now: make it far simpler, of a ready-made kind if any will do, or end, and say what could not be done.` : ''}`; };
        let t, proven = null;
        wish.tries.set(id, (wish.tries.get(id) ?? 0) + 1);
        const whole = { ...(was ? parts(was) : {}), ...put }, item = was?.item ?? id, called = whole.name ?? id;
        /** What went wrong with it, told to its maker. */
        const refuse = (e, code) => {
            const where = e.thing === code && e.line ? `line ${e.line}: ` : '';
            tell(false, `${where}${e.message}`);
            progress?.step(called, { trial: 'refused, and mended' });
            return errorResult(`${was ? 'it was not changed' : 'it was not made'}, and the ${room} is as it was. ${where}${e.message}${e.thing === code ? cited(whole.text, e.line) : ''}${keep()}`);
        };
        /** A machine that is to be driven and was not said to be is (world/ways.js): whether that was so. */
        const driven = (recipe) => { const does = drivenAs(recipe, whole.does); if (does) whole.does = put.does = does; return Boolean(does); };
        // (In the chamber what is new stands clear of the rest, but for what is put in the water.)
        if (!was && seen && shop?.chamber === host && Number.isFinite(whole.x) && Number.isFinite(whole.z) && land().pastEdge(whole.x, whole.z) >= 1) Object.assign(put, shop.clearing(whole.x, whole.z));
        // (What is newly written is tried in the chamber, at length, and comes from there by way of the satchel.)
        const carried = shop?.valley === host && seen;
        if (carried && whole.text !== was?.text && whole.text !== shop.item(item)?.text) {
            progress?.step(called, { trial: 'in the chamber' });
            try {
                const l = land(), test = () => shop.test(item, parts(whole), Number.isFinite(whole.x) && Number.isFinite(whole.z) && l.pastEdge(whole.x, whole.z) < 1);
                let c = await test();
                if (!c.wrong.length && driven(c.recipe)) { c.drop(); c = await test(); }
                if (c.wrong.length) { c.drop(); throw new Error(c.wrong.join('; ')); }
                await c.keep();
                await shop.keep(item, c.report);
                proven = c;
                progress?.step(called, { trial: 'passed', size: `${c.report.size?.join(' x ') ?? '-'} m`, triangles: (c.report.triangles ?? 0).toLocaleString('en'), satchel: 'in it' });
            } catch (e) { return refuse(e, item); }
        }
        const held = carried && shop.item(item), same = held && held.text === whole.text;
        /** It is sound, and only where it was to stand does it not do. */
        const unplaced = (why) => { keep(); tell(false, why); progress?.step(called, { stands: 'not where it was to be' }); return errorResult(`it is well made, and is in the satchel, but cannot stand there: ${why}. Put it elsewhere, with edit {id: '${id}', x, z}, or change it with edit.`); };
        try {
            const test = () => host.try({ thing: id, put: same ? { ...put, item, version: held.version } : put }, visitor()?.at ?? null, { brief: !seen || Boolean(proven && !lives(whole.text)) });
            t = await test();
            if (t && !t.report.notes.some((n) => n.wrong) && driven(t.recipe)) { t.drop(); t = await test(); }
        } catch (e) { return same && e.thing === id ? unplaced(e.message) : refuse(e, id); }
        const { recipe } = t, wrong = t.report.notes.filter((n) => n.wrong).map((n) => n.wrong);
        if (wrong.length) {
            t.drop();
            if (same) return unplaced(wrong.join('; '));
            tell(false, wrong.join('; '));
            return errorResult(`${was ? 'it was not changed' : 'it was not made'}, and the ${room} is as it was: ${wrong.join('; ')}.${keep()}`);
        }
        // (How it went is what both its trials say: the longer one's account of its days, and what is so of it where it stands.)
        const report = proven ? { ...t.report, told: proven.report.told, tale: proven.report.tale } : t.report;
        const notes = [...new Set([...(proven ? proven.report.notes.filter((n) => !n.site) : []), ...t.report.notes].filter((n) => n.note).map((n) => n.note))];
        await t.keep();
        drafts.delete(id);
        if (shop?.chamber === host) await shop.keep(id, report);
        const costs = { trial: 'passed', size: report.size ? `${report.size.join(' x ')} m` : 'none', triangles: (report.triangles ?? 0).toLocaleString('en'), satchel: 'in it' };
        if (seen) progress?.done(called, shop?.chamber === host ? costs : { stands: 'it stands there' });
        // (What was copied from it, or it from, is changed as it is.)
        const { name, text } = host.things[id], alive = /\bstep\s*\(/.test(text), alike = [], unlike = [];
        if (was && !alone && text !== was.text) for (const [other, o] of Object.entries(host.things)) {
            if (other === id || o.text !== was.text) continue;
            try { const c = await host.try({ thing: other, put: { text } }); if (c.report.notes.some((n) => n.wrong)) { c.drop(); throw new Error(c.report.notes.find((n) => n.wrong).wrong); } await c.keep(); alike.push(other); } catch (e) { unlike.push(`${other} could not be: ${e.message}`); }
        }
        const says = [`${name} (${id}) ${was ? 'is changed, and' : 'is'} in the ${room} now${shop?.chamber === host ? ', and in the satchel' : ''}${recipe.beast ? `, a living ${recipe.beast.upright ? 'figure' : 'animal'} ${report.size[1]} m high` : recipe.makes.length ? `: ${report.size.join(' x ')} m (own x, y, z), ${recipe.makes.length} pieces` : ', with no looks of its own'}.`];
        if (recipe.spots) says.push(`Others can be on it (world.ride) at: ${Object.keys(recipe.spots).join(', ')}.`);
        if (alike.length) says.push(`Changed as it is, having had the same code: ${alike.join(', ')}.`);
        if (unlike.length) says.push(`${unlike.join('; ')}.`);
        if (report.told.length) says.push(`On trial, ${report.told.join('. ')}.`);
        notes.push(...minds);
        // (Of what is newly written: whether it does what was asked of it.)
        if (seen && !was) notes.push(...lacks(wish.said, { id, does: host.things[id].does, text: host.things[id].text, recipe }));
        if (notes.length) says.push(`Mind: ${notes.join('; ')}.`);
        if (report.tale.length) says.push(`The tale of those days: ${report.tale.slice(-6).join(' ')}`);
        // (What is ready made is known to look well: nobody waits for pictures of it.)
        if (!seen) {
            const by = host.things[id].does?.pulled?.by;
            if (by && host.things[by]) says.push(`It is hitched behind ${by} and goes where that goes: it need not be placed.`);
            if (!minds.length) says.push('It is as it should be: no need to look at it or to move it.');
            tell(true, [...report.told, ...notes].join('. '));
            return textResult(says.join('\n'));
        }
        const shots = shotsOf(id, { land: land(), size: report.size, looks: report.looks, sky: host.world.sky, visitor: visitor(), alive: alive && report.looks.some((l) => l.when === 'midnight'), seen: recipe.makes.length > 0 || !!recipe.beast }), pictures = await paint(shots, host);
        if (pictures) says.push(`The pictures: ${shots.map((s, i) => `${i + 1}, ${s.says}`).join('; ')}.`);
        tell(true, report.told.join('. '), pictures ?? []);
        return { content: [{ type: 'text', text: says.join('\n') + enough(id) }, ...images(pictures ?? [])], details: {} };
    }

    const known = (id) => drafts.get(id) ?? host.things[id] ?? null;
    const none = (id) => errorResult(shop?.valley === host && shop.item(id) ? `${id} is in the satchel, and not in the valley yet: put {id: '${id}', x, z} puts it there as it was made` : `there is no ${id} in the valley; there are ${[...Object.keys(host.things), ...host.rules].join(', ')}`);
    const places = { x: number('where it stands'), z: number('where it stands'), yaw: number('how it is turned, radians; 0 faces south (+z)') };

    const act = createActs(host, { shop });
    /** `does` without the options that cannot be, which are as usual then; each told in `minds`. */
    function fitting(does, minds) {
        if (!does || typeof does !== 'object' || Array.isArray(does)) return does ?? undefined;
        return Object.fromEntries(Object.entries(does).map(([role, o]) => {
            const r = ROLES[role];
            if (!r || !o || typeof o !== 'object' || Array.isArray(o)) return [role, o === true ? {} : o === false ? null : o];
            return [role, Object.fromEntries(Object.entries(o).filter(([k, v]) => {
                if (v === null || v === undefined) return false;
                const want = r.has[k] ? r.has[k](v) : `nothing: ${role} has only ${Object.keys(r.has).join(', ')}`;
                if (want && !['by', 'on', 'way', 'what'].includes(k)) { minds.push(`${role}'s ${k} was left as usual, as it can be ${want}`); return false; }
                return true;
            }))];
        }));
    }
    /** What sits on a thing that has seats is in the next free one, unless it is said to be somewhere well off them all: as \`does\` is then. */
    function seated(does) {
        const { on, place, at } = does?.sits ?? {}, seats = on && host.recipes[on] ? Object.entries(placesOn(host.recipes[on])).filter(([name]) => /^seat/.test(name)) : [];
        if (!seats.length || place || (Array.isArray(at) && at.length === 3 && at.every(Number.isFinite) && seats.every(([, s]) => Math.hypot(s.at[0] - at[0], s.at[2] - at[2]) > 1))) return does;
        return { ...does, sits: { on, place: 'seat' } };
    }
    const round2 =(v) => Math.round(v * 100) / 100;
    /** Put a thing of `kind` there, or have the one there be otherwise. */
    async function put({ id, kind, name, x, z, yaw, options, does }) {
        if (!/^[a-z][\w-]{0,30}$/.test(id ?? '')) return errorResult('id must be one short word in lower case');
        if (host.rules.includes(id)) return errorResult(`${id} is one of the valley's own rules: change it with edit`);
        // (What is in the satchel is put there as it was made, and is then as anything else there.)
        if (!host.things[id] && !KINDS[kind] && shop?.valley === host && shop.item(id)) {
            try { await shop.place(id, { id, x, z, yaw }, visitor()); }
            catch (e) { return errorResult(`it was not put there: ${e.message}`); }
            const { name: called, x: px, z: pz } = host.things[id];
            if (options || does || name) return put({ id, name, options, does });
            return textResult(`${called} (${id}) was put in the valley from the satchel, at x ${px}, z ${pz}. It is as it should be: no need to look at it or to move it.`);
        }
        const was = host.things[id];
        // (A 'wagon', or a 'wagon-donkey', says what it is by its id.)
        if (!was && !kind) kind = [id, id.split('-').pop()].find((k) => KINDS[k]);
        if (!was && !kind) return errorResult(`there is no ${id} yet: say its kind, one of ${Object.keys(KINDS).join(', ')}; or make it`);
        if (kind && !KINDS[kind]) return errorResult(`there is no kind ${kind}; there are ${Object.keys(KINDS).join(', ')}. What is none of these is written with make`);
        const same = was && (!kind || kind === was.kind), of = kind ?? was.kind ?? null;
        if (options && !of) return errorResult(`${was.name} was written by hand and has no options: change its code with edit. Here you can only say what it does, its place and its name`);
        // (What it has to do with may come after it.)
        const minds = [], all = same ? over(was.options ?? {}, options) : options ?? {}, doing = given(same ? was.does : KINDS[of].does, fitting(seated(does), minds)), wrong = wrongWithDoes(doing, (other) => other !== id);
        const other = doing.pulled?.by ?? doing.sits?.on;
        if (other && !host.things[other]) {
            const like = Object.keys(host.things).filter((k) => k !== id && k.split('-').some((w) => other.split('-').includes(w)));
            minds.push(`there is no ${other} in the valley yet${like.length ? `, but there is ${like.slice(0, 5).join(', ')}: if one of these is meant, put this again with its id` : ''}; otherwise put ${other} there now, or this stands where it is`);
        }
        if (wrong) return errorResult(`it was not ${was ? 'changed' : 'put there'}: ${wrong}`);
        const at = was ?? placeFor(host, land(), visitor(), of, doing);
        let to = { x: round2(x ?? at.x), z: round2(z ?? at.z), yaw: round2(yaw ?? at.yaw) };
        if (!was && of && KINDS[of].wet) { const s = streamAt(land(), to.x, to.z); to = { x: round2(s.x), z: round2(s.z), yaw: round2(s.yaw) }; }
        // (What goes down a hill is turned down it, whatever way it was told.)
        else if (!was && of && KINDS[of].down) to.yaw = round2(downFrom(land(), to.x, to.z, all.long ?? KINDS[of].down, to.yaw, Object.values(host.world.things)));
        // (Nor does a ready-made thing stand in another there, though it may be close by it.)
        else if (!was && of && shop?.chamber === host && !doing.sits && !doing.pulled && !doing.runs) Object.assign(to, shop.clearing(to.x, to.z, Math.max(0.6, roomOf(of) / 2 - 1.4)));
        return make(id, { name: name ?? (same ? was.name : KINDS[of].name), ...(of ? { text: moduleOf(of, all), kind: of, options: all } : {}), does: doing, ...(was && x === undefined && z === undefined && yaw === undefined ? {} : to) }, true, false, minds);
    }
    /** What a role is and has, in a line. */
    const roleSays = Object.entries(ROLES).map(([role, { says, has }]) => `${role} {${Object.keys(has).join(', ')}}: ${says}`).join('; ');

    return [
        {
            name: 'put',
            description: 'Put a ready-made thing in the valley in a moment, or change one that is there: say only what is to be otherwise. Always use it where there is a kind for what is asked, rather than make. It also gives anything that is there, made by hand too, something to do.',
            parameters: { type: 'object', properties: { id: string('one short word for it, lower case; that of a thing that is there changes it, that of one in the satchel puts it there'), kind: { type: 'string', enum: Object.keys(KINDS), description: 'needed for a new one' }, name: string('what a person would call it'), x: number('left out, where the visitor looks'), z: number('where it stands'), yaw: number('left out, it is turned to the visitor'), options: { type: 'object', description: "what is to be otherwise than usual, as the kit's maker of that kind takes it: {tint: [r,g,b], high: 2}" }, does: { type: 'object', description: `what it does, { role: {options} }, all options may be left out; null takes a role away. Most kinds have what suits them. ${roleSays}` } }, required: ['id'] },
            execute: async (_, a) => put(a),
        },
        {
            name: 'player',
            description: 'Have the visitor themselves be something, ride or drive something, go faster, fly, or be elsewhere. They steer it with the keys they walk with, and see with its eyes.',
            parameters: { type: 'object', properties: { as: string("what they become: the id of any thing that is there, or a kind, which is then made for it; 'self' makes them themselves again"), on: string('or the id of any thing that is there, which they get on and drive as it is, no put needed; what draws it goes with it'), seat: string('which place on it'), how: { type: 'string', enum: [...WAYS, 'ride'], description: "how they go, if otherwise than usual for it: 'fly' lets anyone fly, themselves too; 'ride' has them carried where it goes by itself" }, speed: number('m/s'), run: number('m/s with shift'), eye: number('how high their eyes are, m: 1.6 a person, 0.1 a mouse, 20 a giant'), x: number('only if they want to be elsewhere'), z: number('only if they want to be elsewhere') } },
            async execute(_, { as, on, seat, how, speed, run, eye, x, z }) {
                let made = null;
                const own = as === 'self' || as === 'visitor';
                if (as && !own && !host.things[as]) {
                    if (!KINDS[as]) return errorResult(`there is no ${as} in the valley, nor a kind of that name. Put or make it first, then have them be it`);
                    const v = visitor(), id = as.replace(/\W/g, '-');
                    if (!host.things[id]) { made = await put({ id, kind: as, ...(v?.at && !KINDS[as].wet ? { x: v.at[0], z: v.at[1], yaw: Math.PI - v.yaw } : {}) }); if (made.isError) return made; }
                    as = id;
                }
                if (on && !host.things[on]) return none(on);
                if (how !== undefined && ![...WAYS, 'ride'].includes(how)) return errorResult(`how must be one of ${[...WAYS, 'ride'].join(', ')}`);
                // (Only on another place than the driver's are they carried: the keys are never left with nothing to do unasked.)
                if (how === 'ride' && (!seat || seat === (host.things[on]?.does?.drives?.seat ?? 'driver'))) how = undefined;
                for (const [k, v, least, most] of [['speed', speed, 0.1, 100], ['run', run, 0.1, 100], ['eye', eye, 0.02, 60], ['x', x, -500, 500], ['z', z, -500, 500]]) if (v !== undefined && !(Number.isFinite(v) && v >= least && v <= most)) return errorResult(`${k} must be a number from ${least} to ${most}`);
                const self = { ...(as ? { as: own ? null : as, on: null, seat: null, how: null, speed: null, run: null, eye: null } : on ? { as: null, on, seat: null, how: null, speed: null, run: null, eye: null } : {}), ...(seat ? { seat } : {}), ...(how ? { how } : {}), ...(speed ? { speed, run: run ?? 2.5 * speed } : {}), ...(run ? { run } : {}), ...(eye ? { eye } : {}), ...(x !== undefined && z !== undefined ? { at: [x, z] } : {}) };
                // (Told a place close by with what they are to be, it is only where that is: they are not carried about for it.)
                const v = visitor()?.at;
                if (self.at && (as || on) && v && Math.hypot(v[0] - x, v[1] - z) < 25) delete self.at;
                if (!Object.keys(self).length) return errorResult('say what they are to be, or be on, or how they are to go');
                become(self);
                const flies = (how ?? host.things[as ?? on]?.does?.drives?.how) === 'fly';
                return textResult(`${own ? 'They are themselves again.' : as ? `They are ${host.things[as].name} now, and see with its eyes.` : on ? `They are on ${host.things[on].name} now${how === 'ride' ? ', and are carried where it goes' : ', and drive it'}.` : 'So it is.'} W, A, S and D go where they look, shift is faster${flies ? ', space rises and X sinks' : ''}; C shows them from behind${as || on ? '; E ends it' : ''}.`);
            },
        },
        {
            name: 'make',
            description: 'Write a thing for the valley that there is no kind for, or make one there anew from its first line. It is tried first; you are told how it went and shown pictures.',
            parameters: { type: 'object', properties: { id: string('one short word for it, lower case; that of a thing that is there replaces it'), name: string('what a person would call it, like "the stone bridge"'), ...places, code: string('the whole module, JavaScript') }, required: ['id', 'name', 'x', 'z', 'code'] },
            async execute(_, { id, name, x, z, yaw = 0, code }) {
                if (!/^[a-z][\w-]{0,30}$/.test(id)) return errorResult('id must be one short word in lower case');
                if (host.rules.includes(id)) return errorResult(`${id} is one of the valley's own rules: change it with edit`);
                return make(id, { name, x, z, yaw, text: code, kind: undefined, options: undefined, does: undefined });
            },
        },
        {
            name: 'copy',
            description: 'Put more of a thing that is there at other places: the same code, each with chances (kit.chance, world.chance) and an id of its own. For a row, a ring, a grove or a flock: make the first, look at it, then copy it. To set out things that are there already: arrange.',
            parameters: { type: 'object', properties: { id: string('the thing'), places: { type: 'array', description: `where each is to stand, ${COPIES} at most`, items: { type: 'object', properties: places, required: ['x', 'z'] } } }, required: ['id', 'places'] },
            async execute(_, { id, places: at }) {
                const thing = host.things[id], ids = [], notes = [];
                if (!thing) return drafts.has(id) ? errorResult(`${id} is not there yet: what you wrote of it was refused. Mend it first`) : none(id);
                if (!Array.isArray(at) || !at.length || at.length > COPIES || !at.every((p) => Number.isFinite(p?.x) && Number.isFinite(p?.z))) return errorResult(`places must be 1 to ${COPIES} of { x, z, yaw }, in numbers`);
                const stem = id.replace(/\d+$/, ''), put = ({ x, z, yaw = thing.yaw }) => ({ name: thing.name, text: thing.text, kind: thing.kind, options: thing.options, does: thing.does, x, z, yaw }), all = {}, began = Date.now();
                // (The thing was tried, and so its copies are put there together, at once. Where that cannot be, each is tried by itself, to tell which.)
                for (const to of at) { let n = 2; while (host.things[`${stem}${n}`] || all[`${stem}${n}`]) n++; all[`${stem}${n}`] = put(to); }
                const l = land(), wet = KINDS[thing.kind]?.wet || l.pastEdge(thing.x, thing.z) < 0, drowned = wet ? [] : Object.entries(all).filter(([, t]) => l.pastEdge(t.x, t.z) < 0).map(([own]) => own);
                if (at.length > 1 && !drowned.length) try {
                    await host.change({ things: all, says: `${at.length} more of ${thing.name} were put there` }, { known: true });
                    for (const own of Object.keys(all)) onMade({ id: own, what: 'copied', ok: true, says: '', ms: Date.now() - began, pictures: [] });
                    return textResult(`There now: ${Object.keys(all).join(', ')}. They are as ${id} is: no need to look at them.`);
                } catch { /* (told below, of the one it is) */ }
                for (const { x, z, yaw = thing.yaw } of at) {
                    let n = 2;
                    while (host.things[`${stem}${n}`]) n++;
                    const own = `${stem}${n}`, t0 = Date.now(), told = (ok, says) => onMade({ id: own, what: 'copied', ok, says, ms: Date.now() - t0, pictures: [] });
                    try {
                        const t = await host.try({ thing: own, put: put({ x, z, yaw }) }, null, { brief: true }), wrong = t.report.notes.filter((m) => m.wrong).map((m) => m.wrong);
                        if (wrong.length) { t.drop(); throw new Error(wrong.join('; ')); }
                        await t.keep();
                        ids.push(own);
                        for (const m of t.report.notes) notes.push(`${own}: ${m.note}`);
                        told(true, '');
                    } catch (e) { notes.push(`none was put at ${x}, ${z}: ${e.message}`); told(false, e.message); }
                }
                return (ids.length ? textResult : errorResult)(`${ids.length ? `There now: ${ids.join(', ')}.` : 'None was put there.'}${notes.length ? ` Mind: ${notes.join('; ')}.` : ''}`);
            },
        },
        {
            name: 'edit',
            description: 'Change a thing that is there (or one of the rules deer, grass, sky): replace a piece of its code, move it, turn it, or all of these. Best for small changes. Tried and shown as with make.',
            parameters: { type: 'object', properties: { id: string('the thing'), find: string('a piece of its code, exactly as it stands there, that occurs once'), replace: string('what to put in its place'), ...places, alone: { type: 'boolean', description: 'true: only this one. Otherwise a change of its code is made in all its copies too' } }, required: ['id'] },
            async execute(_, { id, find, replace, x, z, yaw, alone }) {
                const rule = host.rules.includes(id), thing = known(id);
                if (!rule && !thing) return none(id);
                const text = rule ? host.rule(id) : thing.text;
                let to = text;
                if (find !== undefined) {
                    const times = text.split(find).length - 1;
                    if (times !== 1) return errorResult(times ? `that piece occurs ${times} times in ${id}: give more of it, so that it is the only one` : `that piece is not in ${id} as you wrote it: read it, and copy it exactly`);
                    to = text.replace(find, () => replace ?? '');
                }
                if (!rule) return make(id, { ...(drafts.get(id) ?? {}), text: to, ...(to !== text ? { kind: undefined, options: undefined } : {}), ...(x !== undefined ? { x } : {}), ...(z !== undefined ? { z } : {}), ...(yaw !== undefined ? { yaw } : {}) }, alone === true);
                const t0 = Date.now(), tell = (ok, says) => onMade({ id, what: 'changed', ok, says, ms: Date.now() - t0, pictures: [] });
                try { await host.change({ rule: id, text: to }); tell(true, 'a rule'); return textResult(`The rule ${id} is changed. It held through a day and a week on trial.`); }
                catch (e) { tell(false, e.message); return errorResult(`the rule ${id} is as it was. ${e.line ? `Line ${e.line}: ` : ''}${e.message}${cited(to, e.line)}`); }
            },
        },
        {
            name: 'read',
            description: 'The code of a thing in the valley, or of one of its rules (deer, grass, sky).',
            parameters: { type: 'object', properties: { id: string('the thing') }, required: ['id'] },
            execute: async (_, { id }) => (host.rules.includes(id) ? textResult(host.rule(id)) : known(id) ? textResult(known(id).text) : none(id)),
        },
        {
            name: 'remove',
            description: 'Take things out of the valley: all that are to go, in one call.',
            parameters: { type: 'object', properties: { ids: { type: 'array', items: { type: 'string' }, description: 'their ids' } }, required: ['ids'] },
            async execute(_, { ids, id }) {
                const all = [...new Set([ids ?? id ?? []].flat().map(String))], there = all.filter((i) => host.things[i]), not = all.filter((i) => !known(i)), names = there.map((i) => host.things[i].name), t0 = Date.now();
                if (!all.length || not.length === all.length) return none(all[0] ?? '');
                for (const i of all) drafts.delete(i);
                if (there.length) await act({ do: 'remove', ids: there });
                for (const i of there) onMade({ id: i, what: 'removed', ok: true, says: '', ms: Date.now() - t0, pictures: [] });
                return textResult(`${there.length ? `Gone: ${names.join(', ')}.` : 'It was not there yet; what you wrote of it is gone.'}${not.length ? ` There was no ${not.join(', ')}.` : ''}`);
            },
        },
        {
            name: 'arrange',
            description: 'Set things that are there out together, in one call: in a ring, a row or a grid, each with room for itself. For tidying, sorting or setting out a fair, a camp, a market.',
            parameters: {
                type: 'object', properties: {
                    ids: { type: 'array', items: { type: 'string' }, description: 'their ids, in the order they are to stand' }, shape: { type: 'string', enum: ['ring', 'row', 'grid'] },
                    x: number('the middle; left out, the middle of where they are now'), z: number('the middle'), gap: number('metres between them; 1.5 left out'), radius: number('of a ring, if it is to be bigger than they need'),
                    facing: { type: 'string', enum: ['in', 'out', 'along', 'visitor'], description: "the way they face; a ring faces in, a row the visitor, if left out" },
                }, required: ['ids', 'shape'],
            },
            async execute(_, { ids, shape = 'ring', x, z, gap, radius, facing }) {
                const all = [...new Set([ids ?? []].flat().map(String))], not = all.filter((i) => !host.things[i]);
                // (What stands in the water stays there; what goes down a hill keeps the way it goes down.)
                const wets = all.filter((i) => host.things[i] && KINDS[host.things[i].kind]?.wet), there = all.filter((i) => host.things[i] && !wets.includes(i));
                if (!there.length) return wets.length ? errorResult(`${wets.join(', ')} stand in the water, and stay where they are`) : none(all[0] ?? '');
                const v = visitor(), seen = v?.at ? [v.at[0], v.at[1]] : null, way = v ? Math.atan2(-Math.cos(v.yaw ?? 0), -Math.sin(v.yaw ?? 0)) : 0;
                const items = there.map((id) => ({ id, x: host.things[id].x, z: host.things[id].z, room: host.world.things[id]?.wide ?? roomOf(host.things[id].kind) }));
                const to = arranged(items, { shape, x, z, gap, radius, yaw: way, facing: facing === 'visitor' || (!facing && shape !== 'ring') ? seen ?? undefined : facing });
                for (const i of there) if (KINDS[host.things[i].kind]?.down) delete to[i].yaw;
                const l = land(), wet = Object.entries(to).filter(([id, p]) => !KINDS[host.things[id].kind]?.wet && l.pastEdge(p.x, p.z) < 0).map(([id]) => id);
                if (wet.length) return errorResult(`none was moved: ${wet.join(', ')} would stand in the water there. Give a middle further from it, or a smaller gap`);
                const t0 = Date.now();
                await host.change({ things: to, says: `${there.length} things were set out in a ${shape}` }, { known: true });
                for (const i of there) onMade({ id: i, what: 'changed', ok: true, says: '', ms: Date.now() - t0, pictures: [] });
                return textResult(`Set out in a ${shape}: ${there.map((i) => `${i} at ${to[i].x}, ${to[i].z}`).join('; ')}.${wets.length ? ` ${wets.join(', ')} stand in the water, and stay where they are.` : ''}${not.length ? ` There was no ${not.join(', ')}.` : ''}`);
            },
        },
        {
            name: 'land',
            description: "Change the land itself. stream: have it width m wide, all along or only about z, or move it by m to the east there. hill: raise a hill or a mountain, rock, spurs, snow and all, at x, z, high m, its foot wide m from its middle; high 0 takes it away. Use it for every hill, mountain, river and lake: they are not things.",
            parameters: { type: 'object', properties: { what: { type: 'string', enum: ['stream', 'hill'] }, width: number('the stream, m from bank to bank, 1 to 18; it is 3 as it comes'), by: number('m to the east, -12 to 12'), x: number('the middle of the hill; left out, where the visitor points'), z: number('the middle of the hill, or about where the stream is to be otherwise; left out, all of the stream'), along: number('m each way of z'), high: number('m, up to 150: a knoll 5, a hill 15, a mountain 70'), wide: number('m, 1.5 times its height if left out') }, required: ['what'] },
            async execute(_, { what, ...a }) {
                const g = visitor()?.gaze;
                if (what === 'hill') {
                    a.high ??= 50;
                    // (Where they point is its foot, on their side: nobody is to stand under it.)
                    if (a.x === undefined || a.z === undefined) { const v = visitor(), [x, z] = v?.at ?? [0, 0], way = g ? Math.atan2(g[0] - x, g[2] - z) : Math.atan2(Math.sin(v?.yaw ?? 0), -Math.cos(v?.yaw ?? 0)), far = Math.max(g ? Math.hypot(g[0] - x, g[2] - z) : 0, (a.wide ?? Math.max(12, 1.5 * a.high)) + 8); a = { ...a, x: x + far * Math.sin(way), z: z + far * Math.cos(way) }; }
                    if (a.high > 0 && a.wide < 0.8 * a.high) a.wide = 0.8 * a.high;
                    // (A mountain put too near goes back, the way it was, till its foot is before them.)
                    const at = visitor()?.at, wide = a.wide ?? Math.max(12, 1.5 * a.high);
                    if (at && a.high > STEEP) {
                        const dx = a.x - at[0], dz = a.z - at[1], far = Math.hypot(dx, dz), clear = wide + 8;
                        if (far > 1 && far < clear) a = { ...a, x: at[0] + dx / far * clear, z: at[1] + dz / far * clear };
                    }
                }
                const own = Object.fromEntries(Object.entries({ do: what, ...a }).filter(([k, v]) => v !== null && v !== undefined && !(what === 'hill' ? ['width', 'by', 'along'] : ['x', 'high', 'wide']).includes(k))), t0 = Date.now();
                const wrong = wrongWithAct(own);
                if (wrong) return errorResult(wrong);
                try { await act(own); } catch (e) { return errorResult(`the land is as it was: ${e.message}`); }
                onMade({ id: what, what: 'changed', ok: true, says: '', ms: Date.now() - t0, pictures: [] });
                return textResult(what === 'hill' ? (a.high ? `It is there: the ground at x ${Math.round(a.x)}, z ${Math.round(a.z)} is ${Math.round(land().landAt(a.x, a.z))} m up. It is as it should be: no need to look at it.` : 'The hill is gone.') : `The stream is ${(2 * land().halfWidth(a.z ?? 0)).toFixed(1)} m wide${a.z === undefined ? ' all along' : ' there'} now. Bridges over it reach from bank to bank by themselves, unless they were given a length.`);
            },
        },
        {
            name: 'weather',
            description: 'Have the weather be as it is wanted, from now. Snow begins to lie within a minute, and lies over everything after two or three.',
            parameters: { type: 'object', properties: { fall: { type: 'string', enum: ['snow', 'rain', 'clear', 'natural'], description: 'natural: as the sky likes' }, hours: number('how long it lasts, hours of the valley, which are hours; 3 if not given') }, required: ['fall'] },
            async execute(_, { fall, hours = 3 }) {
                if (!['snow', 'rain', 'clear', 'natural'].includes(fall)) return errorResult('fall must be snow, rain, clear or natural');
                await host.weather(fall === 'natural' ? null : fall, Math.min(240, Math.max(0.1, hours)) * 3600);
                return textResult(`The sky has been told. Now: ${skyOf(host.world.sky)}.`);
            },
        },
        {
            name: 'cast',
            description: 'Cast a spell now, at a thing or a place: it is seen and heard at once, and harms nothing.',
            parameters: { type: 'object', properties: { spell: { type: 'string', enum: Object.keys(SPELLS) }, on: string('the thing it is cast at'), x: number('or the place; where they point if nothing is said'), z: number('its z'), color: { type: 'array', items: { type: 'number' }, description: '[r, g, b], each 0 to 1' }, size: number('how far it reaches, m'), power: number('0.1 to 4; 1 is usual'), lasts: number('s') }, required: ['spell'] },
            async execute(_, a) {
                const g = visitor()?.gaze, own = { do: 'cast', ...Object.fromEntries(Object.entries(a).filter(([, v]) => v !== null && v !== undefined)) };
                if (own.on === undefined && own.x === undefined && g) Object.assign(own, { x: g[0], z: g[2] });
                const wrong = wrongWithAct(own);
                if (wrong) return errorResult(wrong);
                try { await act(own); } catch (e) { return errorResult(`it was not cast: ${e.message}`); }
                onMade({ id: own.spell, what: 'cast', ok: true, says: '', ms: 0, pictures: [] });
                return textResult('It is cast, and they see it.');
            },
        },
        {
            name: 'pass_time',
            description: 'Let time go by in the valley at once, to an hour of the day (its next coming) or by so many hours.',
            parameters: { type: 'object', properties: { to_hour: number('0 to 24'), hours: number('or how many hours') } },
            async execute(_, { to_hour, hours }) {
                await passTo(host, { hour: to_hour, hours });
                return textResult(`It is ${hourOf(host.world.time)} now. The sky: ${skyOf(host.world.sky)}.`);
            },
        },
        {
            name: 'look',
            description: 'A picture of the valley as it is now: of a thing, or of a place, from some way off. And how the land lies there.',
            parameters: { type: 'object', properties: { id: string('a thing to look at'), x: number('or a place'), z: number('or a place'), from_x: number('where to stand; the visitor\'s own place if not given'), from_z: number('where to stand') } },
            async execute(_, { id, x, z, from_x, from_z }) {
                const me = id ? host.world.things[id] : null, l = land(), v = visitor()?.at;
                if (id && !me) return none(id);
                x = me?.x ?? x; z = me?.z ?? z;
                if (x === undefined || z === undefined) return errorResult('say what to look at: id, or x and z');
                const [ex, ez] = from_x !== undefined && from_z !== undefined ? [from_x, from_z] : v && Math.hypot(v[0] - x, v[1] - z) < 40 ? v : [x + 5, z + 7];
                const pictures = await paint([{ eye: [ex, Math.max(0, l.landAt(ex, ez)) + 1.6, ez], target: [x, (me?.y ?? Math.max(0, l.landAt(x, z))) + 0.7, z], fov: 55 }], host);
                return { content: [{ type: 'text', text: `${landAbout(l, x, z)}${me ? ` ${host.things[id].name} is at x ${me.x.toFixed(1)}, y ${me.y.toFixed(2)}, z ${me.z.toFixed(1)}${me.shown === false ? ', out of sight' : ''}.` : ''}${pictures ? ` The picture is from x ${ex.toFixed(1)}, z ${ez.toFixed(1)}, now.` : ''}` }, ...images(pictures ?? [])], details: {} };
            },
        },
    ];
}
