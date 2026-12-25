# lib/film: making films by code

```js
import { newFilm, addMedia, addTrack, append, setEnter, probeMedia, Pool, renderFilm, checkFilm } from '/lib/film/index.js';

let film = newFilm({ width: 1920, height: 1080, fps: 25 }), take, song, pictures, music, ids;
[film, take] = addMedia(film, probeMedia('take.webm'));
[film, song] = addMedia(film, probeMedia('song.ogg'));
[film, pictures] = addTrack(film, 'picture');
[film, music] = addTrack(film, 'sound', { gain: -6 });
[film, ids] = append(film, pictures, { media: take, from: 2, len: 75 }, { media: take, from: 9, len: 50 });
[film] = append(film, music, { media: song, len: 125, fadeOut: 25 });
film = setEnter(film, ids[1], { kind: 'dissolve', len: 12 });

const pool = new Pool();
const { findings } = await checkFilm(film, pool);
await renderFilm(film, 'out.webm', { pool });
```

A film is plain data, and every function that changes one gives a new film. Media paths are
relative to the pool's `base`. The app needs the `files` permission to read and write outside
its own folders. `apps/film` is an editor over the same data.

## The data

`film.js` says it in full. Tracks are of kind `picture`, `sound` or `captions`, the last
painted on top. A clip has `at` and `len` in whole frames and `from`, where it begins in its
file, in seconds.

| On a clip | What |
|-----------|------|
| `media`, or `kind: 'text'` / `'colour'` | what it shows; media are `video`, `image`, `sound`, `html`, `canvas`, `scene` (`media.js`) |
| `speed` | a number, negative to go back, or keys |
| `x`, `y`, `scale`, `rotate`, `opacity`, `blur`, `crop`, `fit`, `blend` | where and how; `x`, `y` are parts of the picture's size from its middle, `fit` is `contain`, `cover`, `fill` or `none` |
| `grade` | exposure, temperature, contrast, lift, gamma, gain, curves, saturation, a `.cube` (`colour.js`); a film has one too |
| `text`, `style`, `animate` | titles: letters, words or lines that `rise`, `fade`, `type`, `focus` ... (`text.js`) |
| `enter`, `leave` | transitions: `{ kind, len, align }`, kinds in `TRANSITIONS` (`stage.js`) |
| `gain`, `pan`, `fadeIn`, `fadeOut` | its sound; `gain: null` is without |

Any of these but the transitions, `fit`, `blend` and the fades may be keyed:
`{ keys: [{ t, v, e }] }`, `t` in frames from the clip's first, `e` the way to the next key, a
name in `EASES` or four numbers as in CSS (`ease.js`).

## Edits

`edit.js`. An edit asked to go too far goes as far as it can; none leaves clips over one
another, or uses more of a file than there is (`validate(film)` lists what is broken).

| Call | What |
|------|------|
| `place`, `append`, `duplicate`, `montage` | put clips in; give `[film, id]` or `[film, ids]` |
| `split`, `trim`, `rippleTrim`, `roll`, `slip`, `slide`, `move` | cut and shift them |
| `lift`, `extract`, `closeGap`, `cutOut`, `crop` | take out, with or without closing up |
| `retime` | speed; the clip becomes as long as that takes |
| `setClip`, `setAt`, `key`, `setEnter`, `setLeave`, `setTrack` | properties and keys |
| `cropClip` (`stage.js`) | crop a picture, what is left staying where it is and as large |
| `detachSound`, `snapCuts`, `setMarkers` | a video's sound on its own; cuts to beats |
| `splitCut(film, id, by)` | cut the sound `by` frames after the picture (L), or with less than 0 before it (J); gives `[film, by]` as far as the files went |

`all: true` moves the other tracks and markers along; `locked` tracks stay.

## Seeing and hearing it

| Call | What |
|------|------|
| `evaluate(film, frame)` | what there is at a frame, as data |
| `new Stage(pool, { width }).show(film, frame)` | the frame on `stage.canvas` |
| `mixFilm(film, pool)` | the sound: 48 kHz stereo samples, ducked, at the target loudness |
| `new Mixer().mix(film)` | the same made in a Worker; null when a later call took its place |
| `new Player(stage)` | plays both, by the sound's clock |
| `renderFilm(film, path, { pool })` | `.webm`, `.mp4`, `.mov`, or `.gif` without sound (`every: 2` takes each second frame, `scale` makes it smaller); to the frame and the sample |
| `checkFilm(film, pool)` | `findings`: black frames, gaps, flashes, missing files, transitions without handles, captions too fast or wide, titles too fast or outside, text too small to read (in titles, captions and drawings; not in pages), clipped sound, jumps and silences |
| `contactSheet(film, pool, { by: 'shots', mix, findings })` | the film as one picture that an agent sees whole; `savePicture(canvas, path)` |

`await pool.ready(film)` before a `Stage` is used on its own: it opens pages, scenes and
drawings. `mixFilm` works out the whole sound at once: a minute of stereo is 23 MB.

## Finding places to cut

`findBeats(pool.sound(media))` gives the tempo and the beats, `findOnsets` whatever begins,
`await findCuts(bro.media.openVideo(path))` the cuts in a video, all in seconds;
`beatFrames(film, clip, times)` turns them into frames of the film for `snapCuts` and
`montage`. `captionsFromWords` makes captions of timed words, parted at a clause and never
inside a number; `parseCaptions` and
`formatCaptions` read and write `.srt` and `.vtt`.

## Narration

```js
const voice = await localVoice() || silentVoice();
const takes = await recordScript('Every pin is [cut]cut in two.\n\n(0.8) The [key]key lifts them.', voice, { dir: 'narration' });
[film, said] = layNarration(film, voices, takes, { at: 30, holds: { key: 180 } });
[film, ids] = layToCues(film, pictures, [{ media: lock }, { media: cutaway, cue: 'cut', lead: 4 }], said);
[film] = captionNarration(film, said);
film = duckUnder(film, music, voices);
```

An empty line parts lines, `[cut]` is a cue at the word after it, `(0.8)` seconds of quiet
before a line. `said.cues` are frames of the film, to cut or key by; `said.words` are timed in
seconds. `holds` lets the voice wait for a picture instead, and `said.late` has the cues that
came too late for that. Each line is a WAV in `dir`, spoken again only when its text or voice changes.

A voice is `{ key, speak(text) }` (`voices.js`). `localVoice` makes one of the weights beside
this checkout: Qwen3-TTS, told in words how to speak, or Kokoro, with Parakeet to say when each
word is spoken; null without them. A cast of several voices shares what is loaded. `modelVoice(model, { key, aligner, ... })` takes any loaded model of
`bro.tts`. Without an aligner, words are timed by their length and the pauses in the sound.
`silentVoice` only takes the time. The system's voices (`speechSynthesis`) can be played but give
no samples, so a film cannot use them.

## Pages, drawings, 3D

A page's CSS animations are held at the clip's time; `window.seek(seconds, { params })` in it
does the rest. A drawing is a module with `draw(ctx, { t, width, height, params })`, a scene one
with `create(scene, info)` that gives `seek(t)`; `register(name, { draw })` does without a file.
Each must show the same for the same time, whatever was shown before.

## Moving drawings

`[film, id] = addMotion(film, kind)` gives media whose clips say everything in `params`; the head
of each file in `motion/` lists them. All are painted from the time alone.

| `kind` | What |
|--------|------|
| `type` | words that come at times of their own (`wordsSaid` takes them from a narration), as a poster that fills its box or as a paragraph |
| `counter` | a number whose digits roll, `value` keyed |
| `equation` | TeX that changes step by step, each part going to its new place; `motion/steps.js` makes the steps with `lib/algebra` (`workOut`, `equalSteps`), so that they are true |
| `code` | code that types itself in `lib/code`'s colours, edits where it stands, lit places |
| `diagram` | a `lib/diagram` that builds up, node after node, with a `focus` |
| `map` | a map of `bro.geo` with a view that moves, ways that are drawn, places that appear; it needs map data of your own |

They are modules with `draw(ctx, { t, width, height, params })`, so a drawing of your own can
call them for a part of its picture (`box`). `typesetTex` in `motion/typeset.js` lays TeX out for a
canvas. The check reads the size of all their letters but a diagram's, for which `small(params, width, height)` answers.

`apps/film/examples/lean.js` makes a whole film of these: drawings, two scenes, titles and music
of its own, checked and rendered.

## Characters

`animate/` draws people and things that act, from a script in words. It is imported on its own:

```js
import { createPlay, drawPlay, makePerson } from '/lib/film/animate/index.js';

const play = createPlay({
    script: `
        MIA comes in from the left to the bench. She sees the tree.
        MIA: Is this seat *taken*?
        TOM [points at the tree]: Yes. By *Gerald*.
        (0.5) MIA laughs. Meanwhile TOM smiles.`,
    cast: { mia: { she: true, person: makePerson({ hair: { kind: 'tail', colour: '#3a2733' } }) }, tom: { he: true, x: 190, seat: 88, person: makePerson({ cap: '#33475b' }) } },
    places: { bench: { x: -160 } }, things: { tree: { x: 40, y: -90, tall: 200 } }, takes,
});
drawPlay(ctx, play, t, { paint, things: { tree: (ctx, thing, { t }) => { /* about its foot, at 0, 0 */ } } });
```

Sentences come one after another, `while`, `as` or `meanwhile` with the one before. `*taken*` is the
word that is meant, `[rain]` a cue, `(0.5)` a pause. `WORDS` lists the verbs, `FEELINGS` the moods, `GESTURES` what
hands do. A script with something it does not understand throws, with the line and why. `takes` are the lines as
`recordScript` gives them, in the order of `linesOf(script, cast)`; without them each lasts about as long as it would.
A thing's `hold` is the gesture that carries it, `opened` the one for when it is open, and `lap` where it lies while
whoever has it sits. `play.lines`, `play.cues` (seconds), `play.players.mia.steps` and `play.end` are for shots, captions and sound.

| File | What |
|------|------|
| `motion.js` | `swing` and `track`: moves that draw back, go by an arc, go too far and settle |
| `people.js` | `makePerson`: hair, clothes, build; a figure of `lib/draw` seen from any side |
| `gait.js` | walking, running, jumping; a foot that is down does not slide |
| `follow.js` | hair, scarves, hems and cloth, worked out once in even steps |
| `speech.js` | lips from the sounds of a line and the times of its words; `madeVoice`, a voice of `lib/sing` that needs no weights |
| `perform.js`, `stage.js`, `play.js` | acts at their times, a script in words, the two together |
| `camera.js` | layers with parallax, `frameOn(play, t, names, 'medium')`, layers painted once |
| `texture.js` | water colour: `paints` for figures, `wash`, `bloom`, `paperOver` |
| `objects.js` | things that are thrown, carried, blown about, or pop up |

The look is `paint`'s, which gives a fill for each colour, and a figure's `shapes` give its outlines to be drawn
another way: `apps/film/examples/bench` is in water colour, `apps/film/examples/late` in ink and one flat red.

All of it is a function of time: any second may be asked for in any order. The first time one far on is
asked for, what trails is worked out up to there. Lengths are the play's: a grown person is some 460
high, the ground is y = 0, 1920 fit across the picture at zoom 1.

## Explainers

`explain/` makes a film from a text that says what is spoken and, under it, what happens on a board at which word:

```
# What a hash map does

(2) Her name goes into a [hash]hash function, and out comes a [sum]number.
    > ada "Ada" amber
    > hash: hash "hash" blue pill; ada -> hash
    > sum: send ada -> hash; n "262"; hash -> n
```

```js
import { boardOf, explain, readExplainer } from '/lib/film/explain/index.js';
const text = readExplainer(source), takes = await recordScript(text.script, voice, { dir });
const { film, said, late, small, sounds, tracks } = explain(text, takes, { path: '/app/my/board.js', board });
```

A line with `>` belongs to the paragraph over it: a cue and what happens there, or no cue for what happens as the
paragraph begins. Commands are parted by `;`:

| Command | What |
|---------|------|
| `ada "Ada" "36" amber pill` | a thing, or a change to one: name, second line, tone, shape (`TONES`, `SHAPES`) |
| `a -> b: label`, `-->`, `--` | an arrow, a dashed one, a line; laid out by `lib/diagram`, `flow down` for another way |
| `row box 8`, `row list "5" "2"` | numbered cells, or cells with something in them; a row can grow |
| `ada to box.6`, `swap list.0 list.1` | into a cell; two cells change places |
| `mark a box.2`, `mark` | light these and make the rest pale; all alike again |
| `send a -> b "1"` | something runs along the arrow |
| `draw sky sun=1 over 2` | a drawing of your own, its numbers going there in 2 seconds; `v "violet" at sky.note` puts a thing on it |
| `figure ten becomes thousand` | a figure of `lib/figure` turns into another |
| `a becomes b`, `drop a`, `clear`, `clear but box` | goes on under another name; away |

One thing moves at a time: what leaves, what makes room, what comes, then its name, letter by letter, when that word is
spoken. What stays keeps its identity and goes to its new place, so one picture turns into the next. `late` lists cues
that something was still moving at, `small` what is written smaller than 28 px of a picture 1080 high, on things and in
figures. What is on the board fills seven tenths of the picture's width when there is little of it, and is made smaller
to fit when there is much. Mistakes in the text throw, all at once and with their lines.

Drawings and figures come from a module of your own with `export const board = boardOf({ theme, drawings, figures })` and
`export const draw = board.draw` (head of `explain/board.js`); themes are `paper` and `slate`, or an object. `sounds` says
when the pencil draws, writes and moves, for a sound of it. `apps/film/examples/hashmap`, `sky` and `gps` are such films.

| File | What |
|------|------|
| `read.js`, `state.js` | the language; what is on the board after a command |
| `place.js`, `plan.js` | where everything is; what each thing does and when |
| `board.js`, `index.js` | drawing it; the film |

## Tours of an app

`tour/` films an app in use, from a text that says what is spoken and, under it, what is done to the app at which word:

```
# House

Let's ask for a [ask]bungalow for a couple.
    > ask: type "a bungalow for a couple, 80 m2" in #words; press Enter; wait until the plans are there
It comes back with a few [plans]plans.
    > plans: highlight #cards for 2; click the second plan; still plans
```

```js
import { makeTour } from '/lib/film/tour/index.js';
makeTour('house', text, {
    ready: () => desk.building,
    names: { 'the second plan': '#cards button:nth-child(2)' },       // a selector, or a function: an element, a box, [x, y]
    when: { 'the plans are there': () => !desk.busy },
});
```

The script runs in `bro-headless` as the script of the app that is filmed, `bro-headless --grant declared,files --seed 1 apps/house
apps/film/examples/tour_house.js`, and nothing is added to the app. Paragraphs, cues and pauses are an explainer's.

| Command | What |
|---------|------|
| `point X`, `click X`, `drag X to Y`, `scroll X down 6` | X is `"the words on it"`, a selector that begins with `#`, `.` or `[`, or a name of yours |
| `type "text" in X`, `press Ctrl+Z` | letter by letter, in place of what stood there; a key is shown as it is pressed |
| `zoom X`, `zoom X by 1.8`, `zoom out` | the picture goes nearer; it follows the pointer by itself |
| `highlight X as "words" for 3` | the rest is darker |
| `wait until C`, `watch until C` | the film leaves the app's time out, or goes on meanwhile; C is `X shows "words"`, `X is there`, `X is gone`, `settled` or a name of yours |
| `rest 1.5`, `still name of X` | seconds; a picture into a file |

The mouse goes where the pointer is drawn, by the same function: two strokes, the first a little too far or too short, along a
slight arc, slower for what is small. The app's clock goes on by one frame of the film at a time, and stands
outside of it in a wait, which lasts 0.6 s in the film with three dots by the pointer. So the same text gives the same film on any
machine, as far as the app does the same: `--seed` and `--date` of `bro-headless` see to its chance and its date.
A command that finds nothing to do it to, or whose control is covered, throws with its line.

What comes is a film like any other: the recorded window with keys on its size and place, the pointer and marks
as a drawing over it, the voice, the captions, and the app's own sound, lower while someone speaks. What the engine plays is recorded,
so an app that calls `startRecording` itself cannot be filmed. A `<select>`'s list and dialogs of the system are not in the picture.
`recordTour` gives the recording and its log, `tourFilm` the film of them. Into `tests/out/tour-<name>` go the film, `sheet.png`,
`findings.txt`, `<name>.film` and `stills/`, for a README.

| File | What |
|------|------|
| `read.js`, `hand.js`, `view.js` | the language; how a hand moves and types; the window on its stage |
| `record.js`, `overlay.js`, `compose.js` | playing and recording it; what is drawn over it; the film |

`studio.js` is what scripts that make films share: the voice that their flags ask for, the check, the sheet and the video.

Tests: `tests/test_*.js`, run by `bash scripts/validate.sh --tests 'lib/film/tests/*.js'`. They
make their pictures and sounds themselves, and play nothing.
