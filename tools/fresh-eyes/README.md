# Fresh Eyes

People watch short clips and try apps, and say what they see. An agent cannot
see motion or hear sound as a person does, so this is where it finds out what a
person saw.

One computer keeps everything and the others only run the app:

    bro-server --grant declared tools/fresh-eyes          # the computer that keeps it
    bro tools/fresh-eyes                                  # everybody else

The first screen asks for the server's name once. A person types their own name,
picks something to do and gets one card at a time:

- **one clip**: does it look, move and sound real, from "Clearly fake" to
  "Completely real";
- **two clips of one subject**, side by side: which looks, moves and sounds more
  real. The clip under the mouse is the one heard;
- **an app to try**, with something to do in it: did they manage it, and how was
  it to use.

Clicking on a clip stops it there and asks what is wrong: the answer keeps the
words, the time and the place. In an app, what they type is kept with a picture
of the app at that moment.

Nobody is told which clip is which, or that some may be footage of the real
thing. Each person has their own order, and sides are mixed. About one card in
six is a clip card they had before, which tells how steady their answers are.

## What runs where

A clip is fetched whole and played on the person's own computer, so they judge
the clip and not a stream of it. An app runs on the server's computer
(`host.js`, in a `bro-headless` of its own) and is shown through `bro.remote` at
2560x1440, 60 frames a second and up to 150 Mbit/s. That goes over ssh, so the
person's computer needs a key the server accepts, and `broremote` has to be on
the server's PATH. Somebody with such a key can do anything that user can.

The server answers anyone on the local network, without a password. It starts
only the workshop's own apps. The database and clips are in the app's data folder
(or the one after `--data`), hold people's names, and stay out of git.

## For an agent

    bro-headless --grant declared,files tools/fresh-eyes tools/fresh-eyes/add.js -- --server <host> \
        --study creek --title "Life at the creek" --subject heron --from creek-41023c9b <file>...
    bro-headless --grant declared,files tools/fresh-eyes tools/fresh-eyes/add.js -- --server <host> \
        --study first-look --title "Try these" --app demos/orrery --name Orrery --ask "Find Saturn and look at it from above"
    bro-headless --grant declared tools/fresh-eyes tools/fresh-eyes/report.js -- --server <host> [--study <name>]

`add.js` brings every clip to one size and compression (with ffmpeg), so that
quality of file gives nothing away. `--from` says what made it, or `real`.

`report.js` prints what each person said, how clips did beside each other, how
often people agree with each other and with themselves, and a picture of every
moment somebody pointed at. There is no overall score: where people do not agree
with themselves, their answers say little.

`server.js` keeps the database, `store.js` asks it, `core.js` picks cards and sums
up, `main.js` is the page.
