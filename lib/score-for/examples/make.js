// make.js — the examples as files to hear: nothing is played.
//
//   ../bro/build/Release/bro-headless.exe --grant declared,files apps/film lib/score-for/examples/make.js [-- lean] [lock] [walk]
//
// Into tests/out/score-for: <name>.wav, <name>.txt with what was done and what `judge` finds, and
// <name>.musicxml. The lock's cue is for the film that is there, if apps/film/examples/lock.js has made it.

import { fromText } from '/lib/film/film.js';
import { interleaved, writeSound } from '/lib/film/sound.js';
import { waitFor } from '/lib/kit/test.js';
import { checkGame, judge, mixed, prepare, rendered, report, told } from '../index.js';
import { leanCue } from './lean.js';
import { lockCue } from './lock.js';
import { walkPiece } from './walk.js';

const fs = require('fs'), path = require('path'), root = path.resolve(String(bro.appDir), '../../tests/out'), OUT = path.join(root, 'score-for'), asked = bro.app.argv.filter((a) => ['lean', 'lock', 'walk'].includes(a)), wanted = (n) => !asked.length || asked.includes(n);
fs.mkdirSync(OUT, { recursive: true });
const filmAt = (name) => { const p = path.join(root, `film-${name}`, `${name}.film`); return fs.existsSync(p) ? fromText(String(fs.readFileSync(p, 'utf8'))) : null; };

async function cueOf(name, cue, target) {
    const m = await mixed(cue, { target }), text = `${told(cue)}\n\n${report(judge(cue.score, { cue }))}\n`;
    writeSound(path.join(OUT, `${name}.wav`), m);
    fs.writeFileSync(path.join(OUT, `${name}.txt`), text);
    fs.writeFileSync(path.join(OUT, `${name}.musicxml`), cue.score.encode('musicxml'));
    console.log(text);
}
async function make() {
    if (wanted('lean')) await cueOf('lean', leanCue(filmAt('lean')), -16);
    if (wanted('lock')) await cueOf('lock', lockCue(filmAt('lock')), -20);
    if (wanted('walk')) {
        const piece = walkPiece(), sounds = await prepare(piece), seconds = 90;
        const story = [{ at: 0, intensity: 0 }, { at: 9, intensity: 0.4 }, { at: 24, sting: 'found' }, { at: 30, intensity: 0.7, go: 'view' }, { at: 45, intensity: 1 }, { at: 58, sting: 'arrived' }, { at: 62, intensity: 0.5, go: 'dusk' }, { at: 76, intensity: 0.15 }, { at: 80, sting: 'something moved' }];
        const buffer = await rendered(piece, sounds, story, seconds, { intensity: 0 });
        writeSound(path.join(OUT, 'walk.wav'), { samples: interleaved({ channels: [buffer.getChannelData(0), buffer.getChannelData(1)], length: buffer.length }), channels: 2, sampleRate: buffer.sampleRate });
        fs.writeFileSync(path.join(OUT, 'walk.json'), JSON.stringify(piece));
        console.log(`${piece.title}: ${report(checkGame(piece)) || 'nothing to put right'}`);
    }
}

let over = false, wrong = null;
make().then(() => { over = true; }, (e) => { wrong = e; });
waitFor(() => over || wrong, 'the music', 3600000);
if (wrong) throw wrong;
