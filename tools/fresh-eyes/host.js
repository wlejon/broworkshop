// Runs inside bro-headless beside an app somebody is trying (apps.js starts
// it): shows the app in Fresh Eyes and passes on what they do there. Its sound
// it plays itself. Ends when they have gone on, or if nobody comes.
const socket = bro.app.argv[bro.app.argv.indexOf('--socket') + 1];

// 2560x1440 pixels of a 1600x900 page, so its words can be read inside a window.
resize(1600, 900);
setDeviceScaleFactor(1.6);
bro.remote.host({ socket, name: 'Fresh Eyes', codecs: ['hevc', 'h264', 'raw'], bitrateKbps: 150000, fps: 60 });

const FRAME = 1000 / 60;
let came = false, seen = Date.now(), due = perf.now();
while (Date.now() - seen < (came ? 300 : 60000)) {
    const early = due - perf.now();
    if (early > 0) wallSleep(Math.ceil(early));
    // Waking a moment late is made up for by the next wait. An app too heavy for
    // 60 frames a second has fewer of them, each as long as the time that has
    // passed, and still goes at its own speed.
    const late = perf.now() - due;
    const ms = late > 2 ? Math.min(100, FRAME + late) : FRAME;
    advanceTime(ms);
    due = late > 100 ? perf.now() : due + ms;
    if (bro.remote.status().clients) { came = true; seen = Date.now(); }
}
