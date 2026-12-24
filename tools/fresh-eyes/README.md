# Fresh Eyes

People look at what agents make and say which they like. What wins tells which
methods and tools make things that look good. The question is taste, in any style
of 2D or 3D world, not whether a thing looks real.

One computer keeps everything and the others only run the app:

    bro-server --grant declared tools/fresh-eyes          # the computer that keeps it
    bro tools/fresh-eyes                                  # everybody else

The first screen asks for the server's address once, and a name. Then things made
to one **brief** come up two at a time, and the person says which they like more.
A lone thing, or an app, comes up by itself and is given one of five steps. When
there is nothing left the app waits, and new things show up by themselves.

- **Images**: scroll to zoom, drag to move, both sides together.
- **Clips**: the same, with slow motion.
- **3D models**: drag to turn, scroll to get closer, both sides together, in one light.
- **Apps**: used as they are, with something to do in them.

Clicking on a thing says "I like this" or "I don't" about that spot, with words
if they want. In an app, what they type is kept with a picture of it.

**Not for me** drops a brief for that person. It says nothing about how good the
thing is, so that nobody has to click a rating to get rid of something.

Nobody is told how a thing was made. Each person has their own order, and sides
are mixed. One card in eight is one they had before, which tells how steady their
answers are.

## What is asked, and what is never shown

`rules.js` holds both. A **measure** is one question in the words people read, for
a thing alone and for two side by side. A brief may name its own, and cannot
change them once it is there: its answers were given to those words. With none
named it is "How much do you like looking at it?".

The server refuses insects and gross things by the words of a brief and of what
is said about an item. It cannot see a picture: whoever adds one looks at it first.

## What runs where

Images, clips and models are fetched whole and shown by the person's own computer.
An app runs on the server's computer (`host.js`, in a `bro-headless` of its own), so
its crash is not theirs, and is shown through `bro.remote` at 2560x1440, up to 60
frames a second and 150 Mbit/s. That goes over ssh: the person's computer needs a key
the server accepts, and `broremote` has to be on the server's PATH. Somebody with
such a key can do anything that user can.

The server answers anyone on the local network, without a password. It starts
only the workshop's own apps. The database and files are in the app's data folder
(or the one after `--data`), hold people's names, and stay out of git.

## For an agent

    bro-headless --grant declared,files tools/fresh-eyes tools/fresh-eyes/add.js -- --server <address> <what.json>
    bro-headless --grant declared tools/fresh-eyes tools/fresh-eyes/report.js -- --server <address> [--brief <id>]

`add.js` says what `what.json` holds: the brief with its conditions in full, and for
every item the method, the tools and the minutes it took. Things that answer the
same brief under the same conditions can be compared; others cannot.

`report.js` prints, for each measure by itself, what every item and every method won
and lost, how often people agree with each other and with themselves, and a picture
of every spot somebody pointed at. There is no overall score.

`server.js` keeps the database, `store.js` asks it, `core.js` picks cards and sums up,
`views.js` shows things, `main.js` is the page.
