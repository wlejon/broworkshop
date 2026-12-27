# Fresh Eyes

People look at what agents make and say how well it does what it was made for.
That tells which methods and tools get there. The question is never whether a thing
looks real, and any style of 2D or 3D world will do.

Every brief has a **purpose**, which stands above the thing: what it is for, and what it
should do to whoever sees it. Good work is easy to like; what helps is hearing
that a thing, good or not, isn't what was wanted.

One computer keeps everything and the others only run the app (without `--host` it answers
only to itself):

    bro-server --grant declared tools/fresh-eyes -- --host 0.0.0.0   # the computer that keeps it
    bro tools/fresh-eyes                                             # everybody else

The app asks for a name once (and the server's address, unless `--server <address>`
or `place.js` in a packed copy gives it). Then one thing at a time fills the window, with its questions right under it,
five stars each. When all have stars the next thing comes.
**Back** goes to earlier ones, whose stars can be changed; **Skip** leaves a thing
without any. When there is nothing left the app waits, and new things show up by themselves.

Things are never set against each other. Only when a brief says that its things are
`alike`, versions of one thing, do they come together, up to ten, each with its own
stars. Scrolling on one, or a click, makes it large, and the others line up beside
it in a strip, where a star marks those that have theirs. Scrolling on the large one
zooms into it; scrolling back brings all of them back, and one in the strip takes its place.

- **Images** and **clips**: scroll to zoom, drag to move; clips can be slowed.
- **3D models**: they turn slowly by themselves; drag to turn, scroll to get closer.
- **Apps**: used as they are, with something to do in them.

Clicking a spot says "I like this" or "I don't like this" about it, with words
if they want. In an app, what they type is kept with a picture of it.

Nobody is told how a thing was made. The things of one brief follow each other, in the
order they were added, and do not come back later; the briefs come in each person's own
order, with images, clips, models and apps taking turns. A person's latest stars for a thing are the ones that count.

## What is asked

A **measure** is one question in the words people read, and what each number of
stars says. Every brief has one or two of its own, what its purpose comes down to,
plain enough that nobody has to make up what is meant: "How cute is it?", not "How
well does it do that?". How well the thing is made is asked besides (`rules.js`).
A brief cannot change its questions once it is there: its answers were given to
those words.

## What runs where

Images, clips and models are fetched whole and shown by the person's own computer.
So do apps: each runs beside Fresh Eyes in a `bro-headless` of its own (`apps.js`, `host.js`),
where its crash is not ours, and is shown through `bro.remote` over a local socket. An app
is one of this workshop's, and none of these is ever fetched from the server.

`pack.sh <server address> <out folder> [<key file>]` makes the copy for other people's Windows computers, with
the apps the server has at that time. An app that was added later is not shown to
somebody whose copy lacks it. Their answers say which version of an app they tried
(`version`, the git tree of its folder).

## Apps to install

A copy packed with a key can also bring whole apps to the computer, start them, renew them and
take them away (`installed.js`). Each runs on the copy's own engine; Windows is told of none. What an
app keeps for the person stays when it is removed. To offer one, with `shelf.jpg` as its picture
and an `id`, a `description` and a `version` in its `bro.json`, and if it likes a `shelf` there with
`facts` (a few words each: how many play, whether there is a clock) and `how` (it goes, in a few steps):

    tools/fresh-eyes/pack-app.sh demos/orrery http://<address>:8765/apps/ <key file> <folder>

and copy what is in the folder into `apps/` of the server's data folder, `index.json` last.
Once an installed app is closed its card asks whether they would play it again, with a line for
more. `curl http://<address>:8765/played` reads what they said, each with the app's version.

An app is only ever taken when its signature is by the key the copy was packed with.

The server answers anyone on the local network, without a password, and starts nothing. The database and files are in the app's data folder
(or the one after `--data`), hold people's names, and stay out of git.

## For an agent

    BRO_SCRIPT_SETTLE_MS=0 bro-headless --grant declared,files tools/fresh-eyes tools/fresh-eyes/add.js -- --server <address> <what.json>
    bro-headless --grant declared,files tools/fresh-eyes tools/fresh-eyes/look.js -- <model.glb> <picture.png>
    bro-headless --grant declared tools/fresh-eyes tools/fresh-eyes/report.js -- --server <address> [--brief <id>]

`add.js` says what `what.json` holds: the purpose, the brief with its conditions in full, and for
every item the method, the tools and the minutes it took. (Without the variable a script
has 30 seconds, which is too little for a set of clips.) Things that answer the
same brief under the same conditions can be compared; others cannot.

`report.js` prints, for each measure by itself, the stars every thing and every
method got, who skipped it, and a picture of every spot somebody pointed at. There is no overall score.

A brief whose question tells nothing more can be put away: people no longer see it, its files
and answers stay, and `report.js --brief <id>` still reads it. `false` brings it back:

    curl -d '{"id":"<id>","away":true}' http://<address>:8765/away

`server.js` keeps the database, `store.js` asks it, `core.js` picks cards and sums up,
`views.js` shows things, `set.js` lays out several, `main.js` is the page. `shelf.js` is the page of
apps to get and open; `openShelf(source)` in `main.js` puts its button in the corner, where `source`
gets, opens and removes them.
