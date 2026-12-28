# Aloud

Coding agents say short things aloud: what is finished, what needs an answer, what broke.
One computer makes the speech, and any that run the app hear it.

    # the computer that speaks (loopback only without --host; there is no password)
    bro-server --grant declared --grant files apps/aloud -- --model <Qwen3-TTS customvoice folder> --host 0.0.0.0
    # where it is heard
    bro apps/aloud

An agent speaks with one request:

    curl -s http://<computer>:8775/say -d '{"from":"halo","kind":"done","text":"The tests have passed."}'

`from` is the computer the agent is on. It is said first ("Halo here."), and each has one
voice, always the same. `kind` is `done`, `question`, `trouble` or `note` (the default), and
`text` up to 600 characters. `mood` is how it is said: `"glad"`, `"sad"`, `"cross"`,
`"worried"`, `"surprised"` or `"disgusted"`, or how much of each, as
`{"glad":1.2,"surprised":0.5}`; without it the kind has a little of its own. The answer is
`{ id, listeners, waiting }`. With no listener nothing is made: the text is kept, shown to
whoever comes later, and said if they ask. `GET /` tells the listeners, the voices, the moods
and who has which voice.

Files can come with it: pictures, films, sounds, or anything else up to 300 MB each.

    curl -s -T picture.png http://<computer>:8775/file/          answers {"file":"0a1b2c3d4e5f-picture.png"}
    curl -s http://<computer>:8775/say -d '{"from":"halo","text":"This is how it looks now.","show":["0a1b2c3d4e5f-picture.png"]}'

The app fetches each whole to the computer it runs on (`things` in its data folder) and shows or
plays it there, full screen if asked. `"quiet":true` writes a message without saying it.

"Clear" takes away what is on the list. "History" has everything there ever was, by day, the newest
or the oldest first, by who said it or by a word in it. The service keeps it in its data folder
(`said.jsonl`, `files`).

The voices are designed: `voices.js` describes each in words, and `make-cast.js` makes
`cast.json` of them with the voice design and base models. The moods are directions among
voices derived from CAMEO recordings (SUBESCO, Emozionalmente, JL corpus and Oréau; CC BY 4.0
and CC0).

Closed, the app stays in the tray, and it can start with the computer. What was said while nobody
was there (no key or mouse in the minute after it) puts a red dot on the tray icon and a counted
taskbar button beside it until the window is opened. There, what came since it was last looked at
has a dot, until it is pointed at or "Play all" says it. When it has been quiet, a soft low button
sound comes before a voice. It has a volume for all
and one for each, whose voice can be changed there; mute; pause, skip and again; speed at
the same pitch; the device it plays on; quiet hours, in which it is only written; and a
ceiling no voice gets above, after all are brought to the same loudness.

| File | |
|---|---|
| `said.js` | what waits and what was said: one at a time, stopped if a take does not end |
| `cast.js`, `cast.json` | the voices and moods, as the model takes them |
| `away.js` | what was said while nobody was there, and the mark that says so |
| `server.js`, `serve.js` | the model and the listeners' WebSocket on the port after `--port`; HTTP on `--port` (8775) |
| `kept.js` | every message there was, and the files |
| `link.js`, `player.js`, `sound.js` | the listener's socket, its queue, and loudness and speed |
| `main.js`, `settings.js` | the window, and what it remembers |
| `past.js`, `things.js` | the history, and the files that came with a message |
