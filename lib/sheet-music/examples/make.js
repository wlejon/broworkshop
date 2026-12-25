// make.js — a folder of paper and practice from pieces of lib/compose: nothing is played.
//
//   ../bro/build/Release/bro-headless.exe --grant declared,files apps/score lib/sheet-music/examples/make.js [-- parts] [piano] [practice] [studies]
//
// Into tests/out/sheet-music: PDFs of the parts of a quintet and an overture, piano reductions,
// practice tracks of a quartet, and studies; and what was changed or is still hard, as text.

import { assembly, harbourBeforeRain, wrongUmbrella } from '/lib/compose/pieces/index.js';
import { report } from '/lib/compose/index.js';
import { writeSound } from '/lib/film/sound.js';
import { paged, partsOf, pianoReduction, practiceTrack, printed, study } from '../index.js';

const fs = require('fs'), path = require('path'), OUT = path.join(path.resolve(String(bro.appDir), '../../tests/out'), 'sheet-music'), WHAT = ['parts', 'piano', 'practice', 'studies'], asked = bro.app.argv.filter((a) => WHAT.includes(a)), wanted = (n) => !asked.length || asked.includes(n);
fs.mkdirSync(OUT, { recursive: true });
const to = (name) => path.join(OUT, name), said = [];
const tell = (title, ...lists) => said.push(`${title}\n${report(lists.flat()) || 'nothing changed, nothing hard'}\n`);

if (wanted('parts')) for (const piece of [wrongUmbrella(), harbourBeforeRain()]) for (const p of partsOf(piece)) {
    const pages = paged(p);
    printed(pages, { path: to(`${piece.title} - ${p.name}.pdf`) });
    p.score.write(to(`${piece.title} - ${p.name}.musicxml`));
    tell(`${piece.title}, ${p.name}: ${pages.count} pages, turned at ${pages.turns.map((t) => `bar ${t.bar} (${t.seconds} s)`).join(', ') || 'none'}`, p.changes, p.findings, pages.findings);
}
if (wanted('piano')) for (const piece of [assembly(), wrongUmbrella(), harbourBeforeRain()]) for (const easy of [false, true]) {
    const r = pianoReduction(piece, { easy }), name = `${piece.title} - piano${easy ? ', easy' : ''}`;
    printed(paged({ score: r.score, name: 'Piano' }), { path: to(`${name}.pdf`) });
    writeSound(to(`${name}.wav`), r.score.render({ sampleRate: 48000 }));
    tell(name, r.changes, r.findings);
}
if (wanted('practice')) {
    const piece = assembly();
    for (const p of piece.parts) writeSound(to(`practice - ${p.name}.wav`), practiceTrack(piece, p.name, { tempo: [0.6, 0.8, 1] }));
    writeSound(to('practice - Viola, to play yourself.wav'), practiceTrack(piece, 'Viola', { own: 'none', tempo: 0.8, clicks: true }));
}
if (wanted('studies')) for (const [instrument, level, what] of [['piano', 3, 'left hand jumps'], ['piano', 7, 'left hand jumps'], ['piano', 6, 'thirds'], ['violin', 4, 'string crossing'], ['cello', 5, 'slurs'], ['clarinet', 5, 'arpeggios'], ['horn', 3, 'long notes']]) {
    const s = study({ instrument, level, what }), name = `study - ${instrument} ${level} - ${what}`;
    printed(paged({ score: s.score, name: s.score.parts[0].name }), { path: to(`${name}.pdf`) });
    writeSound(to(`${name}.wav`), s.score.render({ sampleRate: 48000 }));
    tell(`${name}: ${s.trains.share} of the notes, in ${s.key}, at ${s.tempo}. ${s.tip}`, s.changes, s.findings);
}
fs.writeFileSync(to(`what was done${asked.length ? ` - ${asked.join(', ')}` : ''}.txt`), said.join('\n'));
console.log(said.join('\n'));
