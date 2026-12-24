// Add to a study, from any computer:
//
//   bro-headless --grant declared,files tools/fresh-eyes tools/fresh-eyes/add.js -- --server <host>
//       --study creek --title "Life at the creek" --subject heron --from creek-41023c9b  <file>...
//       --study first-look --title "Try these" --app demos/orrery --name "Orrery" --ask "Find Saturn and look at it from above"
//
// --subject is what the clips show: clips of one subject are also shown side by
// side. --from is what made them, or "real" for footage of the real thing.
// Every clip is brought to one size and compression, so that nothing but the
// picture and sound tells two apart. That is ffmpeg's work: it reads what
// phones record.
import { store } from "/app/store.js";
import { argument } from "/app/args.js";
const fs = require('fs'), { execFileSync } = require('child_process'), crypto = require('crypto');

async function send(path, body) {
    const r = await fetch(store.base + path, { method: 'POST', body });
    const v = await r.json();
    if (!r.ok) throw new Error(v.error);
    return v;
}

const study = argument('--study'), title = argument('--title'), app = argument('--app');
if (app) {
    const { id } = await send('/try', JSON.stringify({ study, study_title: title, app, title: argument('--name'), ask: argument('--ask') }));
    console.log('added ' + id);
} else {
    const argv = bro.app.argv, files = argv.filter((a, i) => !a.startsWith('--') && !(argv[i - 1] || '').startsWith('--'));
    if (!files.length) throw new Error('no clips given');
    const subject = argument('--subject'), source = argument('--from');
    for (const file of files) {
        const id = crypto.createHash('sha256').update([study, subject, source, file].join('|')).digest('hex').slice(0, 12);
        const out = bro.app.cacheDir + '/' + id + '.webm';
        execFileSync('ffmpeg', ['-v', 'error', '-nostdin', '-y', '-i', file, '-map', '0:v:0', '-map', '0:a:0?',
            '-vf', 'scale=1920:1080:force_original_aspect_ratio=decrease:force_divisible_by=2', '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '20',
            '-row-mt', '1', '-cpu-used', '4', '-threads', '8', '-g', '30', '-pix_fmt', 'yuv420p', '-c:a', 'libopus', '-b:a', '160k', '-map_metadata', '-1', out]);
        const video = document.createElement('video');
        video.src = out;
        if (!video.videoWidth) throw new Error(file + ' did not come out as a video');
        const sound = bro.media.peaks(out, { buckets: 1 }) !== null;
        const q = new URLSearchParams({ id, study, title, subject, source, sound, w: video.videoWidth, h: video.videoHeight });
        await send('/clip?' + q, fs.readFileSync(out));
        video.removeAttribute('src'); video.load();
        fs.unlinkSync(out);
        console.log('added ' + subject + ': ' + file);
    }
}
globalThis.addDone = true;
