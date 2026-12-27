# Aloud

Coding agents say short things aloud: what is finished, what needs an answer, what broke.
One computer makes the speech, and any that run the app hear it.

    # the computer that speaks (loopback only without --host; there is no password)
    bro-server --grant declared --grant files apps/aloud -- --model <Qwen3-TTS customvoice folder> --host 0.0.0.0
    # where it is heard
    bro apps/aloud

An agent speaks with one request:

    curl -s http://<computer>:8775/say -d '{"from":"brass","kind":"done","text":"The tests have passed."}'

`from` is the name it is shown and heard under, `kind` one of `done`, `question`, `trouble`
and `note` (the default), `text` up to 600 characters. The answer is
`{ id, listeners, waiting }`. With no listener nothing is made: the text is kept, shown to
whoever comes later, and said if they ask. `GET /` tells the listeners, the voices and who has which.

Whoever speaks for the first time gets a voice of their own. The app has a volume for all
and one for each, whose voice can be changed there; mute; pause, skip and again; speed at
the same pitch; the device it plays on; quiet hours, in which it is only written; and a
ceiling no voice gets above, after all are brought to the same loudness.

| File | |
|---|---|
| `said.js` | what waits and what was said: one at a time, stopped if a take does not end |
| `server.js` | the model, HTTP on `--port` (8775) and the listeners' WebSocket on the port after it |
| `link.js`, `player.js`, `sound.js` | the listener's socket, its queue, and loudness and speed |
| `main.js`, `settings.js` | the window, and what it remembers |
