// ui.js — the bar at the foot of the view: the hour, on a track one may drag
// along, the seasons, the rain, the fire, the sound and the places to stand.
// It goes out when the mouse has been still a while, and comes back with it.
import { asButton } from "/lib/kit/dom.js";
import { HOURS } from "/lib/nature/clock.js";
import { SEASONS } from "/lib/nature/year.js";

const icon = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICONS = {
    flow: icon('<path d="M8 5.5 L18.5 12 L8 18.5 Z"/>'),
    hold: icon('<path d="M8.5 6 V18"/><path d="M15.5 6 V18"/>'),
    rain: icon('<path d="M7 14.5 A4 4 0 0 1 7.4 6.6 A5.2 5.2 0 0 1 17.2 8 A3.4 3.4 0 0 1 17 14.5 Z"/><path d="M8.5 17.5 L7.5 20.5"/><path d="M12.5 17.5 L11.5 20.5"/><path d="M16.5 17.5 L15.5 20.5"/>'),
    fire: icon('<path d="M12 3 C13 7 17.5 9 17.5 14 A5.5 5.5 0 0 1 6.5 14 C6.5 11.5 8 10.5 8.6 8.5 C10 9.5 10.4 10.5 10.5 11.5 C12 9.5 12.5 6.5 12 3 Z"/>'),
    // A shoot, the sun, a leaf and a flake.
    spring: icon('<path d="M12 20 V11"/><path d="M12 12 C12 7.5 8.5 5.5 4.5 5.5 C4.5 10 7.5 12.5 12 12"/><path d="M12 14 C12 10.5 15 8.5 19 8.5 C19 12.5 16 14.8 12 14"/>'),
    summer: icon('<circle cx="12" cy="12" r="4"/><path d="M12 3.5 V5.5 M12 18.5 V20.5 M3.5 12 H5.5 M18.5 12 H20.5 M6 6 L7.4 7.4 M16.6 16.6 L18 18 M18 6 L16.6 7.4 M7.4 16.6 L6 18"/>'),
    autumn: icon('<path d="M5 19 L15 9"/><path d="M7.5 16.5 C4.5 9 10 4.5 19 5 C19.5 14 15 19.5 7.5 16.5 Z"/>'),
    winter: icon('<path d="M12 3.5 V20.5 M4.6 7.75 L19.4 16.25 M19.4 7.75 L4.6 16.25"/><path d="M9.8 5 L12 7.2 L14.2 5 M9.8 19 L12 16.8 L14.2 19"/>'),
    sound: icon('<path d="M4 9.5 H7.5 L12 5.5 V18.5 L7.5 14.5 H4 Z"/><path d="M15.5 9 A4.2 4.2 0 0 1 15.5 15"/><path d="M18 6.5 A8 8 0 0 1 18 17.5"/>'),
    mute: icon('<path d="M4 9.5 H7.5 L12 5.5 V18.5 L7.5 14.5 H4 Z"/><path d="M16 9.5 L21 14.5"/><path d="M21 9.5 L16 14.5"/>'),
    back: icon('<path d="M15 5 L8 12 L15 19"/>'),
    on: icon('<path d="M9 5 L16 12 L9 19"/>'),
};

/** The track starts and ends in the small hours, where nobody looks for anything. */
const FROM = 3;
const along = (hour) => (((hour - FROM) % 24) + 24) % 24 / 24;
/** Hours a second the day runs on at when it is let: the round in a quarter of an hour. */
const FLOWS = 24 / 900;
/** s of stillness before the bar goes out. */
const STAYS = 3.5;

const phaseOf = (hour, el) => (el < -10 ? 'night' : hour < 12 ? (el < 8 ? 'sunrise' : 'morning') : el < 1 ? 'dusk' : el < 14 ? 'evening' : hour > 14.5 ? 'afternoon' : 'midday');
const tint = (el) => (el < -8 ? '150, 195, 255' : el < 10 ? '255, 190, 130' : '165, 220, 250');

/**
 * The bar over `place`, which look(name) has seen from one of `views`, and
 * whose page has the bar's elements: update(dt) keeps it telling what is so;
 * `holding` is true while the mouse has hold of something on it. The place has
 * a `day`, and if it has them a `year`, `weather` and `fire`, each with its
 * keys; `keys` of its own, by their elements' ids, { icon (an svg's insides),
 * act(), tip(), on() and off() (whether it is lit, or can do nothing) }; and
 * phase(), what is said under the hour when it is not the time of day.
 */
export function createBar({ place: { day, year, weather, fire, keys: own = {}, phase }, sound, look, views }) {
    const $ = (id) => document.getElementById(id);
    const bar = $('bar'), knob = $('knob'), time = $('time'), tip = $('tip');
    let still = 0, over = false, place = 0, flowing = false, told = {};
    const ui = { holding: false, get flowing() { return flowing; }, get place() { return views[place]; } };

    // What is said is put on the page only as it changes.
    const tell = (key, value, put) => { if (told[key] !== value) put(told[key] = value); };
    // (The track is a clock's; a day without one is its own.)
    const clockOf = (h) => day.clockOf?.(h) ?? h, hourOf = (c) => day.hourOf?.(c) ?? c;
    const wake = () => { still = 0; tell('idle', false, () => bar.classList.remove('idle')); };
    const say = (text) => { tip.textContent = text; tip.classList.add('shown'); $('status').classList.add('over'); };

    /** A round key: what it shows, what it does, and what is said of it under the mouse. */
    const keys = {};
    const key = (id, { act, tip: tips, icon: shows, on, off }) => {
        const el = $(id);
        el.innerHTML = shows ? icon(shows) : ICONS[id];
        asButton(el, { name: tips() });
        el.addEventListener('click', () => { act(); el.setAttribute('aria-label', tips()); say(tips()); });
        el.addEventListener('mouseenter', () => say(tips()));
        el.addEventListener('mouseleave', () => tip.classList.remove('shown'));
        keys[id] = { el, on, off };
    };
    key('flow', { act: () => { flowing = !flowing; day.gliding = false; }, tip: () => (flowing ? 'Hold the hour' : 'Let the day run on'), on: () => flowing });
    key('sound', { act: () => sound.mute(), tip: () => (sound.muted ? 'Sound on' : 'Sound off'), on: () => !sound.muted });
    if (weather) key('rain', { act: () => weather.shower(), tip: () => (weather.raining ? 'Send the shower on' : day.cold > 0.5 ? 'Let it snow' : 'Bring a shower over'), on: () => weather.raining });
    if (fire) key('fire', { act: () => { if (weather.rain < 0.1) fire.kindle(); }, tip: () => (weather.rain >= 0.1 ? 'Too wet to light' : fire.asked ?? Math.round(fire.lit) ? 'Put the fire out' : 'Light the fire'), on: () => fire.lit > 0.5, off: () => weather.rain >= 0.1 });
    // (The year runs on to it, through those between.)
    if (year) for (const [name, at] of Object.entries(SEASONS)) key(name, { act: () => year.glideTo(at), tip: () => (year.season === name ? `It is ${name}` : `On to ${name}`), on: () => year.season === name });
    for (const [id, what] of Object.entries(own)) key(id, what);
    const go = (by) => () => { place = (place + by + views.length) % views.length; look(views[place]); };
    key('back', { act: go(-1), tip: () => 'The place before' });
    key('on', { act: go(1), tip: () => 'The next place' });

    // The track: a press on one of its stops lets time run there, one
    // anywhere else takes the knob, and the hour with it.
    const turnTo = (e) => {
        const r = time.getBoundingClientRect(), t = Math.min(0.9999, Math.max(0, (e.clientX - r.left) / r.width));
        day.gliding = false;
        day.apply(hourOf((FROM + 24 * t) % 24));
    };
    const stops = [];
    for (const [name, hour] of Object.entries(HOURS)) {
        const stop = document.createElement('div');
        stop.className = 'stop';
        stops.push([stop, hour]);
        stop.appendChild(document.createElement('i'));
        stop.addEventListener('mousedown', (e) => { e.stopPropagation(); flowing = false; day.glideTo(hour); });
        stop.addEventListener('mouseenter', () => say(`On to ${name}`));
        stop.addEventListener('mouseleave', () => tip.classList.remove('shown'));
        time.appendChild(stop);
    }
    time.addEventListener('mousedown', (e) => { ui.holding = true; turnTo(e); });
    // With the keyboard: the arrows turn it by a quarter of an hour, once Tab has come to it.
    time.tabIndex = 0;
    time.setAttribute('role', 'slider');
    time.setAttribute('aria-label', 'The hour');
    time.addEventListener('keydown', (e) => {
        const by = { ArrowLeft: -0.25, ArrowRight: 0.25 }[e.key];
        if (!by || !time.matches(':focus-visible')) return;
        e.preventDefault(); e.stopPropagation();
        day.gliding = false;
        day.apply(hourOf((clockOf(day.hour) + by + 24) % 24));
    });
    bar.addEventListener('focusin', () => wake());
    bar.addEventListener('keydown', () => wake());
    addEventListener('mousemove', (e) => { if (ui.holding) turnTo(e); if (!(e.buttons & 1) || ui.holding) wake(); });
    addEventListener('mouseup', () => { ui.holding = false; });
    bar.addEventListener('mouseenter', () => { over = true; });
    bar.addEventListener('mouseleave', () => { over = false; });

    ui.update = (dt) => {
        // (It runs by the clock: a winter's daylight goes by quicker than its night.)
        if (flowing && !ui.holding && dt > 0) day.apply(day.hour + FLOWS * dt / (day.pace ?? 1));
        still += dt;
        if (still > STAYS && !over && !ui.holding) tell('idle', true, () => bar.classList.add('idle'));
        const clock = clockOf(day.hour), minutes = Math.floor(clock * 60 + 1e-6);
        tell('hour', `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`, (v) => { $('hour').textContent = v; knob.style.left = `${(100 * along(clock)).toFixed(2)}%`; });
        // (Where the stops stand on the clock moves with the year.)
        tell('stops', stops.map(([, h]) => along(clockOf(h)).toFixed(3)).join(), () => { for (const [stop, h] of stops) stop.style.left = `${100 * along(clockOf(h))}%`; });
        tell('phase', phase?.() || (weather?.rain > 0.1 ? 'rain' : weather?.snow > 0.1 ? 'snow' : phaseOf(clock, day.elevation)), (v) => { $('phase').textContent = v; });
        tell('tint', tint(day.elevation), (v) => document.body.style.setProperty('--glow', v));
        tell('place', views[place], (v) => { $('place').textContent = v; });
        tell('flow', flowing, (v) => { keys.flow.el.innerHTML = v ? ICONS.hold : ICONS.flow; });
        tell('sound', sound.muted, (v) => { keys.sound.el.innerHTML = v ? ICONS.mute : ICONS.sound; });
        for (const [k, { el, on, off }] of Object.entries(keys)) {
            if (on) tell(`${k} on`, Boolean(on()), (v) => el.classList.toggle('on', v));
            if (off) tell(`${k} off`, Boolean(off()), (v) => el.classList.toggle('off', v));
        }
    };
    bar.classList.remove('waiting');
    wake();
    return ui;
}
