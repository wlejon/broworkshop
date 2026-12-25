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

import { recordScript } from '/lib/film/index.js';
import { finishFilm, pumped, speakerOf } from '/lib/film/studio.js';
import { writeWav } from './lean/music.js';

const fs = require('fs'), path = require('path');

async function run(name, { script, voice, lines, voices, build }) {
    const out = path.resolve(String(bro.appDir), `../../tests/out/film-${name}`), dir = path.join(out, 'narration');
    fs.mkdirSync(out, { recursive: true });
    let takes = [];
    if (lines) {
        const speakers = {};
        for (const who of Object.keys(voices)) speakers[who] = await speakerOf(voices[who]);
        for (const [i, { who, text }] of lines.entries()) { takes.push(...await recordScript([text], speakers[who], { dir })); console.log(`line ${i + 1} of ${lines.length}`); }
    } else takes = await recordScript(script, await speakerOf(voice), { dir, onLine: (n, all) => console.log(`line ${n} of ${all}`) });
    await finishFilm(await build(takes, out), { name, out });
}

export const make = (name, film) => { pumped(() => run(name, film)); };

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
