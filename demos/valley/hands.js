// hands.js — what one does in the valley: looks, walks, and says what one
// wants of it; and what is seen of who does it: what was heard, what they say,
// and what they are about. What is there is taken in hand and changed by
// oneself (select.js); what is new is asked for.
import { clipPlayer, micRecorder } from "/lib/kit/audio.js";
import { SPEECH } from "/app/net/wire.js";
import { createCatalogue } from "/app/catalogue.js";
import { createCraft } from "/app/craft.js";
import { createDash } from "/app/dash.js";
import { showHint } from "/app/hints.js";
import { createPanels } from "/app/panels.js";
import { createSatchel } from "/app/satchel.js";
import { createHand } from "/app/select.js";
import { createSelf } from "/app/self.js";
import { darkAt } from "/app/world/hours.js";

const $ = (id) => document.getElementById(id);
const PHASES = [[5, 'night'], [8, 'early'], [11, 'morning'], [15, 'midday'], [18.5, 'afternoon'], [20.5, 'evening'], [22, 'dusk'], [24, 'night']];
/** s what was said stays to be read, and no less than so many for each word. */
const STAYS = 7, WORD = 0.45;
/** ms the board of what was made stays when it is done. */
const BOARD = 9000;

/** s seconds in words. */
export function long(s) {
    const [n, unit] = s < 90 ? [s, 'second'] : s < 5400 ? [s / 60, 'minute'] : s < 129600 ? [s / 3600, 'hour'] : [s / 86400, 'day'], k = Math.round(n);
    return `${k} ${unit}${k === 1 ? '' : 's'}`;
}

/** The hands on `place`, over its `canvas`. */
export function createHands(place, canvas) {
    const { host, cam } = place, keys = new Set(), typed = $('typed'), self = createSelf(place), dash = createDash(self);
    let saysUntil = 0, beat = 0;

    // (The screen and the keys are those of the place one is in: while this one rests, it has neither.)
    const told = (id, text, s) => { if (place.resting) return; $(id).textContent = text; $('told').classList.add('shown'); saysUntil = performance.now() + 1000 * s; };
    /** Have `text` read, as said by whoever keeps the valley; it goes by itself. */
    const say = (text, s = Math.max(STAYS, WORD * text.split(' ').length)) => told('says', text, s);
    const heard = (text) => { if (place.resting) return; $('says').textContent = ''; told('heard', `“${text}”`, STAYS); };
    const about = (text) => { if (place.resting) return; $('about').textContent = text ?? ''; $('about').classList.toggle('shown', Boolean(text)); };
    const doing = async (change, done) => { try { const c = await change; say(c ? done(c) : 'There is nothing to undo.'); } catch (e) { say(`It stayed as it is: ${e.message}.`); } };

    const speak = (text) => {
        text = text.trim();
        if (!text) return;
        heard(text);
        if (host.far) host.say(text); else say('There is nobody here to hear you: this valley is on its own.');
    };
    const panels = createPanels(place, self, { say: speak, run: (a) => hand.run(a) }), hand = createHand(place, canvas, { self, panels, say }), catalogue = createCatalogue({ panels }), satchel = createSatchel(place, { panels, run: (a) => hand.run(a) }), craft = createCraft(place, { self, hand, panels, say });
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
    host.onVoice = (pcm, rate) => { if (!mic.recording && !place.resting) speaks = performance.now() + 1000 * voice.play(pcm, rate); };
    addEventListener('blur', heed);

    const typing = () => document.activeElement === typed;
    const shut = () => { typed.value = ''; typed.blur(); $('saying').classList.remove('open'); };
    const open = () => { keys.clear(); $('saying').classList.add('open'); typed.focus(); };
    $('saying').addEventListener('click', () => { if (!place.resting) open(); });

    addEventListener('mousemove', (e) => {
        if (!(e.buttons & 1) || e.target !== canvas) return;
        cam.yaw += e.movementX * 0.003;
        cam.pitch = Math.max(-1.5, Math.min(1.5, cam.pitch - e.movementY * 0.003));
    });
    addEventListener('keydown', (e) => {
        if (place.resting) return;
        if (typing()) {
            if (e.key === 'Enter') { const text = typed.value; shut(); speak(text); } else if (e.key === 'Escape') shut();
            return;
        }
        if (e.key === 'Enter') { e.preventDefault(); open(); return; }
        if (e.key.toLowerCase() === 'v' && !e.ctrlKey && !e.metaKey) { if (!e.repeat) listen(); return; }
        if (e.key.toLowerCase() === 'm' && !e.ctrlKey && !e.metaKey) { if (place.sound && !e.repeat) { place.sound.mute(); say(place.sound.muted ? 'The valley is silent: M lets it be heard again.' : 'The valley can be heard.'); } return; }
        if (!e.repeat && hand.key(e)) { e.preventDefault(); return; }
        if (e.key.toLowerCase() === 'i' && !e.repeat && !e.ctrlKey && !e.metaKey) { satchel.toggle(); return; }
        if (e.key.toLowerCase() === 'n' && !e.repeat && !e.ctrlKey && !e.metaKey) { catalogue.toggle(); return; }
        if (e.key.toLowerCase() === 'q' &&!e.repeat && !e.ctrlKey && !e.metaKey) { craft.toggle(); return; }
        if (e.key.toLowerCase() === 'f' && !e.ctrlKey && !e.metaKey) { if (e.repeat) return; if (self.works) { const did = self.grip(); if (did) say(`${did[0].toUpperCase()}${did.slice(1)}.`, 3); } else craft.begin(); return; }
        if (e.key.toLowerCase() === 'r' && !e.repeat && !e.ctrlKey && !e.metaKey && self.handle()) return;
        if (e.key === 'Escape') { if (host.far) host.stop(); return; }
        if (e.key.toLowerCase() === 'z' && (e.ctrlKey || e.metaKey)) { doing(e.shiftKey ? host.redo() : host.undo(), (c) => `${e.shiftKey ? 'Done again' : 'Undone'}: ${c.says}.`); return; }
        if (e.key.toLowerCase() === 'e' && !e.repeat) { self.mount(); return; }
        if (e.key.toLowerCase() === 'c' && !e.repeat && !e.ctrlKey && !e.metaKey) { self.turnAbout(); return; }
        if (e.key === ' ') e.preventDefault();
        keys.add(e.key.toLowerCase());
    });
    addEventListener('keyup', (e) => { if (e.key.toLowerCase() === 'v') heed(); if (e.key.toLowerCase() === 'f') craft.end(); keys.delete(e.key.toLowerCase()); });

    /** How far what is being made has come: { title, rows }, or null; and the way to where it is made, for who is not there. */
    let boarded = 0;
    const board = (p) => { boarded = p?.done ? performance.now() + BOARD : 0; panels.own('making', p && { ...p, done: undefined, buttons: place.chamber ? [] : [['See it in the chamber', { do: 'room', to: 'chamber' }]] }); };
    host.onHear = (m) => {
        if (m.heard) heard(m.heard);
        if (m.says) say(m.says);
        if (m.doing !== undefined) about(m.doing);
        if (m.ponders) place.sketches.gather(m.ponders);
        if (m.sketch) place.sketches.show(m.sketch);
        if (m.making !== undefined) board(m.making);
        if (m.leaves) place.sketches.clear();
        if (m.idle) { about(null); place.sketches.clear(); }
        if (m.lost) about('finding the way back');
    };
    host.onTrouble = (e) => say(`${e.message}.`, 20);

    let shown = '', hinted = '';
    const hands = {
        say, speak, hand, satchel, catalogue, craft,
        /** Where one stands, what one points at, and what one has in hand (net/far.js's here). */
        get where() { return { at: self.at, yaw: cam.yaw, gaze: hand.under?.at ?? null, on: hand.under?.id ?? null, hand: [...hand.hand], ...(place.chamber ? { room: 'chamber' } : {}) }; },
        /** The valley is in sight: say how long it was alone, and what came about. */
        begin() {
            const { seconds, tale, mended, spoilt } = host.since;
            if (spoilt) say('The valley that was saved could not be read, and was put aside: this is a new one.', 20);
            else if (mended.length) say(`While you were away ${mended.at(-1)}.`, 20);
            else if (seconds > 60) say(`You were away ${long(seconds)}. ${tale.slice(-4).map((t) => t.says).join(' ') || 'Nothing much came about.'}`, 18);
            $('hands').classList.add('shown');
        },
        self, panels,
        /** One goes elsewhere, and what is of this place goes from the screen; and one is back. */
        rest() { heed(); craft.drop(); place.spells?.rest(); keys.clear(); panels.rest(); $('told').classList.remove('shown'); saysUntil = 0; },
        // (What is in hand may be older than what the other room has by now.)
        wake() { shown = ''; hinted = null; hand.renew(); },
        /** Go as the keys say, dt s on (self.js). */
        walk(dt, tread) {
            const gate = self.go(dt, keys, tread);
            if (gate?.says) say(gate.says); else if (gate) place.spells?.through(gate.from, gate.to, gate.color);
            craft.update(dt);
        },
        update() {
            const { time } = host.world, h = time / 3600 % 24, now = `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor(h % 1 * 60)).padStart(2, '0')}|${PHASES.find(([to]) => h < to)[1]}`, t = performance.now();
            if (now !== shown) { shown = now; [$('hour').textContent, $('phase').textContent] = now.split('|'); }
            hand.update(darkAt(h), mic.recording || typing());
            if (host.far) host.here({ ...hands.where, self: self.other || self.self.how ? self.self : null, driven: self.driven });
            if (boarded && t > boarded) board(null);
            satchel.update();
            panels.update();
            dash.update();
            const hint = [self.hint || hand.hint, craft.hint].filter(Boolean).join('   ') || 'N for things   Q for spells   I for the satchel';
            if (hint !== hinted) showHint($('keys'), hinted = hint);
            place.sound?.hush(mic.recording ? 0.04 : t < speaks ? 0.45 : 1);
            const busy = $('about').classList.contains('shown');
            if (saysUntil && t > saysUntil) { saysUntil = 0; $('told').classList.remove('shown'); }
            if (busy) $('about').style.opacity = 0.65 + 0.35 * Math.sin(++beat * 0.06);
        },
    };
    return hands;
}
