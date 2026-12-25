# Score

A notation editor over `bro.score` (bro's `docs/score-api.js`). Run it with `bro apps/score`, or
`bro apps/score <file>`.

- **The strip** over the page has Write, and what can be done with what is chosen: note values, signs, loudness and more
  for notes; time, key, tempo, clef and repeats for bars. With nothing chosen it is for the piece: its time, key and tempo,
  and Transpose, which moves all the music with its chords to another key.
- The menu under the score's name has New, Open, Save and the last files. **New** asks for the title, who it is for, time, key and tempo.
- **Writing**: a new score is ready for it; the pen or N shows the caret and puts it away. 3 to 7 set the value from sixteenth to whole, `.` a dot, A to G write,
  Shift with a letter adds to the chord, 0 is a rest, `+` `-` `=` sharpen, flatten and make natural.
  Ctrl+3 begins a triplet. A click on the staff writes there. Bars are added at the end.
- **A MIDI keyboard**: the MIDI button listens; while writing, keys held together are a chord.
- **Choosing**: click a note, Shift for a stretch, Ctrl for one more, a drag for a box, a click beside the notes
  for a bar. Arrows move notes along the key, with Alt by
  semitones, with Ctrl by octaves; so does dragging them.
- **Text**: Ctrl+L types lyrics (space for the next note, a hyphen within a word; a pasted line goes to the notes word by word), Ctrl+K a chord symbol,
  Ctrl+T words. A click above the music types the title, at the right the composer.
- **Parts**, at the side: instruments, loudness, Mute and Solo, place from left to right; the menu "⋯" shows one part alone on the page.
  They sound with bro's own instruments, or those of a SoundFont.
- **Playing**: Space plays from what is chosen, and the page follows.
- **Perform** (Ctrl+E): the piece is played by `lib/perform`, in the style that suits the instruments or the one chosen
  there. The panel lists what was decided for the chosen bar, or for all, and why. The button beside a decision plays it
  otherwise, which is a mark in the score such as `=rubato 0.2`; one can also be typed as words. "Melody" gives the tune
  to the chosen part. The timing can be saved as MIDI.
- **Mix** (Ctrl+M): the parts that are heard, mixed by `lib/mixdown` in a hall and at a loudness; played, or saved as a
  WAV. Each part shows its gain and place, and the rest when pointed at.
- **Files**: MusicXML, .mxl, the text form and JSON are opened and saved; MIDI and ABC are opened, and written as copies.
  Ctrl+P prints the score to PDF, the menu of a part that part alone. Bars at the end where all parts rest are left out.

F1 lists every key, narrowed by a few letters.

## For an agent

`edit.js` needs no page. Each call is one step to undo, leaves every bar full, and throws and changes nothing
when it cannot be done. In the running app the same object is `scoreApp.edit`.

```js
import { Edit } from '/app/edit.js';

const edit = new Edit(bro.score.create({ parts: ['Flute', 'Cello'], key: 'G', time: '3/4', bars: 8 }));
let p = edit.enter({ part: 0, bar: 0, at: 0 }, { notes: ['D5'], base: 4 });   // p: where the next one goes
p = edit.enter(p, { notes: ['G4'], base: 8, dots: 1 });
edit.slur([{ part: 0, bar: 0, at: 0 }, { part: 0, bar: 0, at: '1/4' }]);
edit.setTime(4, '4/4');
edit.change('Two things', () => { edit.dynamic({ part: 0, bar: 0, at: 0 }, 'mf'); edit.setKey(4, 'D'); });
edit.score.write('tune.musicxml');
```

A place is `{part, bar, voice, at}`: `at` is a length into the bar, `voice` 4 times the staff and 0 to 3.

| What | Calls |
|------|-------|
| notes | `enter` `addNote` `remove` `setValue` `tuplet` `grace` `tie` `slur` |
| pitch | `move` `setPitch` `alter` `respell` `pitchFor` |
| signs and words | `toggle` `dynamic` `hairpin` `words` `pedal` `chord` `lyric` `fingering` `tremolo` |
| bars | `setTime` `setKey` `setTempo` `setClef` `insertBars` `deleteBars` `upbeat` `setBar` |
| parts | `addPart` `removePart` `movePart` `setPart` `setTitle` `transform` |
| stretches | `span` `barsSpan` `copy` `cut` `clear` `paste` `repeat` `placesIn` |
| steps | `change` `undo` `redo` `find` `step` |

The app has `scoreApp.open(path)`, `save(path)`, `print(path, part)` and `run(id)` for the actions in `actions.js`.
`scoreApp.how.performance` is the piece as it is played, `how.set(decision, value)` overrules one of its decisions,
`how.midi(path)` writes it; `await scoreApp.mixer.run()` mixes, and `mixer.save(path)` writes the WAV.

| File | What |
|------|------|
| `edit.js`, `bars.js`, `clip.js`, `lane.js` | the operations; `lane.js` keeps a voice of a bar full |
| `main.js`, `actions.js` | the app, its files and keys |
| `page.js`, `tools.js` | the page and the mouse, the strip, the fields and menus |
| `parts.js`, `player.js` | the parts and their sliders, playing, the MIDI keyboard |
| `how.js`, `mixer.js` | the panels for how it is played and for the mix |

Tests, which make no sound: `bash scripts/validate.sh --tests apps/score`.
