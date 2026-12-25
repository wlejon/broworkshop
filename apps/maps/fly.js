// fly.js: over the map's land in 3D (lib/terrain3d), by day and season, with what is seen
// from a place, flights along a way, films of them and pictures for print.

import { clear, h } from '/lib/kit/dom.js';
import { flyCamera } from '/lib/kit/flycam.js';
import { addMedia, addTrack, append, newFilm, Pool, register, renderFilm } from '/lib/film/index.js';
import { along, filmOf, Landscape, lineOf, localTime, orbit } from '/lib/terrain3d/index.js';
import { groundsOf, landOf, overOf, wayOf } from './ground.js';
import { metres } from './tools.js';

const FOV = 50, FILM = { width: 1920, height: 1080, fps: 30 };
const FAR = 250000;  // metres from the middle of a landscape after which another is made
const settled = () => new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(() => r())); });
const clock = (t) => `${Math.floor(t)}:${String(Math.round(t % 1 * 60)).padStart(2, '0')}`;
let films = 0;

export class Fly {
    constructor(app) {
        this.app = app;
        this.on = false;
        this.land = this.camera = null;
        const now = new Date();
        this.day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
        this.hour = 10.5;
        this.steep = 1;
        this.ground = 'painted';
        this.spot = null;    // the place that was clicked: { place, metres, sight }
        this.flight = null;  // the one that is flown: { path, at }
    }

    /** The heights that are shown: the topmost raster with one band. */
    get heights() { return [...this.app.items].reverse().find((i) => i.raster && !i.look.bands && i.look.visible !== false) || null; }
    get when() { return localTime(this.day, this.hour, this.land ? this.land.frame.center[0] : this.app.view.center[0]); }

    toggle() { return this.on ? this.close() : this.open(); }

    open() {
        const { app } = this, item = this.heights;
        if (!item) return app.note('3D needs heights: open a GeoTIFF of elevations.', 'bad');
        const all = app.boundsOf(item), { center, bounds: v } = app.view;
        if (center[0] < all[0] || center[1] < all[1] || center[0] > all[2] || center[1] > all[3]) return app.note(`${item.name} is not in the middle of the view.`, 'bad');
        this.on = true;
        app.el.stage.classList.add('flying');
        app.el.land.hidden = app.el.fly.hidden = false;
        app.el.terrain.classList.add('on');
        try {
            this.renew(item, center);
        } catch (e) {
            this.close();
            return app.note(`It cannot be shown in 3D: ${e.message}`, 'bad');
        }
        // From the south, as high as the map was wide.
        const wide = bro.geo.distance([v[0], center[1]], [v[2], center[1]]), back = Math.max(250, Math.min(120000, wide * 0.62));
        const [x, , z] = this.land.at(center), pos = [x, this.land.ground(x, z) + back * 0.55, z + back * 0.85];
        pos[1] = Math.max(pos[1], this.land.ground(x, pos[2]) + 60);
        this.start(pos);
        this.render();
        return undefined;
    }

    // The landscape there was, when nothing on the map has changed since.
    renew(item, center) {
        const { app } = this, laid = { name: this.ground, way: wayOf(app) }, made = JSON.stringify(app.items.map((i) => [i.id, i.look]));
        if (!groundsOf(app.items).some(([n]) => n === this.ground)) this.ground = laid.name = 'painted';
        if (this.land && this.item === item && this.made === made && bro.geo.distance(this.land.frame.center, center) < FAR) {
            if (laid.name !== this.laid.name || laid.way !== this.laid.way) this.land.setOver(overOf(app, laid.name, this.land.frame.center[1]));
        } else {
            if (this.land) this.land.close();
            this.land = this.spot = null;
            this.scene = this.scene || app.el.land.getContext('scene');
            if (!this.scene) throw new Error('there is no 3D here');
            this.land = new Landscape(this.scene, landOf(app, item, { center, ground: this.ground, steep: this.steep, when: localTime(this.day, this.hour, center[0]) }));
        }
        Object.assign(this, { item, made, laid });
    }
    repaint(name) {
        this.ground = name;
        this.renew(this.item, this.land.frame.center);
    }

    start(pos) {
        const { land } = this.app.el;
        this.hand = flyCamera(land, { pos, yaw: 0, pitch: -0.5, fov: FOV, lookButton: 0, worldUp: true, ground: (x, z) => this.land.ground(x, z), clearance: 2, boost: 4 });
        let moved = 0, down = false;
        const events = this.events = new AbortController(), on = (target, name, f) => target.addEventListener(name, f, { signal: events.signal });
        on(land, 'mousedown', (e) => {
            down = e.button === 0;
            moved = 0;
            // Keys go to the flight again, not to the card.
            if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
            this.stopFlight();
        });
        on(document, 'mousemove', (e) => { moved += Math.abs(e.movementX) + Math.abs(e.movementY); });
        on(land, 'mouseup', (e) => {
            if (!down || moved > 4) return;
            down = false;
            const r = land.getBoundingClientRect();
            this.click((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2);
        });
        on(land, 'wheel', (e) => {
            e.preventDefault();
            this.stopFlight();
            // Towards what is under the pointer, by a share of the way.
            const r = land.getBoundingClientRect(), to = this.land.pick(this.camera, (e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), p = this.hand.cam.pos, f = 1 - Math.exp(-Math.max(-300, Math.min(300, -e.deltaY)) * 0.0016);
            const goal = to ? this.land.at(to) : p.map((v, k) => v + this.hand.forward()[k] * Math.max(200, this.over) * 3);
            this.hand.pose({ pos: p.map((v, k) => v + (goal[k] - v) * f) });
        });
        on(document, 'keydown', (e) => { if (/^([wasdc ]|arrow.*)$/i.test(e.key) && !/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) this.stopFlight(); });
        this.last = performance.now();
        const turn = this.turn = (this.turn || 0) + 1, frame = () => {
            if (!this.on || turn !== this.turn) return;
            const now = performance.now(), dt = Math.min(0.1, (now - this.last) / 1000);
            this.last = now;
            this.step(dt);
            requestAnimationFrame(frame);
        };
        this.step(0);
        requestAnimationFrame(frame);
    }

    /** Metres from the eye to the ground under it. */
    get over() { const [x, y, z] = this.hand.cam.pos; return Math.max(0, y - this.land.ground(x, z)); }

    step(dt) {
        const { clientWidth: w, clientHeight: tall } = this.app.el.land, aspect = w / Math.max(1, tall);
        if (this.flight) {
            const { path } = this.flight, t = this.flight.at += dt;
            this.camera = { ...path.pose(path.start + t), aspect };
            this.takeOver();
            if (t >= path.seconds) this.stopFlight();
        } else {
            // The higher, the faster.
            this.hand.opts.speed = Math.max(12, this.over * 0.9);
            const v = this.hand.update(dt);
            this.camera = { position: v.position, quaternion: v.quaternion, fov: FOV, aspect };
        }
        this.land.update(this.camera, dt, tall);
    }
    // The hand's camera goes along with the flight, to go on from there.
    takeOver() {
        const { position, quaternion: [x, y, z, w] } = this.camera, d = [-2 * (x * z + y * w), -2 * (y * z - x * w), -(1 - 2 * (x * x + y * y))];
        this.hand.pose({ pos: position, yaw: Math.atan2(-d[0], -d[2]), pitch: Math.asin(Math.max(-1, Math.min(1, d[1]))) });
    }

    close() {
        this.on = false;
        this.stopFlight();
        if (this.events) this.events.abort();
        if (this.hand) this.hand.dispose();
        this.hand = this.events = null;
        const { el } = this.app;
        el.stage.classList.remove('flying');
        el.land.hidden = el.fly.hidden = true;
        el.terrain.classList.remove('on');
    }

    // ---- what is there, and what is seen from there -----------------------------------------------

    /** A click at a point of the picture, from -1 to 1 across it and up it. */
    click(u, v) {
        const place = this.land.pick(this.camera, u, v);
        if (place) this.choose(place);
    }
    choose(place) {
        const { land } = this, { seen } = land;
        this.spot = { place, metres: land.heights.ground(place), sight: null };
        if (seen) {
            try { this.spot.sight = land.sight(seen.place, place, { eye: seen.eye, target: 0 }); } catch { /* it is off the raster */ }
        }
        this.render();
    }
    async look() {
        const { place } = this.spot;
        this.app.note('Looking around…', 'stay');
        await settled();
        try {
            // As far as what stands out over the horizon may be.
            this.land.showSeen(place, { eye: 1.7, reach: 40000 });
            this.app.note('');
        } catch (e) {
            this.app.note(`It cannot be told: ${e.message}`, 'bad');
        }
        this.spot.sight = null;
        this.render();
    }

    // ---- flights, films and pictures -------------------------------------------------------------------

    /** The keys of the flight there is: along the way that was found on the map, or around the place that was clicked. */
    get keys() {
        const found = wayOf(this.app);
        if (found) return along(lineOf(found));
        const { land } = this, [x, , z] = this.camera.position, eye = land.frame.place(x, z), at = this.spot ? this.spot.place : land.pick(this.camera, 0, 0) || eye;
        const radius = Math.max(400, Math.min(30000, bro.geo.distance(at, eye)));
        return orbit(at, { radius, over: Math.max(120, Math.min(radius * 0.6, (this.camera.position[1] - land.ground(...land.frame.xz(at))))), heading: bro.geo.bearing(at, eye), seconds: 40 });
    }
    play() {
        if (this.flight) return this.stopFlight();
        this.flight = { path: this.land.flight(this.keys, { fov: FOV }), at: 0 };
        this.render();
        return undefined;
    }
    stopFlight() {
        if (!this.flight) return;
        this.flight = null;
        if (this.on) this.render();
    }

    /** The same flight as a film in a file, made frame by frame. */
    async film(file, size = FILM) {
        const { app } = this, keys = this.keys, center = this.land.frame.center, options = landOf(app, this.item, { center, ground: this.ground, steep: this.steep, when: this.when });
        const seconds = this.land.flight(keys, { fov: FOV }).seconds, name = `maps-flight-${++films}`, pool = new Pool(), stop = this.filming = new AbortController();
        let made = null;
        register(name, filmOf({ keys, options: { fov: FOV }, make: (scene) => { made = new Landscape(scene, options); return made; } }));
        this.stopFlight();
        this.render();
        try {
            let film = newFilm({ title: 'Flight', ...size }), media, track;
            [film, media] = addMedia(film, { kind: 'scene', name, width: size.width, height: size.height });
            [film, track] = addTrack(film, 'picture');
            [film] = append(film, track, { media, len: Math.max(1, Math.round(seconds * size.fps)) });
            await renderFilm(film, file, { pool, sound: false, signal: stop.signal, onProgress: (u) => app.note(`Filming, ${Math.round(u * 100)} %`, 'stay') });
            app.note(`Saved ${file}`);
            return file;
        } catch (e) {
            app.note(stop.signal.aborted ? 'The film was stopped.' : `It could not be filmed: ${e.message}`, stop.signal.aborted ? '' : 'bad');
            return null;
        } finally {
            if (made) made.close();
            pool.dispose();
            this.filming = null;
            if (this.on) this.render();
        }
    }
    async saveFilm() {
        if (this.filming) return this.filming.abort();
        const [file] = [].concat(await showSaveFileDialogAsync('Films|webm;mp4;mov', 'flight.webm') || []);
        return file ? this.film(file) : null;
    }

    /** What is seen now, in a file; a .pdf is a sheet with a title. */
    picture(file) {
        const { app, land } = this, made = app.items.some((i) => i.made), { position, quaternion, fov } = this.camera, [lon, lat] = land.frame.place(position[0], position[2]);
        return land.save(file, { position, quaternion, fov }, {
            paper: app.prefs.data.paper, title: made ? app.country : this.item.name,
            words: [`${this.day}, ${clock(this.hour)}`, `from ${Math.abs(lat).toFixed(3)}° ${lat < 0 ? 'S' : 'N'} ${Math.abs(lon).toFixed(3)}° ${lon < 0 ? 'W' : 'E'}`, this.steep !== 1 && `heights × ${this.steep}`, app.items.some((i) => i.osm) && '© OpenStreetMap contributors'].filter(Boolean).join('  ·  '),
        });
    }
    async savePicture() {
        const [file] = [].concat(await showSaveFileDialogAsync('Pictures|pdf;png;jpg', 'land.pdf') || []);
        if (!file) return;
        this.app.note('Drawing…', 'stay');
        await settled();
        try {
            this.picture(file);
            this.app.note(`Saved ${file}`);
        } catch (e) {
            this.app.note(`It could not be saved: ${e.message}`, 'bad');
        }
    }

    // ---- the card -----------------------------------------------------------------------------------------

    setWhen(day, hour) {
        Object.assign(this, { day, hour });
        this.land.setWhen(this.when);
    }

    render() {
        const { land, spot, app } = this, el = clear(app.el.fly), slider = (title, min, max, step, value) => {
            const s = h('input', { type: 'range', min, max, step, 'aria-label': title });
            s.value = String(value);
            return s;
        };
        const day = h('input', { type: 'date', 'aria-label': 'Day' }), hour = slider('Hour', 0, 23.75, 0.25, this.hour), time = h('b', null, clock(this.hour));
        day.value = this.day;
        day.addEventListener('change', () => { if (/^\d{4}-\d\d-\d\d$/.test(day.value)) this.setWhen(day.value, this.hour); });
        hour.addEventListener('input', () => {
            this.setWhen(this.day, Number(hour.value));
            time.textContent = clock(this.hour);
        });
        const steep = slider('Heights', 1, 5, 0.5, this.steep), times = h('b', null, `× ${this.steep}`), ground = h('select', { 'aria-label': 'Ground' }, groundsOf(app.items).map(([v, words]) => h('option', { value: v }, words)));
        steep.addEventListener('input', () => { times.textContent = `× ${steep.value}`; });
        steep.addEventListener('change', () => {
            // The eye stays as high over the ground.
            const { over } = this, { pos } = this.hand.cam;
            this.steep = Number(steep.value);
            this.stopFlight();
            land.setSteep(this.steep);
            this.hand.pose({ pos: [pos[0], land.ground(pos[0], pos[2]) + over, pos[2]] });
        });
        ground.value = this.ground;
        ground.addEventListener('change', () => this.repaint(ground.value));
        el.append(h('div.line', null, day, hour, time), h('div.line', null, ground, h('span.quiet', null, 'Heights'), steep, times));

        const { seen } = land;
        if (spot) {
            const s = spot.sight, here = seen && bro.geo.distance(seen.place, spot.place) < 1;
            el.append(h('div.line', null, h('b', null, `${Math.round(spot.metres).toLocaleString('en-US')} m`),
                s && !here && h('span', null, `${metres(s.metres)} away, ${s.seen ? 'seen' : `hidden ${metres(s.blocked.metres)} from the viewpoint, by ${metres(Math.max(1, s.short))}`}`),
                !here && h('button', { id: 'fly-look', onclick: () => this.look() }, 'What is seen from here')));
        } else el.append(h('div.quiet.line', null, 'Click the ground for its height and what is seen from there.'));
        if (seen) el.append(h('div.line', null, h('span', null, `${Math.round(seen.share * 100)} % of the ground within ${metres(seen.reach)} is seen`), h('button', { onclick: () => { land.hideSeen(); if (this.spot) this.spot.sight = null; this.render(); } }, 'Clear')));
        el.append(
            h('div.line', null, h('button', { id: 'fly-play', class: this.flight ? 'on' : '', onclick: () => this.play() }, this.flight ? 'Stop' : wayOf(app) ? 'Fly along the way' : 'Fly around it'),
                h('button', { id: 'fly-film', onclick: () => this.saveFilm() }, this.filming ? 'Stop filming' : 'Film…'), h('button', { id: 'fly-picture', onclick: () => this.savePicture() }, 'Picture…')),
            h('div.quiet', null, 'Drag to look, W A S D to fly, Space and C for up and down, wheel to come nearer.'));
    }
}
