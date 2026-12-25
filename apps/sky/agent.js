// apps/sky/agent.js: the open page as `sky`, for whoever drives it from outside (bro-ctl eval, a test). A person sees each
// thing done. README.md lists the calls.

import { instant } from '/lib/sky/index.js';
import { placeIn, thingIn, understand } from './words.js';

export function agentOf({ desk, dome, tell, makeYear, picture, saveDial, saveYear, addComet, EXAMPLES, size }) {
    const place = (p) => { if (typeof p !== 'string') return p; const found = placeIn(p); if (!found) throw new Error(`"${p}" is not among the towns known here; give { lat, lon, zone, name }`); return found; };
    const thing = (what) => { if (typeof what !== 'string') return what; const found = thingIn(what, desk.t, desk.comets); if (!found) throw new Error(`Nothing here is called "${what}"`); return found; };
    return {
        examples: EXAMPLES,
        /** A sentence as a person says it: { text, items, answer, ... }; throws what is not understood. */
        say: (sentence) => tell(sentence),
        /** The answer to a question of time, the view left as it is. */
        ask: (question) => { const task = understand(question, desk); if (task.do !== 'when') throw new Error(`"${question}" is no question of when or where; sky.say does it`); return desk.answer(task.question).text; },
        /** Where, when and which way: { place, t (ms), az, alt, fov (degrees), red, picked, playing, rate }. */
        get state() { const { place: p, t, az, alt, fov, red, picked, playing, rate, birthday } = desk; return { place: p, t, az, alt, fov, red, picked, playing, rate, birthday }; },
        describe: () => desk.describe(),
        /** { place: 'Madrid' or { lat, lon, zone, name }, t: Date, ms or ISO text }. */
        goTo: ({ place: p, t } = {}) => { const to = p && place(p), at = t === undefined ? undefined : instant(t).ms; desk.keep(); desk.playing = false; if (to) desk.setPlace(to); if (at !== undefined) desk.setTime(at); return desk.describe(); },
        /** Looks at 'Mars', 'Orion', 'south', or { az, alt }; `fov` degrees across. */
        look: (what, { fov } = {}) => { if (what && what.az !== undefined) { desk.follow = null; desk.look({ fov, ...what }, true); return desk.describe(); } const said = desk.lookAt(thing(what), { fov, near: fov !== undefined, atOnce: true }); desk.land(); return said; },
        /** What the picture shows, the brightest first: [{ kind, name, x, y (pixels of the picture), magnitude }]. */
        visible: ({ width = size().w || 1000, height = size().h || 700 } = {}) => { const c = document.createElement('canvas'); c.width = width; c.height = height; dome.draw(c.getContext('2d'), width, height, desk.picture); desk.tell('look'); return dome.hits.filter((x) => x.x >= 0 && x.y >= 0 && x.x <= width && x.y <= height).map(({ kind, name, x, y, magnitude }) => ({ kind, name, x, y, magnitude })).sort((a, b) => a.magnitude - b.magnitude); },
        /** The night as lib/sky's tonight() has it: { text, items, sunset, darkFrom, ... }. */
        tonight: () => desk.makeNight(),
        /** The way of a planet or a comet between two moments; without a name it goes. */
        way: (what, from, to) => desk.setWay(what && ((x) => x.comet || x.body)(thing(what)), from === undefined ? undefined : instant(from).ms, to === undefined ? undefined : instant(to).ms),
        /** A comet by its line of the Minor Planet Center's elements; then way(name) knows it. */
        comet: (line) => addComet(line),
        /** The sundial: { kind: 'table' | 'wall' | 'leaning', facing, tilt, width, height (mm), time: 'zone' | 'sun' }; with a path it is saved. */
        dial: (change = {}, path) => { const said = desk.setDial(change); if (path) saveDial(path); return said; },
        /** The events of a year; with a path they are saved as .ics. */
        calendar: async (year, path) => { const { events } = await makeYear(year); if (path) saveYear(path); return events; },
        red: (on = true) => { desk.red = on; desk.tell('state'); }, show: (what) => { Object.assign(desk.show, what); desk.tell('state'); return desk.show; },
        play: (rate) => { if (rate) { desk.back = Math.sign(rate); desk.rate = Math.abs(rate); } desk.play(true); }, stop: () => desk.play(false), back: () => { desk.goBack(); return desk.describe(); },
        /** What is seen as .png ({ width, height }), or the whole sky as a chart to print, .svg. */
        view: (path, options) => { desk.land(); return picture(path, options); },
    };
}
