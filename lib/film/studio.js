// studio.js — what a script that makes a film does beside the film: a voice for it, the check, the sheet and the
// video. It is for scripts of bro-headless, which stand still while they wait.
//
// The flags of such a script: `--silent` for no voice, only the time one would take; `--made` for a voice made by
// lib/sing; `--sheet` for no video, and a check of one picture in six; `--mp4`; `--scale 0.5`.

import { waitFor } from '/lib/kit/test.js';
import { checkFilm, findingsText } from './check.js';
import { filmLength, mapPaths, mustHold, toText } from './film.js';
import { Pool } from './media.js';
import { renderFilm } from './render.js';
import { contactSheet, savePicture } from './sheet.js';
import { localVoice, silentVoice } from './voices.js';

/** The voice that the flags ask for: `voice` is what localVoice takes, `voice.made` what madeVoice does. */
export async function speakerOf(voice = {}, argv = bro.app.argv) {
    if (argv.includes('--made')) return (await import('./animate/speech.js')).madeVoice(voice.made);
    const speaker = argv.includes('--silent') ? null : await localVoice(voice);
    if (!speaker) console.log('no voice: the lines are silent, and about as long as they would be');
    return speaker || silentVoice();
}

/**
 * Runs `work()`, a Promise, to its end and gives what comes of it. A script's own await is given half a minute, and
 * a film takes longer: so the page is pumped here.
 */
export function pumped(work, what = 'the film', timeoutMs = 3600000) {
    let over = false, value, wrong = null;
    work().then((v) => { value = v; over = true; }, (e) => { wrong = e || new Error(`${what} came to nothing`); });
    waitFor(() => over || wrong, what, timeoutMs);
    if (wrong) throw wrong;
    return value;
}

/** Writes a film's file, findings, sheet and, without `--sheet`, its video into the folder `out`. */
export async function finishFilm(film, { name, out, argv = bro.app.argv }) {
    const fs = require('fs'), path = require('path'), pool = new Pool(), beside = (p) => (/^\/(app|lib)\//.test(p) ? p : path.relative(out, p).replace(/\\/g, '/'));
    mustHold(film);
    fs.writeFileSync(path.join(out, `${name}.film`), toText(mapPaths(film, beside)));
    console.log(`${(filmLength(film) / film.fps).toFixed(1)} s`);
    const { findings, mix } = await checkFilm(film, pool, { every: argv.includes('--sheet') ? 6 : 1 }), said = findings.length ? findingsText(film, findings) : 'the check finds nothing';
    fs.writeFileSync(path.join(out, 'findings.txt'), said + '\n');
    console.log(said);
    console.log(`${mix.measured.integrated.toFixed(1)} LUFS, the limiter at most ${mix.turnedDown.toFixed(1)} dB`);
    savePicture((await contactSheet(film, pool, { count: 35, mix, findings })).canvas, path.join(out, 'sheet.png'));
    if (!argv.includes('--sheet')) {
        const scale = argv.includes('--scale') ? Number(argv[argv.indexOf('--scale') + 1]) : 1, began = Date.now();
        const r = await renderFilm(film, path.join(out, `${name}.${argv.includes('--mp4') ? 'mp4' : 'webm'}`), { pool, mix, scale, quality: 'best' });
        console.log(`${r.path}: ${r.frames} frames of ${r.width} x ${r.height} in ${((Date.now() - began) / 1000).toFixed(0)} s`);
    }
    pool.dispose();
}
