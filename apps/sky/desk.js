// apps/sky/desk.js: from where, when and which way one looks, what is laid over the sky, and what is said about it. The page shows it.

import { DAY, almanac, axis, clock, cometAt, compass, dateText, dayStart, eqToEcl, fromAngles, fromGalactic, observe, risings, solarEclipses, sundial, titled, toAngles, tonight, twilightAt, wallClock, wayAmong, when, zodiac } from '/lib/sky/index.js';
import { skyLight } from '/lib/sky/horizon.js';
import { starTitle } from '/lib/sky/stars.js';
import { bestOf } from './night.js';
import { townIn, understand, wallTo } from './words.js';

const { abs, max, min, round, exp, hypot } = Math;
/** How fast time runs: seconds of the sky to one of ours. 86400 goes by whole days, at the same hour. */
export const RATES = [1, 60, 600, 3600, 86400];
export const RATE_NAMES = { 1: 'as it is', 60: 'a minute a second', 600: '10 minutes a second', 3600: 'an hour a second', 86400: 'day by day' };
const PLANET = /\b(mercury|venus|mars|jupiter|saturn|uranus|neptune)\b/, turned = (a) => ((a + 540) % 360 + 360) % 360 - 180, upper = (s) => s[0].toUpperCase() + s.slice(1);
/** With a true minus, and none before a zero. */
export const magnitudeText = (m) => (round(m * 10) / 10 || 0).toFixed(1).replace('-', '\u2212');

export class Desk {
    /** `tell(what)` is called with 'look' (anything to be drawn), 'state' (place, day, choices), 'dial', 'way' or 'calendar'. */
    constructor(place, tell = () => {}) {
        Object.assign(this, { tell, place, t: Date.now(), az: 180, alt: 28, fov: 95, playing: false, rate: 600, back: 1, days: 0, red: false, birthday: null, picked: null, follow: null, comets: [], comet: null, way: null, night: null, calendar: null, trail: [], aim: null });
        this.show = { lines: true, names: true, milkyway: true, ecliptic: false, ground: true };
        this.dialOf = { kind: 'table', facing: 180, tilt: 60, width: 140, height: 140, time: 'zone' };
    }
    /** What the dome draws. */
    get picture() { return { place: this.place, t: this.t, az: this.az, alt: this.alt, fov: this.fov, red: this.red, show: this.show, picked: this.picked, way: this.way, comets: this.comet ? [this.comet] : [] }; }

    // ---- Where, when, which way ----

    /** Keeps how it was, for `goBack`. */
    keep() { const { place, t, az, alt, fov, picked, follow, way, comet } = this; this.trail.push({ place, t, az, alt, fov, picked, follow, way, comet }); if (this.trail.length > 60) this.trail.shift(); }
    goBack() { const last = this.trail.pop(); if (!last) throw new Error('There is nothing to go back to'); Object.assign(this, last, { playing: false, aim: null }); this.tell('state'); this.tell('way'); }
    setPlace(place) { if (!(abs(place.lat) <= 90 && abs(place.lon) <= 180)) throw new Error('A place lies between 90 south and 90 north, 180 west and 180 east'); this.place = place; this.night = null; this.calendar = null; this.job = null; if (this.way) this.way = { ...this.way, place }; this.tell('state'); this.tell('dial'); }
    setTime(t) { if (!(abs(t) < 8.6e15)) throw new Error('That is no moment'); this.t = t; this.hold(); this.tell('state'); }
    /** Turns by degrees; what was followed is let go. */
    turn(az, alt) { this.aim = null; this.follow = null; this.az = ((this.az + az) % 360 + 360) % 360; this.alt = max(0.3, min(90, this.alt + alt)); this.tell('look'); }
    zoom(factor) { if (this.aim) this.land(); this.fov = max(0.03, min(150, this.fov * factor)); this.tell('look'); }
    /** Looks somewhere, turning there within half a second; `at once` for pictures. */
    look({ az, alt, fov = this.fov }, atOnce = false) { this.aim = { from: { az: this.az, alt: this.alt, fov: this.fov }, to: { az: az ?? this.az, alt: max(0.3, min(90, alt)), fov: max(0.03, min(150, fov)) }, s: 0 }; if (atOnce) this.land(); this.tell('look'); }
    land() { if (this.aim) { Object.assign(this, this.aim.to); this.aim = null; } }
    /** A frame of `dt` seconds: time that runs, a turn that is under way. True when something moved. */
    go(dt) {
        const moved = this.playing || !!this.aim;
        if (this.playing) {
            if (this.rate === 86400) { this.days += dt * 6; const n = Math.floor(this.days); if (n) { this.days -= n; const c = wallClock(this.place, this.t), d = new Date(Date.UTC(c.year, c.month - 1, c.day + n * this.back)); this.t = wallTo(this.place, d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), c.hour + c.minute / 60 + c.second / 3600); } } else this.t += dt * 1000 * this.rate * this.back;
            this.hold();
        }
        if (this.aim) { const a = this.aim, { from, to } = a; a.s = min(1, a.s + dt / 0.55); const k = a.s * a.s * (3 - 2 * a.s); this.az = ((from.az + turned(to.az - from.az) * k) % 360 + 360) % 360; this.alt = from.alt + (to.alt - from.alt) * k; this.fov = from.fov * exp(Math.log(to.fov / from.fov) * k); if (a.s >= 1) this.land(); }
        return moved;
    }
    /** Keeps what is followed in the middle. */
    hold() { if (!this.follow || this.aim) return; const w = this.whereIs(this.follow); this.az = w.az; this.alt = max(0.3, w.alt); }
    play(on) { this.playing = on; this.tell('state'); }
    setRate(rate) { this.rate = rate; this.tell('state'); }

    // ---- Things ----

    /** The name of what `thingIn` found. */
    nameOf(thing) { return thing.body ? titled(thing.body) : thing.star ? starTitle(thing.star) : thing.constellation ? thing.constellation.name : thing.comet ? `Comet ${thing.comet.name}` : thing.milkyway ? 'the Milky Way' : thing.name ?? compass(thing.az ?? 0); }
    whereIs(thing, t = this.t, place = this.place) {
        if (thing.az !== undefined) return { az: thing.az ?? this.az, alt: thing.alt };
        const what = this.objectOf(thing, t), o = observe(what, place, t);
        return { az: o.az, alt: o.seen };
    }
    objectOf(thing, t = this.t) { const { ra, dec } = thing.constellation ? thing.constellation.at : thing.milkyway ? fromGalactic(3, -3) : {}; return thing.body || thing.star || (thing.comet ? cometAt(thing.comet, t) : thing.ra !== undefined ? thing : { ra, dec, name: this.nameOf(thing) }); }
    /** Looks at something and says where it is. */
    lookAt(thing, { fov, follow = false, near = false, atOnce = false } = {}) {
        const w = this.whereIs(thing), name = this.nameOf(thing);
        if (thing.az !== undefined) { this.follow = null; this.look({ ...w, fov: fov ?? this.fov }, atOnce); return `Looking ${thing.alt > 80 ? 'straight up' : name}.`; }
        if (thing.comet) this.comet = thing.comet;
        this.picked = name; this.follow = follow ? thing : null;
        const close = { sun: 1.6, moon: 1.4, jupiter: 0.16, saturn: 0.04, venus: 0.03, mars: 0.03 }[thing.body] || (thing.constellation ? 45 : 12);
        this.look({ az: w.az, alt: w.alt < 0 ? 12 : max(w.alt, min(18, (fov ?? this.fov) / 5)), fov: fov ?? (near ? close : min(max(this.fov, 40), 80)) }, atOnce);
        // Near by, it has to be in the middle.
        if (near || follow) this.look({ az: w.az, alt: max(0.3, w.alt), fov: fov ?? (near ? close : this.fov) }, atOnce);
        this.tell('state');
        return this.sayWhere(thing);
    }
    sayWhere(thing) {
        const w = this.whereIs(thing), name = upper(this.nameOf(thing));
        if (w.alt >= 0) return `${name} is ${w.alt > 78 ? 'nearly overhead' : `${round(w.alt)}° up in the ${compass(w.az)}`}.`;
        const rise = this.riseOf(thing);
        return `${name} is below the horizon, in the ${compass(w.az)}; ${rise ? `it rises at ${clock(this.place, rise)}` : 'it does not rise these days'}.`;
    }
    /** Whether something stands in the sky, but the light of the day hides it. */
    hiddenByDay(thing) {
        if (thing.az !== undefined || thing.body === 'sun' || thing.body === 'moon' || this.whereIs(thing).alt < 0) return false;
        const { alt } = observe('sun', this.place, this.t);
        return alt > -9 && (observe(this.objectOf(thing), this.place, this.t).magnitude ?? 2.5) > skyLight(alt).limit + 0.4;
    }
    // An empty sky is no answer: when it can be seen instead.
    whenDark(thing, text) {
        const best = this.darkest(observe(this.objectOf(thing), this.place, this.t), this.t), hidden = `${text.slice(0, -1)}, but the sky is too bright to see it.`;
        return best.dark ? { text: `${hidden} It stands highest in the dark at ${clock(this.place, best.t)}.`, later: { t: best.t, thing } } : { text: `${hidden} It does not stand in a dark sky these days.` };
    }
    /** When something that is down comes up next, or null when it is up or stays down. */
    riseOf(thing) {
        if (thing.az !== undefined || this.whereIs(thing).alt >= 0) return null;
        return risings(this.objectOf(thing), this.place, this.t, this.t + 1.1 * DAY).rise[0] ?? null;
    }
    /** What is to be known of something that was pointed at: { title, rows: [[what, value]], thing }. */
    card(hit) {
        const { place, t } = this, thing = hit.body ? { body: hit.body } : hit.comet ? { comet: hit.comet } : { star: hit.star }, object = hit.kind === 'moon of Jupiter' ? null : this.objectOf(thing), rows = [['Magnitude', magnitudeText(hit.magnitude)]];
        if (hit.kind === 'moon of Jupiter') return { title: hit.name, rows: [['A moon of', 'Jupiter']], thing: { body: 'jupiter' } };
        const o = observe(object, place, t), day = dayStart(place, t), r = risings(object, place, day, day + DAY), at = (list) => (list.length ? clock(place, list[0]) : null);
        rows.push(['Stands', `${round(o.seen)}° up, ${compass(o.az)} (${round(o.az)}°)`]);
        if (hit.kind === 'planet') rows.push(['In', zodiac(o, t)]);
        if (o.distance !== Infinity) rows.push(['Distance', hit.body === 'moon' ? `${round(o.distance * 149597.8707) * 1000} km` : `${o.distance.toFixed(2)} au`]);
        if (hit.comet) { const c = cometAt(hit.comet, t); rows.push(['Distance', `${c.distance.toFixed(2)} au, ${c.sun.toFixed(2)} from the Sun`]); }
        if (at(r.rise) || at(r.set)) rows.push(['Rises, sets', `${at(r.rise) ?? 'not today'}, ${at(r.set) ?? 'not today'}`]); else rows.push(['Today', r.up ? 'always up' : 'never up']);
        if (r.transit.length) rows.push(['Highest', `${clock(place, r.transit[0].t)}, ${round(r.transit[0].alt)}°`]);
        return { title: upper(hit.name), rows, thing };
    }

    // ---- What is laid over it ----

    setWay(what, from = this.t, to = from + 240 * DAY) {
        if (!what) { this.way = null; this.tell('way'); this.tell('look'); return 'The way is gone.'; }
        if (to - from > 12 * 365.25 * DAY) throw new Error('A way is shown for up to twelve years');
        const comet = typeof what === 'object' ? what : null, points = wayAmong(what, from, to, { step: max(1, (to - from) / DAY / 400) }), name = comet ? `Comet ${comet.name}` : titled(what), jumps = points.slice(1).map((p, i) => hypot(...fromAngles(p.ra, p.dec).map((x, k) => x - fromAngles(points[i].ra, points[i].dec)[k])) * 57.3);
        this.keep();
        this.way = { name, what, from, to, points, place: this.place }; if (comet) this.comet = comet;
        // Turned to the sky's middle of it, when that is up in the dark.
        const mid = points[points.length >> 1], tm = comet && comet.at ? min(to, max(from, Date.UTC(comet.at[0], comet.at[1] - 1, comet.at[2]) + 15 * DAY)) : this.t < from || this.t > to ? mid.t : this.t;
        const near = points.reduce((a, b) => (abs(b.t - tm) < abs(a.t - tm) ? b : a)), up = this.darkest(near, tm);
        this.t = up.t; this.playing = false; this.follow = null; this.picked = name;
        const w = this.whereIs(near); this.look({ az: w.az, alt: max(12, w.alt), fov: 80 });
        const back = comet ? null : this.backwards(points), best = comet ? points.reduce((a, b) => (b.magnitude < a.magnitude ? b : a)) : null;
        this.way.text = `${upper(name)} from ${dateText(this.place, from)} to ${dateText(this.place, to)}: ${round(jumps.reduce((a, b) => a + b, 0))}° among the stars.${back ? ` It goes backwards from ${dateText(this.place, back[0])} to ${dateText(this.place, back[1])}.` : ''}${best ? ` Brightest around ${dateText(this.place, best.t)}, perhaps magnitude ${best.magnitude.toFixed(0).replace('-', '\u2212')}; how bright a comet gets nobody knows beforehand.` : ''}${up.dark ? '' : ' From here it is not up in the dark at that time.'}`;
        this.tell('state'); this.tell('way');
        return this.way.text;
    }
    /** When in the day about `t` something stands highest while it is dark: { t, dark }. */
    darkest(what, t, place = this.place) { const from = dayStart(place, t) + DAY / 2; let best = { t, dark: false, alt: 3 }; for (let k = 0; k < 72; k++) { const at = from + k * DAY / 72; if (observe('sun', place, at).alt > -9) continue; const { alt } = observe({ ra: what.ra, dec: what.dec, name: 'it' }, place, at); if (alt > best.alt) best = { t: at, dark: true, alt }; } return best; }
    /** The moment itself when something is up then, else when it stands highest in the dark about it. */
    upAt(thing, t, place) { return thing.az !== undefined || thing.body === 'sun' || this.whereIs(thing, t, place).alt > 5 ? t : this.darkest(observe(this.objectOf(thing, t), place, t), t, place).t; }
    /** The time in which the longitude along the ecliptic falls, the longest one: its ends are what almanacs call stationary. Right ascension turns some days beside them. */
    backwards(points) {
        const { mean } = axis(0), lon = points.map((p) => toAngles(eqToEcl(fromAngles(p.ra, p.dec), mean))[0]), end = points.length - 1;
        let best = null, from = turned(lon[1] - lon[0]) < 0 ? points[0].t : null;
        const until = (t) => { if (from !== null && (!best || t - from > best[1] - best[0])) best = [from, t]; from = null; };
        for (let i = 1; i < end; i++) {
            const a = turned(lon[i] - lon[i - 1]), b = turned(lon[i + 1] - lon[i]);
            if (a < 0 === b < 0) continue;
            // Between days, where the parabola through the three turns.
            const t = points[i].t + (a + b) / (2 * (a - b)) * (points[i + 1].t - points[i].t);
            if (b < 0) from = t; else until(t);
        }
        until(points[end].t);
        return best;
    }

    setDial(change) { const before = this.dialOf; this.dialOf = { ...before, ...change }; try { this.dial(); } catch (e) { this.dialOf = before; throw e; } this.tell('dial'); return this.dial().describe(); }
    /** The sundial of what is chosen; throws what cannot be. */
    dial() {
        const { kind, facing, tilt, width, height, time } = this.dialOf;
        if (!(width >= 60 && width <= 2000 && height >= 60 && height <= 2000)) throw new Error('A sundial here is from 60 to 2000 mm wide and high');
        return sundial(this.place, { ...(kind === 'table' ? { kind: 'horizontal' } : kind === 'wall' ? { kind: 'vertical', facing } : { tilt, facing }), width, height, time });
    }
    /** The events of a year here, a month at a time so that the page goes on; { year, events }. */
    async setYear(year, wait = () => new Promise((r) => setTimeout(r, 0))) {
        if (!(year >= 1600 && year <= 2400)) throw new Error('The calendar is for the years 1600 to 2400');
        const place = this.place, job = this.job = {}, events = [];
        this.calendar = { year, events, done: false }; this.tell('calendar');
        for (let m = 1; m <= 12; m++) {
            events.push(...almanac(place, wallTo(place, year, m, 1), m === 12 ? wallTo(place, year + 1, 1, 1) : wallTo(place, year, m + 1, 1)));
            this.tell('calendar');
            await wait();
            if (this.job !== job) throw Object.assign(new Error('Given up, as another place or year was asked for'), { givenUp: true });
        }
        this.calendar = { year, events, done: true }; this.tell('calendar');
        return this.calendar;
    }

    // ---- What is said ----

    /** Goes to an event or an answer: its time, its place, and what it is about. */
    visit({ t, thing, place, view, fov = 70 }, atOnce = false) {
        this.keep(); this.playing = false; this.follow = null;
        if (t !== undefined) this.t = t;
        if (place && place !== this.place) this.setPlace(place);
        if (thing && !view) return `${this.sayTime()} ${this.lookAt(thing, { atOnce, fov })}`;
        if (view) { this.picked = thing ? this.nameOf(thing) : null; this.look(view, atOnce); }
        this.tell('state');
        return this.sayTime();
    }
    /** Goes to an item of `tonight` or an event of `almanac`. */
    showEvent(e, place = this.place) { const thing = this.subject(e), t = e.best ?? e.t ?? e.from, exact = e.best !== undefined || e.kind === 'eclipse' || e.kind === 'meeting'; return this.visit({ t: thing && !exact ? this.upAt(thing, t, place) : t, thing, place, fov: e.kind === 'meeting' ? 25 : 70 }); }
    /** The night that `tonight` is asked for: after midnight still the one that began the day before. */
    nightDay(place = this.place) { return wallClock(place, this.t).hour < 9 ? this.t - DAY / 2 : this.t; }
    makeNight() { this.night = tonight(this.place, this.nightDay()); return this.night; }
    sayTime() { return `${dateText(this.place, this.t)}, ${clock(this.place, this.t)}, ${this.place.name}.`; }
    /** What an item of `tonight` or an event of `almanac` is about, to be looked at. */
    subject(e) { const what = Array.isArray(e.what) ? e.what[0] : e.what; if (e.kind === 'milky way') return { milkyway: true }; if (e.kind === 'stars') return this.named(what); if (e.kind === 'eclipse') return { body: typeof what === 'string' ? what : what.kind === 'solar' ? 'sun' : 'moon' }; if (e.kind === 'meteors') return { az: this.az, alt: 50 }; return typeof what === 'string' ? { body: what } : null; }
    named(name) { const task = understand(`show ${name}`, this); return task.thing; }

    /** Does what a sentence says: { text, items (of a night), visit (a place in time to go to), map (an eclipse) }. Throws what was not understood. */
    async say(sentence) {
        const task = understand(sentence, this);
        if (task.do === 'birthday') { this.birthday = { month: task.month, day: task.day }; this.tell('state'); return { text: `Your birthday, ${dateText({ zone: 0 }, Date.UTC(2024, task.month - 1, task.day), { year: false })}, is kept on this computer.` }; }
        if (task.do === 'red') { this.red = task.on; this.tell('state'); return { text: task.on ? 'All in red, so that your eyes stay used to the dark.' : 'The colours are back.' }; }
        if (task.do === 'back') { this.goBack(); return { text: this.sayTime() }; }
        if (task.do === 'now') { this.keep(); this.setTime(Date.now()); return { text: this.sayTime() }; }
        if (task.do === 'play') { this.play(task.on); return { text: task.on ? `Time runs: ${RATE_NAMES[this.rate] || `${this.rate} times as fast`}.` : 'Time stands still.' }; }
        if (task.do === 'rate') {
            if (task.change === 'backward') this.back = -1; else if (task.change === 'forward') this.back = 1; else this.rate = task.rate ?? RATES[max(0, min(RATES.length - 1, (RATES.includes(this.rate) ? RATES.indexOf(this.rate) : 2) + (task.change === 'faster' ? 1 : -1)))];
            this.play(true); return { text: `Time runs ${this.back < 0 ? 'backwards, ' : ''}${RATE_NAMES[this.rate] || `${this.rate} times as fast`}.` };
        }
        if (task.do === 'dial') return { text: this.setDial(task.dial), tab: 'dial' };
        if (task.do === 'calendar') { const { events } = await this.setYear(task.year); return { text: `${events.length} events of ${task.year} over ${this.place.name}. They can be saved for your calendar.`, tab: 'calendar' }; }
        if (task.do === 'way') return { text: this.setWay(task.what, task.from, task.to), tab: 'way' };
        if (task.do === 'map') { const e = solarEclipses(this.t, this.t + 5 * 365 * DAY).find((x) => x.central); return { text: `The next one with a path, on ${dateText(this.place, e.t)}.`, map: e }; }
        if (task.do === 'tonight') { const at = task.place || this.place, n = tonight(at, task.day ?? this.nightDay(at)); if (!task.place) { if (task.day !== null) this.t = n.darkFrom ?? n.sunset ?? task.day; this.night = n; this.tell('state'); } return { text: n.text.split('\n')[0] + bestOf(n), items: n.items, night: n, place: task.place || this.place, tab: task.place ? null : 'night' }; }
        if (task.do === 'describe') return { text: this.describe() };
        if (task.do === 'look') { this.keep(); if (task.t !== null) this.t = task.t; const { thing } = task, rise = this.riseOf(thing), text = this.lookAt(thing, { follow: task.follow, near: task.near }); return this.hiddenByDay(thing) ? this.whenDark(thing, text) : { text, later: rise && { t: rise + DAY / 48, thing } }; }
        if (task.do === 'go') { this.keep(); if (task.place) this.setPlace(task.place); if (task.t !== null) this.setTime(task.t); this.tell('state'); return { text: this.sayTime() }; }
        const out = this.answer(task.question);
        if (out.visit) this.visit(out.visit);
        return out;
    }
    /** What `when` of lib/sky says to a question, with { visit } the place in time where it is to be seen, and { map } the eclipse to be drawn on one; changes nothing. */
    answer(question) {
        const a = when(question, { place: this.place, now: this.t }), place = townIn(question) || this.place, out = { text: a.sentence, answer: a, map: a.eclipse && a.eclipse.kind === 'solar' && a.eclipse.central ? a.eclipse : undefined };
        if (a.t === null) return out;
        if (a.azimuth !== undefined) {
            const point = round(a.azimuth / 90) * 90, off = turned(a.azimuth - point), body = /sunrise|sunset|\bsun\b/.test(question) ? 'sun' : /moon/.test(question) ? 'moon' : (PLANET.exec(question) || [])[1], up = /rise|comes? up/.test(question);
            out.text += ` That is ${round(a.azimuth)}° from north${abs(off) >= 1 ? `, ${round(abs(off))}° to the ${off > 0 ? 'right' : 'left'} of ${compass(point)}` : `, straight ${compass(point)}`}.`;
            // A few minutes to the side on which it can still be seen.
            out.visit = { t: a.t + (up ? 5 : -5) * 60000, place, view: { az: a.azimuth, alt: 14, fov: 80 }, thing: body ? { body } : undefined };
            return out;
        }
        if (a.eclipse && a.here && (a.here.visible === null || a.here.visible === 'none')) { const { at } = a.eclipse; if (at) out.there = { t: a.eclipse.t, place: { name: 'the middle of the path', lat: at.lat, lon: at.lon }, thing: { body: 'sun' } }; return out; }
        const body = a.eclipse ? (a.eclipse.kind === 'solar' ? 'sun' : 'moon') : /full moon|new moon|quarter|supermoon|\bmoon\b/.test(question) ? 'moon' : (PLANET.exec(question) || [])[1] || 'sun', thing = { body };
        // Something that is down at that moment is looked for in the dark before or after it.
        const { rise, set } = (body === 'moon' && a.here) || {}, seen = rise ? max(a.t, rise + 900000) : set ? min(a.t, set - 900000) : a.t;
        out.visit = a.shower ? { t: this.darkest(a.shower, a.t, place).t, place, thing: { az: this.az, alt: 50 } } : { t: a.eclipse ? seen : this.upAt(thing, a.t, place), place, thing };
        return out;
    }
    describe() {
        const { place, t } = this, up = ['sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn'].map((b) => ({ b, ...this.whereIs({ body: b }) })).filter((x) => x.alt > 0), sun = observe('sun', place, t).alt;
        return `${this.sayTime()} ${sun > 0 ? 'It is day.' : sun > -18 ? `It is twilight, the Sun ${round(-sun)}° below the horizon.` : 'It is dark.'} ${up.length ? `Up are ${up.map((x) => `${titled(x.b)} (${round(x.alt)}°, ${compass(x.az)})`).join(', ')}.` : 'Neither the Sun nor the Moon nor a planet is up.'}`;
    }
    /** To this evening's dusk, towards the bright side; to `dawn` with that. */
    dusk(dawn = false) { const t = twilightAt(this.place, this.t, { dawn }); if (t === null) throw new Error(`There is no ${dawn ? 'dawn' : 'dusk'} on that day here`); this.keep(); this.t = t; this.playing = false; this.follow = null; this.look({ az: observe('sun', this.place, t).az, alt: 22, fov: 95 }); this.tell('state'); return this.sayTime(); }
}
