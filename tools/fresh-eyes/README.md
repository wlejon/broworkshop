# Fresh Eyes

People watch short clips and say what they see. An agent cannot see motion or
hear sound as a person does, so this is where it finds out what a person saw.

    ../bro/build/Release/bro.exe tools/fresh-eyes

A person types their name, picks a study and gets one card at a time:

- **one clip**: does it look, move and sound real, from "Clearly fake" to
  "Completely real";
- **two clips of one subject**, side by side: which looks, moves and sounds more
  real. The clip under the mouse is the one heard.

Clicking on a clip stops it there and asks what is wrong: the answer keeps the
words, the time and the place. Slow motion is a quarter speed.

Nobody is told which clip is which, or that some may be footage of the real
thing. Each person has their own order, and sides are mixed. About one card in
six is one they had before, which tells how steady their answers are.

## For an agent

    bash tools/fresh-eyes/add-clips.sh <study> "<title>" <subject> <from> <file>...
    ../bro/build/Release/bro-headless.exe tools/fresh-eyes tools/fresh-eyes/report.js [-- --study <name>]

`add-clips.sh` (needs ffmpeg) brings every clip to one size and compression, so
that quality of file gives nothing away. `<from>` says what made it, or `real`
for real footage. Clips that share a `<subject>` are compared.

`report.js` prints what each person said of each clip, how clips did beside each
other, how often people agree with each other and with themselves, and a picture
of nine frames around every moment somebody pointed at. There is no overall
score: where people do not agree with themselves, their answers say little.

Studies, answers (one JSON line each, only ever added to) and those pictures are
in the app's data folder, `%APPDATA%\fresh-eyes\data` on Windows, or the one
given as `-- --data <folder>`. They hold people's names, and stay out of git.

`core.js` picks cards and sums up, `store.js` has the files, `main.js` the page.
