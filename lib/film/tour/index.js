// index.js — films of an app in use, from a short text: what is said, and what is done to the app as it is said.
//
//   // tour_house.js, run as the script of the app that it shows:
//   //   bro-headless --grant declared,files --seed 1 apps/house apps/film/examples/tour_house.js [-- --silent --sheet]
//   import { makeTour } from '/lib/film/tour/index.js';
//   makeTour('house', `
//       # House
//       Say what you [want]want.
//           > want: type "a bungalow" in #words; press Enter; wait until the plans are there
//   `, { names, when, ready });
//
// read.js has the language, record.js what `names` and `when` are.

import { recordScript } from '../narration.js';
import { finishFilm, pumped, speakerOf } from '../studio.js';
import { waitFor } from '/lib/kit/test.js';
import { tourFilm } from './compose.js';
import { checkTour, readTour } from './read.js';
import { recordTour } from './record.js';

export { checkTour, parseCondition, parseStep, parseTarget, readTour } from './read.js';
export { landing, moveTo, pointerAt, rhythm, seeded } from './hand.js';
export { clipOf, stageOf, toPicture, viewAt, viewOn, whole, withIn } from './view.js';
export { recordTour } from './record.js';
export { THEME, tourFilm } from './compose.js';

/**
 * Makes a tour's film: speaks its lines, waits until `ready()` is true of the app, plays and records the tour, and writes into
 * tests/out/tour-<name> beside the apps the film, a sheet, the findings, <name>.film and the stills. The flags are studio.js's.
 * `voice` is localVoice's; `theme` and `captions` are tourFilm's and all else recordTour's.
 */
export function makeTour(name, source, { voice = {}, ready = null, names = {}, when = {}, theme, captions, opening = 1.9, ...options } = {}) {
    const path = require('path'), out = path.resolve(String(bro.appDir), `../../tests/out/tour-${name}`).replace(/\\/g, '/'), text = readTour(source);
    // Before a voice is made for it.
    checkTour(text, { names, when });
    const takes = pumped(async () => recordScript(text.script, await speakerOf(voice), { dir: `${out}/narration`, onLine: (n, all) => console.log(`line ${n} of ${all}`) }), 'the voice');
    if (ready) waitFor(ready, 'the app', 120000);
    const began = Date.now(), log = recordTour(text, takes, { out, names, when, opening, ...options });
    console.log(`${log.frames} frames of the app in ${((Date.now() - began) / 1000).toFixed(0)} s, ${log.waits.length} waits left out${log.stills.length ? `, ${log.stills.length} stills` : ''}`);
    const { film, late } = tourFilm(text, takes, log, { opening, ...(theme ? { theme } : {}), ...(captions ? { captions } : {}) });
    for (const l of late) console.log(`late: ${l}`);
    pumped(() => finishFilm(film, { name, out }));
}
