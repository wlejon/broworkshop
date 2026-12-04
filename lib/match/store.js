// store.js — fits kept on disk: a fit is a few dozen numbers, made in seconds
// on the GPU but the same every time it is asked for again, so an app keeps
// each one it makes in <bro.app.cacheDir>/fits.json and reads it back on
// the next run. A fit is keyed on its kind, what it was fitted to, and a hash
// of the generator's source: a changed generator fits again.
const fs = require('fs');

/** A 64-bit FNV-1a of `text`'s UTF-16 units (two 32-bit lanes), 16 hex digits: a cache key, not a digest. */
export function sourceHash(text) {
    let a = 0x811c9dc5, b = 0x01000193 ^ text.length;
    for (let i = 0; i < text.length; i++) {
        const c = text.charCodeAt(i);
        a = Math.imul(a ^ c, 0x01000193) >>> 0;
        b = Math.imul(b ^ c ^ (a >>> 13), 0x5bd1e995) >>> 0;
    }
    return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
}

/**
 * The fits of this app: get(key) (the fit, or undefined), put(key, fit)
 * (written through at once), or(key, make) (the stored fit, else make()'s,
 * stored). `path` defaults to <bro.app.cacheDir>/fits.json.
 */
export function fitStore(path = `${bro.app.cacheDir}/fits.json`) {
    let all = {};
    try { all = JSON.parse(fs.readFileSync(path, 'utf8')); } catch { all = {}; }
    const store = {
        path,
        get: (key) => all[key],
        put(key, fit) {
            all[key] = fit;
            fs.writeFileSync(path, JSON.stringify(all));
            return fit;
        },
        or(key, make) {
            const had = all[key];
            return had !== undefined ? { ...had, stored: true } : store.put(key, make());
        },
        get size() { return Object.keys(all).length; },
    };
    return store;
}
