// tools.js — what the keeper of the valley can do in it. Each takes plain
// words and answers in them. Making a thing is one call: all that could be
// wrong with it is looked for before it answers (world/trial.js), and what it
// looks like comes with the answer.
import { shotsOf } from "/app/server/views.js";
import { hourOf, landAbout, skyOf } from "/app/server/situation.js";
import { errorResult, textResult } from "/lib/kit/agent.js";

const string = (description) => ({ type: 'string', description }), number = (description) => ({ type: 'number', description });

/** The most copies of a thing that are put there at once. */
const COPIES = 12;
/** How often a thing is tried for one wish before the keeper is reminded of the wish. */
const TRIES = 3;

/** Line `line` of `text`, with the number before it. */
const cited = (text, line) => (line && text.split('\n')[line - 1] !== undefined ? `\nLine ${line} is: ${text.split('\n')[line - 1].trim().slice(0, 200)}` : '');

/**
 * The tools over the world of `host` (world/host.js). `land()` is the land as
 * it lies, `visitor()` who is there, `paint(shots)` resolves to their pictures
 * or null, `onMade({ id, what, ok, says, ms, pictures })` is told of each change tried.
 * `drafts` holds what was last refused of each thing, { name, x, z, yaw, text }, for edit to mend.
 * `wish` is what is being seen to: { said, tries: how often each thing was tried for it }.
 */
export function keeperTools(host, { land, visitor, paint, onMade = () => {}, drafts = new Map(), wish = { said: '', tries: new Map() } }) {
    /** Said after a change too many to one thing, so that what was asked for is not lost over it. */
    const enough = (id) => { const n = wish.tries.get(id) ?? 0; return n < TRIES || !wish.said ? '' : `\nThat was try ${n} at the ${id}. The visitor is waiting, and said: "${wish.said}" If anything of that is not there yet, make it now; if all of it is, leave the ${id} as it is and end.`; };
    const images = (pictures) => pictures.map((image) => ({ type: 'image', image }));

    /** Try a thing as `put` has it, and let it in if all is well: the answer, with pictures. */
    async function make(id, put, alone = false) {
        const t0 = Date.now(), was = host.things[id], tell = (ok, says, pictures = []) => onMade({ id, what: was ? 'changed' : 'made', ok, says, ms: Date.now() - t0, pictures });
        // (What is refused is kept, so that a slip in it is mended and not the whole of it written again.)
        const keep = () => { drafts.set(id, { ...(was ?? {}), ...put }); return ' Your code is kept: mend it with edit, which changes what you have just written.'; };
        let t;
        wish.tries.set(id, (wish.tries.get(id) ?? 0) + 1);
        try { t = await host.try({ thing: id, put }, visitor()?.at ?? null); }
        catch (e) {
            const where = e.thing === id && e.line ? `line ${e.line}: ` : '';
            tell(false, `${where}${e.message}`);
            return errorResult(`${was ? 'it was not changed' : 'it was not made'}, and the valley is as it was. ${where}${e.message}${e.thing === id ? cited(put.text ?? was.text, e.line) : ''}${keep()}`);
        }
        const { report, recipe } = t, wrong = report.notes.filter((n) => n.wrong).map((n) => n.wrong), notes = report.notes.filter((n) => n.note).map((n) => n.note);
        if (wrong.length) {
            t.drop();
            tell(false, wrong.join('; '));
            return errorResult(`${was ? 'it was not changed' : 'it was not made'}, and the valley is as it was: ${wrong.join('; ')}.${keep()}`);
        }
        await t.keep();
        drafts.delete(id);
        // (What was copied from it, or it from, is changed as it is.)
        const { name, text } = host.things[id], alive = /\bstep\s*\(/.test(text), alike = [], unlike = [];
        if (was && !alone && text !== was.text) for (const [other, o] of Object.entries(host.things)) {
            if (other === id || o.text !== was.text) continue;
            try { const c = await host.try({ thing: other, put: { text } }); if (c.report.notes.some((n) => n.wrong)) { c.drop(); throw new Error(c.report.notes.find((n) => n.wrong).wrong); } await c.keep(); alike.push(other); } catch (e) { unlike.push(`${other} could not be: ${e.message}`); }
        }
        const says = [`${name} (${id}) ${was ? 'is changed, and' : 'is'} in the valley now${recipe.beast ? `, a living ${recipe.beast.upright ? 'figure' : 'animal'} ${report.size[1]} m high` : recipe.makes.length ? `: ${report.size.join(' x ')} m (own x, y, z), ${recipe.makes.length} pieces` : ', with no looks of its own'}.`];
        if (recipe.spots) says.push(`Others can be on it (world.ride) at: ${Object.keys(recipe.spots).join(', ')}.`);
        if (alike.length) says.push(`Changed as it is, having had the same code: ${alike.join(', ')}.`);
        if (unlike.length) says.push(`${unlike.join('; ')}.`);
        if (report.told.length) says.push(`On trial, ${report.told.join('. ')}.`);
        if (notes.length) says.push(`Mind: ${notes.join('; ')}.`);
        if (report.tale.length) says.push(`The tale of those days: ${report.tale.slice(-6).join(' ')}`);
        const shots = shotsOf(id, { land: land(), size: report.size, looks: report.looks, sky: host.world.sky, visitor: visitor(), alive, seen: recipe.makes.length > 0 || !!recipe.beast }), pictures = await paint(shots);
        if (pictures) says.push(`The pictures: ${shots.map((s, i) => `${i + 1}, ${s.says}`).join('; ')}.`);
        tell(true, report.told.join('. '), pictures ?? []);
        return { content: [{ type: 'text', text: says.join('\n') + enough(id) }, ...images(pictures ?? [])], details: {} };
    }

    const known = (id) => drafts.get(id) ?? host.things[id] ?? null;
    const none = (id) => errorResult(`there is no ${id} in the valley; there are ${[...Object.keys(host.things), ...host.rules].join(', ')}`);
    const places = { x: number('where it stands'), z: number('where it stands'), yaw: number('how it is turned, radians; 0 faces south (+z)') };

    return [
        {
            name: 'make',
            description: 'Make a thing in the valley, or make one there anew from its first line. It is tried first; you are told how it went and shown pictures.',
            parameters: { type: 'object', properties: { id: string('one short word for it, lower case; that of a thing that is there replaces it'), name: string('what a person would call it, like "the stone bridge"'), ...places, code: string('the whole module, JavaScript') }, required: ['id', 'name', 'x', 'z', 'code'] },
            async execute(_, { id, name, x, z, yaw = 0, code }) {
                if (!/^[a-z][\w-]{0,30}$/.test(id)) return errorResult('id must be one short word in lower case');
                if (host.rules.includes(id)) return errorResult(`${id} is one of the valley's own rules: change it with edit`);
                return make(id, { name, x, z, yaw, text: code });
            },
        },
        {
            name: 'copy',
            description: 'Put more of a thing that is there at other places: the same code, each with chances (kit.chance, world.chance) and an id of its own. For a row, a ring, a grove or a flock: make the first, look at it, then copy it.',
            parameters: { type: 'object', properties: { id: string('the thing'), places: { type: 'array', description: `where each is to stand, ${COPIES} at most`, items: { type: 'object', properties: places, required: ['x', 'z'] } } }, required: ['id', 'places'] },
            async execute(_, { id, places: at }) {
                const thing = host.things[id], ids = [], notes = [];
                if (!thing) return drafts.has(id) ? errorResult(`${id} is not there yet: what you wrote of it was refused. Mend it first`) : none(id);
                if (!Array.isArray(at) || !at.length || at.length > COPIES || !at.every((p) => Number.isFinite(p?.x) && Number.isFinite(p?.z))) return errorResult(`places must be 1 to ${COPIES} of { x, z, yaw }, in numbers`);
                const stem = id.replace(/\d+$/, '');
                for (const { x, z, yaw = thing.yaw } of at) {
                    let n = 2;
                    while (host.things[`${stem}${n}`]) n++;
                    const own = `${stem}${n}`, t0 = Date.now(), told = (ok, says) => onMade({ id: own, what: 'copied', ok, says, ms: Date.now() - t0, pictures: [] });
                    try {
                        const t = await host.try({ thing: own, put: { name: thing.name, text: thing.text, x, z, yaw } }), wrong = t.report.notes.filter((m) => m.wrong).map((m) => m.wrong);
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
                if (!rule) return make(id, { ...(drafts.get(id) ?? {}), text: to, ...(x !== undefined ? { x } : {}), ...(z !== undefined ? { z } : {}), ...(yaw !== undefined ? { yaw } : {}) }, alone === true);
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
            description: 'Take a thing out of the valley.',
            parameters: { type: 'object', properties: { id: string('the thing') }, required: ['id'] },
            async execute(_, { id }) {
                if (!known(id)) return none(id);
                const { name } = known(id);
                drafts.delete(id);
                if (!host.things[id]) return textResult(`${name} was not there yet; what you wrote of it is gone.`);
                await host.change({ thing: id, put: null });
                onMade({ id, what: 'removed', ok: true, says: '', ms: 0, pictures: [] });
                return textResult(`${name} is gone.`);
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
            name: 'pass_time',
            description: 'Let time go by in the valley at once, to an hour of the day (its next coming) or by so many hours.',
            parameters: { type: 'object', properties: { to_hour: number('0 to 24'), hours: number('or how many hours') } },
            async execute(_, { to_hour, hours }) {
                const now = host.world.time / 3600, by = to_hour !== undefined ? (((to_hour - now) % 24) + 24) % 24 : Math.min(24 * 60, Math.max(0, hours ?? 1));
                const to = host.world.time + by * 3600;
                // (The weather that was asked for lasts till then, and as long after as it was to.)
                const { asked } = host.world.sky;
                if (asked && asked.until > host.world.time) await host.weather(asked.fall, asked.until - host.world.time + by * 3600);
                host.skip(by * 3600);
                for (let i = 0; i < 100 && host.world.time < to - 1; i++) await new Promise((yes) => setTimeout(yes, 50));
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
                const pictures = await paint([{ eye: [ex, Math.max(0, l.landAt(ex, ez)) + 1.6, ez], target: [x, (me?.y ?? Math.max(0, l.landAt(x, z))) + 0.7, z], fov: 55 }]);
                return { content: [{ type: 'text', text: `${landAbout(l, x, z)}${me ? ` ${host.things[id].name} is at x ${me.x.toFixed(1)}, y ${me.y.toFixed(2)}, z ${me.z.toFixed(1)}${me.shown === false ? ', out of sight' : ''}.` : ''}${pictures ? ` The picture is from x ${ex.toFixed(1)}, z ${ez.toFixed(1)}, now.` : ''}` }, ...images(pictures ?? [])], details: {} };
            },
        },
    ];
}
