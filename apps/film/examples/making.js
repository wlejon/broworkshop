// making.js — what a narrated film's script does beside the film: its voice, its files, the check, the
// sheet and the video.
//
//   make('lock', { script, voice: { instruct, seed }, async build(takes, folder) { ...; return film; } });
//   make('bench', { lines: [{ who: 'mia', text }], voices: { mia: { instruct, seed, made } }, build });      // several who speak
//
// It is run with `--silent` for no voice, only the time one would take; `--made` for voices made by lib/sing
// (`made` says how, for a cast); `--sheet` for no video, and a check of one picture in six; `--mp4`;
// `--scale 0.5`. Into tests/out/film-<name>: narration/ (each line once, kept while its text is the same),
// the film, sheet.png, findings.txt, and <name>.film for the editor.

import { waitFor } from '/lib/kit/test.js';
import { Pool, checkFilm, contactSheet, filmLength, findingsText, localVoice, mapPaths, mustHold, recordScript, renderFilm, savePicture, silentVoice, toText } from '/lib/film/index.js';
import { madeVoice } from '/lib/film/animate/speech.js';
import { writeWav } from './lean/music.js';

const fs = require('fs'), path = require('path'), argv = bro.app.argv;

async function speakerOf(voice) {
    if (argv.includes('--made')) return madeVoice(voice.made);
    const speaker = argv.includes('--silent') ? null : await localVoice(voice);
    if (!speaker) console.log('no voice: the lines are silent, and about as long as they would be');
    return speaker || silentVoice();
}

async function run(name, { script, voice, lines, voices, build }) {
    const out = path.resolve(String(bro.appDir), `../../tests/out/film-${name}`), dir = path.join(out, 'narration');
    fs.mkdirSync(out, { recursive: true });
    let takes = [];
    if (lines) {
        const speakers = {};
        for (const who of Object.keys(voices)) speakers[who] = await speakerOf(voices[who]);
        for (const [i, { who, text }] of lines.entries()) { takes.push(...await recordScript([text], speakers[who], { dir })); console.log(`line ${i + 1} of ${lines.length}`); }
    } else takes = await recordScript(script, await speakerOf(voice), { dir, onLine: (n, all) => console.log(`line ${n} of ${all}`) });
    const film = mustHold(await build(takes, out)), pool = new Pool();
    const beside = (p) => (/^\/(app|lib)\//.test(p) ? p : path.relative(out, p).replace(/\\/g, '/'));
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

export function make(name, film) {
    // Pumped here: a script's own await is given half a minute, and a film takes longer.
    let over = false, wrong = null;
    run(name, film).then(() => { over = true; }, (e) => { wrong = e; });
    waitFor(() => over || wrong, 'the film', 3600000);
    if (wrong) throw wrong;
}

/** A sound `made(from)`, rendered once into `out` as <name>.wav, and again only when `from` or the music.js of one of `films` is another. */
export async function kept(out, name, made, from, films = ['bench', 'lean']) {
    const file = path.join(out, `${name}.wav`), notes = path.join(out, `${name}.json`), source = films.map((d) => String(fs.readFileSync(path.join(String(bro.appDir), 'examples', d, 'music.js'), 'utf8')));
    const key = JSON.stringify([from, source]);
    if (!fs.existsSync(file) || !fs.existsSync(notes) || String(fs.readFileSync(notes, 'utf8')) !== key) {
        writeWav(file, await made(from));
        fs.writeFileSync(notes, key);
    }
    return file;
}

/** Keys of a clip from times of the film: `keysFrom(at, [frame, value, ease], ...)`, `at` being the clip's first frame. */
export const keysFrom = (at, ...list) => ({ keys: list.map(([t, v, e]) => ({ t: Math.round(t - at), v, ...(e ? { e } : {}) })) });
