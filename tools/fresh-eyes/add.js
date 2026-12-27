// Add what was made, from any computer:
//
//   BRO_SCRIPT_SETTLE_MS=0 bro-headless --grant declared,files tools/fresh-eyes tools/fresh-eyes/add.js -- --server <host> <what.json>
//
// (A script has 30 seconds without that variable, too little for a set of clips.)
//
// what.json is one brief and things made to it:
//
//   {
//     "id": "lantern-street", "kind": "image", "alike": false,
//     "purpose": "The street somebody walks home along at the end of a gentle game. It should feel safe, warm and a little magical.",
//     "brief": "A street of paper lanterns at night, after rain. One picture, 20 minutes, no trained image model.",
//     "measures": [{ "key": "cosy", "one": "How cosy is it?", "words": ["Cold", "Not very", "A little", "Cosy", "Very cosy"] }],
//     "items": [{ "file": "a.png", "made": { "method": "sdf-raymarch", "tools": "bro.kernel", "minutes": 18, "by": "session 3" } }]
//   }
//
// purpose is what people read above the thing and rate it by: what it is for and what
// it should do to whoever sees it, so that good work can still miss it. brief is the
// conditions it was made under, for agents. kind: image (png, jpg, webp), clip (webm), model (glb), or app, whose items have
// "app": "demos/orrery" in place of a file. alike says that its things are versions of
// one thing, which are shown together, up to ten; others are shown one at a time.
// A clip at 1080p60 is good at 40 to 60 Mbit/s. measures are one or two
// plain questions, what the purpose comes down to; how well the thing is made is asked
// besides (rules.js). Files are paths beside what.json and go over as they are,
// except that a clip bro cannot play is made into one it can, by ffmpeg.
import { store } from "/app/store.js";
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process'), crypto = require('crypto');

async function send(to, body) {
    const r = await fetch(store.base + to, { method: 'POST', body }), v = await r.json();
    if (!r.ok) throw new Error(v.error);
    return v;
}

function playable(file) {
    const video = document.createElement('video');
    video.src = file;
    const ok = video.videoWidth > 0;
    video.removeAttribute('src'); video.load();
    return ok;
}

const list = bro.app.argv[bro.app.argv.length - 1];
const what = JSON.parse(fs.readFileSync(list, 'utf8'));
await send('/brief', JSON.stringify({ id: what.id, kind: what.kind, purpose: what.purpose, brief: what.brief, alike: !!what.alike, measures: what.measures }));
for (const { file, app, made } of what.items) {
    let body = '', id = what.id.slice(0, 50) + '-';
    if (app) {
        if (!fs.existsSync(path.resolve(bro.app.dir, '../..', app, 'bro.json'))) throw new Error('no such workshop app: ' + app);
        id = crypto.createHash('sha256').update(what.id + '|' + app + '|' + JSON.stringify(made)).digest('hex').slice(0, 16);
    } else {
        let from = path.resolve(path.dirname(list), file), temporary = '';
        if (what.kind === 'clip' && !playable(from)) {
            temporary = bro.app.cacheDir + '/adding.webm';
            execFileSync('ffmpeg', ['-v', 'error', '-nostdin', '-y', '-i', from, '-map', '0:v:0', '-map', '0:a:0?', '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '15',
                '-row-mt', '1', '-cpu-used', '4', '-threads', '8', '-g', '30', '-pix_fmt', 'yuv420p', '-c:a', 'libopus', '-b:a', '192k', temporary]);
            from = temporary;
        }
        body = fs.readFileSync(from);
        if (temporary) fs.unlinkSync(temporary);
        id = crypto.createHash('sha256').update(what.id + '|').update(body).digest('hex').slice(0, 16);
    }
    await send('/item?' + new URLSearchParams({ id, brief: what.id, app: app || '', made: JSON.stringify(made || {}) }), body);
    console.log('added ' + (file || app));
}
