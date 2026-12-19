// hands.js — what one does in the valley: looks, walks, and says what one
// wants of it; and what is seen of who does it: what was heard, what they say,
// and what they are about. Nothing is built by hand here: it is asked for.
import { clipPlayer, micRecorder } from "/lib/kit/audio.js";
import { SPEECH } from "/app/net/wire.js";
import { standing, topAt } from "/app/world/solid.js";

const $ = (id) => document.getElementById(id);
const PHASES = [[5, 'night'], [8, 'early'], [11, 'morning'], [15, 'midday'], [18.5, 'afternoon'], [20.5, 'evening'], [22, 'dusk'], [24, 'night']];
/** s what was said stays to be read, and no less than so many for each word. */
const STAYS = 7, WORD = 0.45;

/** s seconds in words. */
export function long(s) {
    const [n, unit] = s < 90 ? [s, 'second'] : s < 5400 ? [s / 60, 'minute'] : s < 129600 ? [s / 3600, 'hour'] : [s / 86400, 'day'], k = Math.round(n);
    return `${k} ${unit}${k === 1 ? '' : 's'}`;
}

/** The hands on `place`, over its `canvas`. */
export function createHands(place, canvas) {
    const { host, cam, land, things } = place, keys = new Set(), typed = $('typed');
    let saysUntil = 0, beat = 0;

    const told = (id, text, s) => { $(id).textContent = text; $('told').classList.add('shown'); saysUntil = performance.now() + 1000 * s; };
    /** Have `text` read, as said by whoever keeps the valley; it goes by itself. */
    const say = (text, s = Math.max(STAYS, WORD * text.split(' ').length)) => told('says', text, s);
    const heard = (text) => { $('says').textContent = ''; told('heard', `“${text}”`, STAYS); };
    const about = (text) => { $('about').textContent = text ?? ''; $('about').classList.toggle('shown', Boolean(text)); };
    const doing = async (change, done) => { try { const c = await change; say(c ? done(c) : 'There is nothing to undo.'); } catch (e) { say(`It stayed as it is: ${e.message}.`); } };

    const speak = (text) => {
        text = text.trim();
        if (!text) return;
        heard(text);
        if (host.far) host.say(text); else say('There is nobody here to hear you: this valley is on its own.');
    };
    // Held down, V listens: let go, and what was said goes to the keeper, whose voice breaks off for it.
    const mic = micRecorder({ rate: SPEECH, agc: true }), voice = clipPlayer();
    const listen = () => {
        if (mic.recording || !host.far) return;
        voice.stop();
        try { mic.start(); about('listening'); $('saying').classList.add('hears'); } catch (e) { say(`There is no microphone to speak into: ${e.message}. Enter writes it instead.`); }
    };
    const heed = () => {
        if (!mic.recording) return;
        const long = mic.seconds, pcm = mic.stop();
        $('saying').classList.remove('hears');
        about(null);
        // (A key only touched says nothing.)
        if (pcm && long > 0.4) { about('hearing you'); host.speak(pcm); }
    };
    // (The valley itself is the quieter while they speak, and still while one is listened to.)
    let speaks = 0;
    host.onVoice = (pcm, rate) => { if (!mic.recording) speaks = performance.now() + 1000 * voice.play(pcm, rate); };
    addEventListener('blur', heed);

    const typing = () => document.activeElement === typed;
    const shut = () => { typed.value = ''; typed.blur(); $('saying').classList.remove('open'); };
    const open = () => { keys.clear(); $('saying').classList.add('open'); typed.focus(); };
    $('saying').onclick = open;

    addEventListener('mousemove', (e) => {
        if (!(e.buttons & 1) || e.target !== canvas) return;
        cam.yaw += e.movementX * 0.003;
        cam.pitch = Math.max(-1.5, Math.min(1.5, cam.pitch - e.movementY * 0.003));
    });
    addEventListener('keydown', (e) => {
        if (typing()) {
            if (e.key === 'Enter') { const text = typed.value; shut(); speak(text); } else if (e.key === 'Escape') shut();
            return;
        }
        if (e.key === 'Enter') { e.preventDefault(); open(); return; }
        if (e.key.toLowerCase() === 'v' && !e.ctrlKey && !e.metaKey) { if (!e.repeat) listen(); return; }
        if (e.key.toLowerCase() === 'm' && !e.ctrlKey && !e.metaKey) { if (place.sound && !e.repeat) { place.sound.mute(); say(place.sound.muted ? 'The valley is silent: M lets it be heard again.' : 'The valley can be heard.'); } return; }
        if (e.key === 'Escape') { if (host.far) host.stop(); return; }
        if (e.key.toLowerCase() === 'z' && (e.ctrlKey || e.metaKey)) { doing(e.shiftKey ? host.redo() : host.undo(), (c) => `${e.shiftKey ? 'Done again' : 'Undone'}: ${c.says}.`); return; }
        keys.add(e.key.toLowerCase());
    });
    addEventListener('keyup', (e) => { if (e.key.toLowerCase() === 'v') heed(); keys.delete(e.key.toLowerCase()); });

    host.onHear = (m) => {
        if (m.heard) heard(m.heard);
        if (m.says) say(m.says);
        if (m.doing !== undefined) about(m.doing);
        if (m.ponders) place.sketches.gather(m.ponders);
        if (m.sketch) place.sketches.show(m.sketch);
        if (m.leaves) place.sketches.clear();
        if (m.idle) { about(null); place.sketches.clear(); }
        if (m.lost) about('finding the way back');
    };
    host.onTrouble = (e) => say(`${e.message}.`, 20);

    /** The place looked at, [x, y, z]: the land, the water, or what stands on it; null for the sky. */
    const gaze = () => {
        const c = Math.cos(cam.pitch), d = [Math.sin(cam.yaw) * c, Math.sin(cam.pitch), -Math.cos(cam.yaw) * c], { solids } = things;
        for (let t = 0.5, i = 0; t < 250 && i < 300; i++) {
            const [x, y, z] = cam.eye.map((v, k) => v + t * d[k]), over = y - topAt(solids, x, z, Math.max(0, land.landAt(x, z)));
            if (over < 0.03) return [x, y, z];
            t += Math.max(0.05, Math.min(3, 0.4 * over));
        }
        return null;
    };

    let shown = '', looked = 0;
    return {
        say, speak, gaze,
        /** The valley is in sight: say how long it was alone, and what came about. */
        begin() {
            const { seconds, tale, mended, spoilt } = host.since;
            if (spoilt) say('The valley that was saved could not be read, and was put aside: this is a new one.', 20);
            else if (mended.length) say(`While you were away ${mended.at(-1)}.`, 20);
            else if (seconds > 60) say(`You were away ${long(seconds)}. ${tale.slice(-4).map((t) => t.says).join(' ') || 'Nothing much came about.'}`, 18);
            $('hands').classList.add('shown');
        },
        /** Walk as the keys say, dt s on: over what is built, and not through it. */
        walk(dt, tread) {
            const f = (keys.has('w') ? 1 : 0) - (keys.has('s') ? 1 : 0), r = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0), { solids } = things;
            const [x0, , z0] = cam.eye, under = (x, z) => standing(solids, x, z, cam.feet, tread(x, z));
            if (f || r) {
                // (One walks with wide eyes, whatever was looked at from afar.)
                cam.fov += (46 - cam.fov) * Math.min(1, 3 * dt);
                const step = (keys.has('shift') ? 5 : 1.8) * dt, s = Math.sin(cam.yaw), c = Math.cos(cam.yaw), dx = step * (s * f + c * r), dz = step * (-c * f + s * r), stuck = under(x0, z0).blocked;
                // (Along what is in the way, if not through it; and out of it, if one is in it already.)
                for (const [x, z] of [[x0 + dx, z0 + dz], [x0 + dx, z0], [x0, z0 + dz]]) if (stuck || !under(x, z).blocked) { cam.eye = [x, cam.eye[1], z]; break; }
            }
            const { y } = under(cam.eye[0], cam.eye[2]);
            cam.feet += (y - cam.feet) * Math.min(1, dt * 12);
            cam.eye = [cam.eye[0], cam.feet + cam.up, cam.eye[2]];
        },
        update() {
            const { time } = host.world, h = time / 3600 % 24, now = `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor(h % 1 * 60)).padStart(2, '0')}|${PHASES.find(([to]) => h < to)[1]}`, t = performance.now();
            if (now !== shown) { shown = now; [$('hour').textContent, $('phase').textContent] = now.split('|'); }
            if (host.far && t - looked > 150) { looked = t; host.here({ at: [cam.eye[0], cam.eye[2]], yaw: cam.yaw, gaze: gaze() }); }
            place.sound?.hush(mic.recording ? 0.04 : t < speaks ? 0.45 : 1);
            const busy = $('about').classList.contains('shown');
            if (saysUntil && t > saysUntil) { saysUntil = 0; $('told').classList.remove('shown'); }
            if (busy) $('about').style.opacity = 0.65 + 0.35 * Math.sin(++beat * 0.06);
        },
    };
}
