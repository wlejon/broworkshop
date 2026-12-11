// where.js — where the workshop's files are that no app holds itself: its
// assets/ (fetched by their download.sh, ignored by git), and bro-data (large
// datasets: elevation, the Earth's colour and clouds, station records), found
// by the module's own place on disk, not by how deep an app sits under it.
const fs = require('fs');

/** The file path `rel` names from the module whose import.meta.url is `base`. */
export function pathFrom(rel, base) {
    const p = decodeURIComponent(new URL(rel, base).pathname);
    return /^\/[A-Za-z]:\//.test(p) ? p.slice(1) : p;
}

/** The workshop's root directory (the one holding lib/ and assets/). */
export const WORKSHOP = pathFrom('..', import.meta.url).replace(/\/$/, '');

/** `rel` under the workshop's assets/. */
export const asset = (rel) => `${WORKSHOP}/assets/${rel}`;

/**
 * `rel` under bro-data: $BRO_DATA if it is set, else bro-data beside the
 * workshop (../bro-data from a broworkshop checkout).
 */
export function data(rel = '') {
    const root = (globalThis.process?.env?.BRO_DATA || `${WORKSHOP}/../bro-data`).replace(/\\/g, '/').replace(/\/$/, '');
    return rel ? `${root}/${rel}` : root;
}

/** Whether `rel` is there under bro-data. */
export const hasData = (rel) => fs.existsSync(data(rel));
