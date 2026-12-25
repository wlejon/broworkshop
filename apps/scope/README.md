# Scope

A recording (`.wav`, `.flac`, `.mp3`, a `.csv` or other table) or the microphone, seen over time, as a
spectrogram and as a spectrum together. It is the page of [lib/signal](../../lib/signal/README.md).

- **Start.** Open a file, one of the last ones or an example, record, or tune a controller without any recording.
- **Save** writes all of the recording or the selection, as it is or filtered, as `.wav` or, of a table, `.csv`. A recording that was
  not saved has a dot at its name, and is not left without a question. Space plays and stops, Ctrl+O opens, Ctrl+S saves.
- **Look.** Drag over the upper two plots to select, wheel to go nearer, shift and wheel to go along. The spectrum,
  the questions and what is heard are of the selection, or without one of what is seen. While the microphone records the last four seconds are shown.
- **The box** takes what one wants done or to know: “remove the hum”, “cut above 5 kHz”, “play the first 2 seconds”, “zoom to 2 to 3 s”, “go to the last clap”,
  “what note is it?”, “when was it hottest?”, “compare with heat”. The reply is below it, with what was taken for granted; what it does not take it refuses, and says what it does.
- **Findings.** Analyse lists what `study` finds, a row each: what, how much, and a badge where it is a fault of the recording. A row opens to its figure
  and has the whole sentence as its tooltip; a question puts what bears on it first. Frequencies and times are marked in the plots.
- **Filter.** *Take it out* at a hum that was found filters away just its lines, 3 Hz about each. Or choose a kind, then drag the ring (where the pass band ends), the square (where the stop band begins, and
  how deep) or the curve itself. The filtered signal is drawn over the other; heard, it changes when the drag ends. What is sampled too slowly to be heard
  is played faster, and the status line says how much.
- **Control.** A plant as a numerator and a denominator, highest power first, with dead time. The ringed pair of poles is dragged
  (or moved by the arrow keys), and kp and ki are those that put it there; kd is given. Blue crosses are all the closed loop's poles, grey ones the plant's.
  The answer to a step and then to a push is below. `Tune` finds gains by `tunePid`. From a table with two columns of numbers the plant can be found, as a
  first order with dead time.
- **Compare.** The signal and another channel or column, or another recording begun at the same time: where the two go together, how much later
  the second comes and how sure that is, gain and phase. With the speed of what travels and the distance between two microphones, the angle it comes from.
- **Rotation.** A machine that changes its speed, by times a turn: which orders stand out, at which speed each is largest, and what rings.
  The speed comes from pulses in another column, from a column in turns a minute, or from the strongest moving line in the signal, whose order you give.
- **Report.** All that was found since the recording was opened, with its figures, as a page to look through and save as PDF or HTML.

A `.wav` keeps its own rate, and each of its channels is a column. Other sound files are mixed to one channel at the rate the engine plays at.
In a table the column of times is one of dates or one called `time`, `t` or `seconds`; without one, samples count as a second apart.
Questions, spectra and the filtered line take at most 2^20 samples at once, and say so.

| File | What |
|------|------|
| `main.js` | the page: selection, hearing, asking, recording |
| `sources.js` | files, tables and examples as recordings |
| `wav.js` | `.wav` files, 8 to 32 bits and floats |
| `wishes.js` | a sentence as what the page is to do, or as a question |
| `rows.js` | a finding as a row |
| `report.js` | what was found as a document, by `lib/report`'s page |
| `draw.js` | the trace and the spectrogram, and the axes |
| `curve.js` | the spectrum with the filter's curve and handles |
| `loop.js` | the loop, its poles and its answer |
| `agent.js` | the page as `scope`, to be driven from outside |

`bash scripts/validate.sh apps/scope` runs the tests; they play nothing.
