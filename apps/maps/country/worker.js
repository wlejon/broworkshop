// country/worker.js: makes Hallemark away from the page, or reads it where it was kept (kept.js).

import { makeCountry } from './country.js';
import { fromBytes, packed, toBytes } from './kept.js';

const fs = require('fs'), path = require('path');
const FILES = ['land.js', 'country.js', 'roads.js', 'shapes.js', 'names.js', 'kept.js'];

/** The file for what this code makes, or null where nothing can be kept. */
function fileIn(dir, code) {
    try {
        const hash = require('crypto').createHash('sha256');
        for (const f of FILES) hash.update(fs.readFileSync(path.join(code, f)));
        return dir ? path.join(dir, `country-${hash.digest('hex').slice(0, 16)}.bin`) : null;
    } catch { return null; }
}
function read(file) { try { return file && fs.existsSync(file) ? fromBytes(fs.readFileSync(file)) : null; } catch { return null; } }
function keep(file, parts) {
    try {
        const dir = path.dirname(file), own = path.basename(file);
        fs.mkdirSync(dir, { recursive: true });
        // Whole or not at all; and what older code made is of no more use.
        fs.writeFileSync(`${file}.${process.pid}`, toBytes(parts));
        fs.renameSync(`${file}.${process.pid}`, file);
        for (const f of fs.readdirSync(dir)) if (/^country-[0-9a-f]{16}\.bin$/.test(f) && f !== own) fs.unlinkSync(path.join(dir, f));
    } catch (e) { console.log(`Hallemark was not kept: ${e.message}`); }
}

onmessage = ({ data: { dir, code } }) => {
    const file = fileIn(dir, code), kept = read(file), parts = [];
    for (const part of kept || makeCountry()) {
        const p = kept ? part : packed(part);
        parts.push(p);
        postMessage({ part: p });
    }
    if (!kept && file) keep(file, parts);
    postMessage({ done: true });
};
