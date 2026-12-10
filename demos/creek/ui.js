// ui.js — the bar at the foot of the view: the hour, on a track one may drag
// along, the rain, the fire, the insects, the sound and the places to stand.
// It goes out when the mouse has been still a while, and comes back with it.
import { HOURS } from "/app/day.js";

const icon = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICONS = {
    flow: icon('<path d="M8 5.5 L18.5 12 L8 18.5 Z"/>'),
    hold: icon('<path d="M8.5 6 V18"/><path d="M15.5 6 V18"/>'),
    rain: icon('<path d="M7 14.5 A4 4 0 0 1 7.4 6.6 A5.2 5.2 0 0 1 17.2 8 A3.4 3.4 0 0 1 17 14.5 Z"/><path d="M8.5 17.5 L7.5 20.5"/><path d="M12.5 17.5 L11.5 20.5"/><path d="M16.5 17.5 L15.5 20.5"/>'),
    fire: icon('<path d="M12 3 C13 7 17.5 9 17.5 14 A5.5 5.5 0 0 1 6.5 14 C6.5 11.5 8 10.5 8.6 8.5 C10 9.5 10.4 10.5 10.5 11.5 C12 9.5 12.5 6.5 12 3 Z"/>'),
    insects: icon('<path d="M12 8 V18"/><path d="M12 10 C9 4 3.5 5 4.5 9 C5 11.5 9 12.5 12 12"/><path d="M12 10 C15 4 20.5 5 19.5 9 C19 11.5 15 12.5 12 12"/><path d="M12 12.5 C8.5 13 6.5 15 8 17.5 C9.5 19 11.5 17 12 15"/><path d="M12 12.5 C15.5 13 17.5 15 16 17.5 C14.5 19 12.5 17 12 15"/>'),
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
 * The bar over `creek`, which look(name) has seen from a place in VIEWS:
 * update(dt) keeps it telling what is so; `holding` is true while the mouse
 * has hold of something on it.
 */
export function createBar({ creek, sound, look, views }) {
    const { day, weather, fire } = creek, $ = (id) => document.getElementById(id);
    const bar = $('bar'), knob = $('knob'), time = $('time'), tip = $('tip');
    let still = 0, over = false, place = 0, flowing = false, told = {};
    const ui = { holding: false, get flowing() { return flowing; }, get place() { return views[place]; } };

    // What is said is put on the page only as it changes.
    const tell = (key, value, put) => { if (told[key] !== value) put(told[key] = value); };
    const wake = () => { still = 0; tell('idle', false, () => bar.classList.remove('idle')); };
    const say = (text) => { tip.textContent = text; tip.classList.add('shown'); $('status').classList.add('over'); };

    /** A round key: what it shows, what it does, and what is said of it under the mouse. */
    const key = (id, act, tips) => {
        const el = $(id);
        el.innerHTML = ICONS[id] ?? ICONS.on;
        el.addEventListener('click', () => { act(); say(tips()); });
        el.addEventListener('mouseenter', () => say(tips()));
        el.addEventListener('mouseleave', () => tip.classList.remove('shown'));
        return el;
    };
    const keys = {
        flow: key('flow', () => { flowing = !flowing; day.gliding = false; }, () => (flowing ? 'Hold the hour' : 'Let the day run on')),
        rain: key('rain', () => weather.shower(), () => (weather.raining ? 'Send the shower on' : 'Bring a shower over')),
        fire: key('fire', () => { if (weather.rain < 0.1) fire.kindle(); }, () => (weather.rain >= 0.1 ? 'Too wet to light' : fire.asked ?? Math.round(fire.lit) ? 'Put the fire out' : 'Light the fire')),
        insects: key('insects', () => { creek.insects = !creek.insects; }, () => (creek.insects ? 'Send the insects away' : 'Let the insects back')),
        sound: key('sound', () => sound.mute(), () => (sound.muted ? 'Sound on' : 'Sound off')),
    };
    const go = (by) => () => { place = (place + by + views.length) % views.length; look(views[place]); };
    key('back', go(-1), () => 'The place before');
    key('on', go(1), () => 'The next place');

    // The track: a press on one of its stops lets time run there, one
    // anywhere else takes the knob, and the hour with it.
    const turnTo = (e) => {
        const r = time.getBoundingClientRect(), t = Math.min(0.9999, Math.max(0, (e.clientX - r.left) / r.width));
        day.gliding = false;
        day.apply((FROM + 24 * t) % 24);
    };
    for (const [name, hour] of Object.entries(HOURS)) {
        const stop = document.createElement('div');
        stop.className = 'stop';
        stop.style.left = `${100 * along(hour)}%`;
        stop.appendChild(document.createElement('i'));
        stop.addEventListener('mousedown', (e) => { e.stopPropagation(); flowing = false; day.glideTo(hour); });
        stop.addEventListener('mouseenter', () => say(`On to ${name}`));
        stop.addEventListener('mouseleave', () => tip.classList.remove('shown'));
        time.appendChild(stop);
    }
    time.addEventListener('mousedown', (e) => { ui.holding = true; turnTo(e); });
    addEventListener('mousemove', (e) => { if (ui.holding) turnTo(e); if (!(e.buttons & 1) || ui.holding) wake(); });
    addEventListener('mouseup', () => { ui.holding = false; });
    bar.addEventListener('mouseenter', () => { over = true; });
    bar.addEventListener('mouseleave', () => { over = false; });

    ui.update = (dt) => {
        if (flowing && !ui.holding && dt > 0) day.apply(day.hour + FLOWS * dt);
        still += dt;
        if (still > STAYS && !over && !ui.holding) tell('idle', true, () => bar.classList.add('idle'));
        const minutes = Math.floor(day.hour * 60 + 1e-6);
        tell('hour', `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`, (v) => { $('hour').textContent = v; knob.style.left = `${(100 * along(day.hour)).toFixed(2)}%`; });
        tell('phase', weather.rain > 0.1 ? 'rain' : phaseOf(day.hour, day.elevation), (v) => { $('phase').textContent = v; });
        tell('tint', tint(day.elevation), (v) => document.body.style.setProperty('--glow', v));
        tell('place', views[place], (v) => { $('place').textContent = v; });
        tell('flow', flowing, (v) => { keys.flow.innerHTML = v ? ICONS.hold : ICONS.flow; });
        tell('sound', sound.muted, (v) => { keys.sound.innerHTML = v ? ICONS.mute : ICONS.sound; });
        for (const [k, on] of Object.entries({ flow: flowing, rain: weather.raining, fire: fire.lit > 0.5, insects: creek.insects, sound: !sound.muted })) tell(`${k} on`, on, (v) => keys[k].classList.toggle('on', v));
        tell('wet', weather.rain >= 0.1, (v) => keys.fire.classList.toggle('off', v));
    };
    bar.classList.remove('waiting');
    wake();
    return ui;
}
