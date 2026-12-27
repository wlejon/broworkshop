// What Talk remembers, on this machine only (bro's settings of this app).

const KEYS = {
    id: '',                    // this installation, to the others
    name: '',
    micId: '', micName: '',    // '': whatever the system uses
    outId: '', outName: '',
    cameraId: '',
    start: 'on',               // the microphone when one starts to talk: 'on' or 'key'
    key: 'Ctrl+Shift+Space',   // from any window; '' for none
    quiet: true,               // let only the voice through
    echo: true,                // take out of the microphone what the speakers play
    volumes: {},               // id -> 0..2
};

const settings = {};
for (const [key, first] of Object.entries(KEYS)) {
    Object.defineProperty(settings, key, {
        enumerable: true,
        get() {
            const v = bro.settings.get('talk.' + key);
            return typeof v === typeof first ? v : first;
        },
        set(v) { bro.settings.set('talk.' + key, v); },
    });
}

/** This installation's id, made at the first start. */
export function ownId() {
    if (!settings.id) settings.id = crypto.randomUUID();
    return settings.id;
}

export function volumeOf(id) {
    const v = settings.volumes[id];
    return Number.isFinite(v) ? v : 1;
}

export function keepVolume(id, volume) {
    settings.volumes = { ...settings.volumes, [id]: volume };
}

export default settings;
