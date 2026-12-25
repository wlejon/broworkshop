# apps/film: a film editor

Everything it does to a film is a function of [`lib/film`](../../lib/film/README.md), and what it
saves, a `.film` file, is that library's data as JSON: a script can write one, and this can
open it. `bro apps/film -- mine.film` opens a film; the last one is there again at the start,
saved or not.

Drop videos, pictures, sound, `.html` pages and `.srt` or `.vtt` captions on it. The first video
sets the size and the frame rate, unless they were chosen before. Without a film the last ones are listed, as they are in the
film's menu.

Export writes `.mp4`, `.webm` or `.mov` at the film's size, or a `.gif` of 480 pixels and about 12 frames a second.

Over the picture are the film's name, whose menu has the files, undo and redo, Check and Export. Over the tracks are
the tools: Add, Split, Delete, Title, Transition, and "⋯" for every command. Beside the picture is what is chosen:
a clip, a track, or with nothing chosen the film's own size and loudness (I hides it).
Leaving a film that is not saved asks first.

## Cutting

| With the mouse | What |
|----------------|------|
| drag a clip | move it; with Alt slip it, with Ctrl slide it |
| drag an edge | trim; with Ctrl everything after goes along |
| drag the cut between two clips | roll it |
| wheel, with Shift, with Ctrl | up and down, along, zoom |
| the eye or speaker, the lock, the name of a track | hide or mute, lock, its level and what it gives way to |

While an edge moves, the viewer shows the frame at it. Escape takes a drag back.

| Key | What |
|-----|------|
| Space, J K L | play; backwards, stop, faster |
| arrows, with Shift | a frame, a second; up and down to the cuts |
| S, Q, W | split what is chosen, or else the pictures, here; trim the start, or the end, to here and close up |
| Delete, Shift+Delete | leave a gap, close it |
| D, Shift+D, T | dissolve at the nearest cut, another transition, a title |
| B, Shift+B | mark the beats of the music, move the cuts to them |
| Ctrl+P | every command with its key |

A chosen clip has its properties beside the picture: drag a name to change its number, the diamond puts
a key at the playhead (right-click a row with a key for the way to the next). In the viewer it is moved, sized
and turned by hand, and cropped by the bars at its edges. Its Colour tab has wheels, a curve for all
colours and one for each, and a `.cube` table with how much of it.

A file that is not where it was is told of beside the film's name; "Find it…" asks where it is now, and takes the
others that are gone from the same folder. One that comes back is seen when the window is gone back to.

The sound is mixed by a worker after an edit; until that is done the one before is heard.

Check lists black frames, gaps, flashes, captions too fast to read, clipped sound and the rest,
and goes to one when it is clicked. The line beside the time is the loudness now, its mark the target.

## Files

| File | What |
|------|------|
| `main.js` | the film, undo, files, long work |
| `actions.js` | the commands and keys |
| `timeline.js`, `viewer.js` | the tracks and the picture, and the mouse on them |
| `inspector.js`, `pads.js` | the properties; the colour wheels and the curve |
| `palette.js`, `look_worker.js` | the command box and menus; waveforms and thumbnails |

## Films made by scripts

`examples/lean.js` makes "The lean", forty seconds on why days in June are longer than in December.
Its pictures, 3D scenes and music are worked out by the files in `examples/lean/`. The line that runs
it is at its top; the film, a contact sheet, what the check says and `lean.film` for the editor go
to `tests/out/film-lean`.

Three more are spoken, about a minute each, and laid out by the words: `examples/making.js` speaks
the script with `localVoice` (`--silent` leaves only the time it would take, `--made` speaks "Gerald" with
voices of `lib/sing`), checks the film, and writes the sheet and the video.

| File | Film |
|------|------|
| `examples/lock.js` | "How a lock keeps out": a pin tumbler lock of `bro.cad` solids, cut open, on warm paper |
| `examples/birthday.js` | "The birthday problem": moving type, pairs, an equation over the days that people take, and a chart, bright and flat |
| `examples/bench.js` | "Gerald": two people, a bench and a lemon tree in the rain, played from a script in words by `lib/film/animate`, in water colour |

`examples/late.js` makes "Late", three quarters of a minute without a word, also played by `lib/film/animate`: a woman in ink
and her shadow, the one thing in colour, which does as she does, only later. The tune does the same.

Three are explainers of `lib/film/explain`: their whole script, words and pictures, is the text at the top of `board.js` in
their folders. `examples/explaining.js` gives them voice, music and the sound of the pencil.

| File | Film |
|------|------|
| `examples/hashmap.js` | "What a hash map does", on a dark board: names, a hash function, boxes that fill and grow |
| `examples/sky.js` | "Why the sky is blue", on paper: the sun's light in the air, and two waves among molecules |
| `examples/gps.js` | "How GPS knows where you are", three minutes in the colours of a sea chart: circles to scale, a clock that is wrong, and what relativity does to those in orbit; `gps/sums.js` works out every number |

Two are tours of other apps, made by `lib/film/tour`: the app in use, with a drawn pointer, a voice and captions. They run as
the script of the app they show; the line is at the top of each. What they make goes to `tests/out/tour-house` and `tests/out/tour-robot`.

| File | Film |
|------|------|
| `examples/tour_house.js` | "House": plans from a sentence, a wall pulled, a room stood in, a walk, a question |
| `examples/tour_robot.js` | "Robot": boxes stacked by a sentence, the strips under the motion, the hand dragged, a no and its reason |

Tests: `tests/test_film_app.js` and `tests/test_film_examples.js`, run by `bash scripts/validate.sh --tests apps/film`. They write
to a temporary folder and play nothing.
