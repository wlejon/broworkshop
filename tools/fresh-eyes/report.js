// What people said, for an agent to read:
//   bro-headless tools/fresh-eyes tools/fresh-eyes/report.js [-- --study <name>]
// Prints every study's answers (or one's), and draws the moments people pointed
// at: nine frames from 0.4 s before to 0.4 s after, the place ringed.
import { app } from "/app/main.js";
import { summary, ASPECTS } from "/app/core.js";
import { argument } from "/app/store.js";
const fs = require('fs');

const share = (a) => ASPECTS.filter((k) => a[k]).map((k) => k + ' ' + a[k].same + ' of ' + a[k].of).join(', ') || 'nothing to compare yet';

/** One picture of the moment around a mark. */
export function drawMoment(file, clip, mark, out) {
    const video = document.createElement('video');
    video.muted = true;
    video.src = file;
    const w = 640, hgt = Math.round(w * clip.h / clip.w), canvas = document.createElement('canvas');
    canvas.id = 'moment';
    document.body.appendChild(canvas);
    canvas.width = w * 3; canvas.height = hgt * 3;
    const g = canvas.getContext('2d');
    for (let i = 0; i < 9; ++i) {
        const t = mark.t + (i - 4) * 0.1, x = (i % 3) * w, y = Math.floor(i / 3) * hgt;
        if (t < 0 || t >= video.duration) continue;
        video.currentTime = t;
        g.drawImage(video, x, y, w, hgt);
        g.fillStyle = '#fff'; g.font = '18px sans-serif';
        g.fillText(t.toFixed(2) + ' s', x + 10, y + 24);
        if (i !== 4) continue;
        g.strokeStyle = '#ffc840'; g.lineWidth = 3;
        g.beginPath(); g.arc(x + mark.x * w, y + mark.y * hgt, 26, 0, Math.PI * 2); g.stroke();
    }
    screenshotCanvas(out, '#moment');
    canvas.remove();
}

const only = argument('--study');
for (const study of app.store.studies().filter((s) => !only || s.name === only)) {
    const s = summary(study, app.store.answers(study)), lines = ['# ' + study.title + ' (' + study.name + ')', ''];
    lines.push('People: ' + (s.people.join(', ') || 'nobody yet'));
    lines.push('Two people on the same card agree: ' + share(s.withOthers));
    for (const p of s.withSelf) lines.push(p.person + ' agrees with themselves on a card shown twice: ' + share(p.agree));
    const dir = app.store.root + '/moments/' + study.name;
    let n = 0;
    for (const c of s.clips) {
        lines.push('', '## ' + c.clip.subject + ', from ' + c.clip.from + ' (' + c.clip.id + ')');
        for (const k of ASPECTS) {
            const given = Object.entries(c.looks[k] || {}).map(([p, v]) => p + ' ' + v).join(', ');
            const t = c.against[k];
            if (given || t) lines.push('- ' + k + ': ' + [given && given + ' (1 fake, 5 real)', t && 'beside others won ' + t.won + ', lost ' + t.lost + ', same ' + t.same].filter(Boolean).join('; '));
        }
        for (const m of c.marks) {
            fs.mkdirSync(dir, { recursive: true });
            const out = dir + '/' + String(++n).padStart(3, '0') + '.png';
            drawMoment(app.store.clipPath(study, c.clip), c.clip, m, out);
            lines.push('- at ' + m.t.toFixed(2) + ' s, ' + m.person + ': "' + m.say + '"  ' + out);
        }
    }
    console.log(lines.join('\n') + '\n');
}
