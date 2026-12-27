# Talk

Talk with the people on your home network. Each person starts Talk on their own machine, types a name once and presses Join. The machines find each other; there is no server and no account, and nothing leaves the network.

- **Talk** on a card talks to that person, or to everyone. The line at the bottom always says whether the microphone is live and who hears it.
- Whoever talks to you is heard at once. That never opens your own microphone; **Answer** does.
- Hold **Space** to talk while muted. A second key (Ctrl+Shift+Space, changed in Settings) works from any window while you talk.
- Beside the words stands who gets them: one person or everyone. Who comes while you write does not change that. **File** offers them a file, as does dropping one on a card. Click a card to set that person's volume.
- **Camera** shows your picture to those you talk to. It goes off when you stop, or turn to somebody else.

Run it with `bro apps/talk`.

## Choosing microphone and output

Settings lists the inputs by name, each with a bar that moves when it hears something, and the outputs. The choices are remembered on this machine and can be changed in the middle of a talk. Without a choice Talk follows the system's default. When a chosen device is not connected, Talk says so and uses the default until it is back. A microphone unplugged during a talk ends the talk: no other one is opened unasked.

What the speakers play is taken out of the microphone, so that the others do not hear themselves come back. With headphones that can be turned off in Settings, which makes the way to the others 16 ms shorter. Steady noise is taken out always.

The bars listen to every input while Settings is open. A Bluetooth headset may switch to its call sound meanwhile.

## How it works

| File | What it does |
|---|---|
| `/lib/voice/addresses.js` | Which addresses are at home. Everything sent or answered passes through it |
| `net/discovery.js` | Announcements over UDP broadcast, port 47810 and the three after it |
| `net/links.js` | A WebSocket between every two machines, for setting up the sound |
| `/lib/voice/peer.js` | One RTCPeerConnection: sound, picture, two data channels |
| `net/files.js` | Offering, fetching and stopping files |
| `net/mesh.js` | Who is there, who talks to whom, and coming back after a break |
| `/lib/voice/mic.js`, `/lib/voice/gate.js` | The microphone, and telling a voice from the room |
| `/lib/voice/listen.js` | Everyone's sound, each at its own volume |
| `sound/talkkey.js` | The key for any window |
| `camera.js`, `settings.js`, `ui/`, `main.js` | The camera, what is remembered, the page |

**Before joining** Talk only listens for announcements, so it can say who is there; until the network is allowed it does not even that, and Join asks for it. It sends nothing and answers nobody. **After joining** it announces a name, an id made at the first start, and a port every two seconds.

**Connecting.** Of two machines the one with the lower id dials, and makes every offer, so two offers cannot cross. If its call does not come, the other one dials. An end whose connection broke says so with the connection's name, and the lead begins a new one at once. Places for sound and picture are agreed on at the start; talking then only puts a track in its place, which needs no new offer. No ICE servers are used, and candidates with addresses outside the home network are neither sent nor taken.

**Talking.** Each listener gets a copy of the microphone's track, so talking to one person sends nothing to the others. Muting makes the copies silent. The noise gate does the same between words. How much a quiet voice needs turning up is told to the others, who do it on their side.

**Coming back.** A broken connection first looks for another way (an ICE restart) and is made anew when that does not help. A lost link is dialled again. After sleep, or with a new address, sockets are opened afresh and every connection looks for a way anew. A person without any sign for 10 seconds is shown as lost, and is forgotten after two minutes. A talk goes on when they return before that.

**Writing.** A message is kept until the other machine has said that it arrived, and is sent again after a break. Messages are not stored: they are gone when Talk is closed. A file moves only once the other person has chosen where to save it.

**Who can join.** Anybody on the home network who runs Talk. Sound, pictures, messages and files are encrypted between the machines; names and the setting up of connections are not, and nothing proves that a name is true.

## Tests

`bash scripts/validate.sh --tests apps/talk`, from the root of broworkshop:

- `test_parts.js`: addresses, announcements, the noise gate, the key.
- `test_mesh.js`: three copies of the connections in one process, over the loopback interface, with tones for voices: finding, joining, talking, muting, messages, a file, breaks, leaving.
- `test_page.js`: the page, with a friend in the same process.
- `test_devices.js`: choosing microphones and outputs, on silent devices.

Between two real machines: `apps/talk/tests/pair.sh one` on the first and `apps/talk/tests/pair.sh two` on the second. They find each other,
write, talk, send files, break the line in every way and leave, with made-up devices and on ports of their own.
