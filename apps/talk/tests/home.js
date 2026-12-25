// What the tests share: copies of the app's connections in one process, which
// find each other on this machine alone (127.0.0.1), each with a tone for a
// voice. The network runs on the wall's time and the sound on the page's, so
// both are moved on together.

import { Mesh } from '/app/net/mesh.js';

export const WHERE = 48000 + Math.floor(Math.random() * 1500) * 8;   // away from an app that runs here

export function until(ready, what, seconds = 40) {
    const end = Date.now() + seconds * 1000;
    while (!ready()) {
        if (Date.now() > end) throw new Error('timed out: ' + what);
        advanceTime(10);
        wallSleep(10);
    }
}

export function pass(ms) {
    for (let t = 0; t < ms; t += 10) { advanceTime(10); wallSleep(10); }
}

export function finish(promise, what) {
    let over = false, error = null, value;
    promise.then((v) => { over = true; value = v; }, (e) => { over = true; error = e; });
    until(() => over, what);
    if (error) throw error;
    return value;
}

/** One person at home. What happens to them is kept in `log`. */
export function person(id, { name = id, port = WHERE } = {}) {
    const log = { tracks: new Map(), messages: [], files: new Map(), left: [] };
    const mesh = new Mesh({
        id, name, port, alone: true,
        times: { announce: 300, quiet: 2500, forget: 6000, dial: 500, deadLink: 3000 },
        on: {
            change() {},
            left: (p) => log.left.push(p.id),
            track: (p, kind, track) => log.tracks.set(p.id + ' ' + kind, track),
            message: (m) => { if (!log.messages.includes(m)) log.messages.push(m); },
            file: (f) => log.files.set(f.key, f),
        },
    });
    return { id, mesh, log, sees: (other) => mesh.people.get(other.id || other) || null };
}

export const joined = (...all) => all.every((a) => all.every((b) => a === b || (a.sees(b) && a.sees(b).connected)));

/** Ends without a goodbye, as a machine does that loses its power. */
export function crash(one) {
    const { mesh } = one;
    clearInterval(mesh.timer);
    mesh.discovery.close();
    mesh.links.wanted = false;
    for (const c of Array.from(mesh.links.all)) mesh.links.drop(c);
    if (mesh.links.server) mesh.links.server.close();
    for (const p of mesh.people.values()) if (p.peer) p.peer.close();
}

/** A tone as a voice, with the peaks of one: 0.18 RMS, which the output's limiter leaves alone. */
export function tone(context, hz) {
    const oscillator = context.createOscillator();
    oscillator.frequency.value = hz;
    const quieter = context.createGain();
    quieter.gain.value = 0.25;
    const out = context.createMediaStreamDestination();
    oscillator.connect(quieter).connect(out);
    oscillator.start();
    return { track: out.stream.getAudioTracks()[0], oscillator, out };
}

let asking = false;
/** How loud `other` is to `one`, as the app measures it. */
export function loud(one, other) {
    if (!asking) {
        asking = true;
        const done = () => { asking = false; };
        one.mesh.measure().then(done, done);
    }
    const p = one.sees(other);
    return p ? p.loud : 0;
}

export function hears(one, other, what) {
    until(() => loud(one, other) > 0.05, what);
}

export function silent(one, other, what) {
    let still = 0;
    until(() => (still = loud(one, other) < 0.002 ? still + 1 : 0) >= 40, what);
}
