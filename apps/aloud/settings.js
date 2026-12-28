// What Aloud remembers, on this machine only (bro's settings of this app).

const KEYS = {
    server: '',                // host:port
    volume: 0.6,
    ceiling: 0.7,              // the loudest a sample may be before the volume, 0..1
    speed: 1,
    muted: false,
    outId: '', outName: '',    // '': whatever the system uses
    tray: true,                // closed, it goes on in the tray
    mark: true,                // a taskbar button for what was missed
    boop: true,                // a soft sound before a voice after a quiet while
    looked: 0,                 // up to when the list was looked at
    cleared: 0,                // up to when the list was cleared
    seen: 0,                   // up to when everything was heard or looked at
    quiet: false,              // hours in which nothing is said aloud
    quietFrom: '22:00', quietTo: '08:00',
    volumes: {},               // who -> 0..2
};

const settings = {};
for (const [key, first] of Object.entries(KEYS)) {
    Object.defineProperty(settings, key, {
        enumerable: true,
        get() { const v = bro.settings.get('aloud.' + key); return typeof v === typeof first ? v : first; },
        set(v) { bro.settings.set('aloud.' + key, v); },
    });
}

export function volumeOf(from) { const v = settings.volumes[from]; return Number.isFinite(v) ? v : 1; }
export function keepVolume(from, volume) { settings.volumes = { ...settings.volumes, [from]: volume }; }

const minutes = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + (m || 0); };
/** Whether `date` is in the quiet hours, which may go past midnight. */
export function isQuiet(date) {
    if (!settings.quiet) return false;
    const now = date.getHours() * 60 + date.getMinutes(), from = minutes(settings.quietFrom), to = minutes(settings.quietTo);
    return from <= to ? now >= from && now < to : now >= from || now < to;
}

export default settings;
