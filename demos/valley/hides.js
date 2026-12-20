// hides.js — the skins animals wear (make/worn.js) on this machine: each is
// fetched the first time one is wanted and not there (creatureworks'
// lib/skins.js: some 3 MB, once), and said to have come. Until it has, and
// where it cannot be had, what wants it goes about in the body made for it.
import { fetchSkins, missingSkins, skinFolder } from "/creatureworks/lib/skins.js";

/** came(file) is called as a skin asked for and not there has come. */
export function createHides(came) {
    const fs = require('fs'), asked = new Set(), held = new Map();
    const read = (file) => { const dir = bro.models.find(skinFolder(file)).replace(/\\/g, '/'); return { json: JSON.parse(fs.readFileSync(`${dir}/skin.json`, 'utf8')), gz: fs.readFileSync(`${dir}/skin.bin.gz`) }; };
    return {
        /** The skin `file` as unpackSkin takes it, { json, gz }, or null if it is not here: it is sent for then. */
        have(file) {
            if (held.has(file)) return held.get(file);
            try {
                if (!missingSkins([file]).length) { held.set(file, read(file)); return held.get(file); }
            } catch (e) { console.warn(`the skin ${file} cannot be read: ${e.message}`); held.set(file, null); return null; }
            if (!asked.has(file)) {
                asked.add(file);
                fetchSkins([file]).then(() => came(file)).catch((e) => console.warn(`the skin ${file} could not be fetched: ${e.message}`));
            }
            return null;
        },
    };
}
