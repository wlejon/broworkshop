// What people like, for an agent to read:
//   bro-headless --grant declared tools/fresh-eyes tools/fresh-eyes/report.js -- --server <host> [--brief <id>]
// Prints each brief's answers (or one's), what each method has won and lost, and
// draws everything people pointed at.
import { store } from "/app/store.js";
import { app } from "/app/main.js";
import { summary } from "/app/core.js";
import { argument } from "/app/args.js";
const fs = require('fs');

function picture(w, hgt, draw, out) {
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = hgt; canvas.id = 'moment';
    document.body.appendChild(canvas);
    draw(canvas.getContext('2d'));
    screenshotCanvas(out, '#moment');
    canvas.remove();
}

function ring(g, x, y) {
    g.strokeStyle = '#ffc840'; g.lineWidth = 3;
    g.beginPath(); g.arc(x, y, 26, 0, Math.PI * 2); g.stroke();
}

/** Nine frames from 0.4 s before to 0.4 s after, the place ringed in the middle one. */
function drawMoment(file, m, out) {
    const video = document.createElement('video');
    video.muted = true;
    video.src = file;
    const w = 640, hgt = Math.round(w * video.videoHeight / video.videoWidth);
    picture(w * 3, hgt * 3, (g) => {
        for (let i = 0; i < 9; ++i) {
            const t = m.t + (i - 4) * 0.1, x = (i % 3) * w, y = Math.floor(i / 3) * hgt;
            if (t < 0 || t >= video.duration) continue;
            video.currentTime = t;
            g.drawImage(video, x, y, w, hgt);
            g.fillStyle = '#fff'; g.font = '18px sans-serif';
            g.fillText(t.toFixed(2) + ' s', x + 10, y + 24);
            if (i === 4) ring(g, x + m.x * w, y + m.y * hgt);
        }
    }, out);
}

/** The whole picture with the place ringed, and that part of it full size. */
async function drawPlace(src, m, out) {
    const img = new Image();
    img.src = src;
    await img.decode();
    const W = img.naturalWidth, H = img.naturalHeight, w = 900, hgt = Math.round(w * H / W);
    picture(w * 2, hgt, (g) => {
        g.drawImage(img, 0, 0, w, hgt);
        ring(g, m.x * w, m.y * hgt);
        const sw = Math.min(W, w), sh = Math.min(H, hgt);
        g.drawImage(img, Math.max(0, Math.min(W - sw, m.x * W - sw / 2)), Math.max(0, Math.min(H - sh, m.y * H - sh / 2)), sw, sh, w, 0, sw, sh);
    }, out);
}

await app.started;
const only = argument('--brief'), briefs = store.briefs.filter((b) => !only || b.id === only);
const s = summary(briefs, store.answers.filter((a) => briefs.some((b) => b.id === a.brief)));
const mean = (v) => (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1);
const said = (t) => [t.won + t.lost + t.same && 'won ' + t.won + ', lost ' + t.lost + ', even ' + t.same, t.alone.length && 'alone ' + mean(t.alone) + ' of 5 (' + t.alone.join(' ') + ')'].filter(Boolean).join('; ') || 'nobody yet';
const share = (a) => (a.of ? a.same + ' of ' + a.of : 'nothing to compare yet');
const lines = ['# What people like', '', 'People: ' + (s.people.join(', ') || 'nobody yet'), 'Two people on the same card agree: ' + share(s.withOthers)];
for (const p of s.withSelf) lines.push(p.person + ' agrees with themselves on a card shown twice: ' + share(p));
lines.push('', '## By method, over every brief here');
for (const [method, by] of Object.entries(s.methods)) for (const key in by) lines.push('- ' + method + ', ' + key + ': ' + said(by[key]));
const dir = bro.app.cacheDir.replace(/\\/g, '/') + '/moments';
fs.mkdirSync(dir, { recursive: true });
let n = 0;
for (const { brief, items, passes } of s.briefs) {
    lines.push('', '## ' + brief.id + ' (' + brief.kind + ')', brief.brief);
    for (const m of brief.measures) lines.push('Asked, as "' + m.key + '": "' + m.two + '" / "' + m.one + '" (1 ' + m.low + ', 5 ' + m.high + ')');
    if (passes.length) lines.push('Not for: ' + passes.join(', '));
    for (const { item, by, marks } of items) {
        lines.push('', '### ' + item.id + (item.app ? ', ' + item.app : ''), JSON.stringify(item.made));
        for (const key in by) lines.push('- ' + key + ': ' + said(by[key]));
        for (const m of marks) {
            const out = dir + '/' + String(++n).padStart(3, '0') + '.png';
            if (brief.kind === 'clip') drawMoment(await store.file(item), m, out);
            else if (brief.kind === 'image') await drawPlace(await store.file(item), m, out);
            else if (m.shot) {
                fs.writeFileSync(out, Buffer.from(m.shot, 'base64'));
                if (m.x !== undefined) await drawPlace(out, m, out);
            }
            lines.push('- ' + m.person + (m.feel ? ' ' + m.feel + 's this' : '') + (m.t !== undefined ? ' at ' + m.t + ' s' : '') + (m.say ? ': "' + m.say + '"' : '') + '  ' + out);
        }
    }
}
console.log(lines.join('\n'));
