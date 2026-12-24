// Runs inside bro-headless beside an app somebody is trying from another
// computer (server.js starts it): shows them the app and passes on what they
// do. Ends a few seconds after they have gone, or if nobody comes.
const socket = bro.app.argv[bro.app.argv.indexOf('--socket') + 1];

// 2560x1440 pixels of a 1600x900 page, so its words can be read inside a window.
resize(1600, 900);
setDeviceScaleFactor(1.6);
bro.remote.host({ socket, name: 'Fresh Eyes', codecs: ['hevc', 'h264', 'raw'], bitrateKbps: 150000, fps: 60 });

const STEP = 1000 / 60;
let came = false, seen = Date.now(), next = perf.now();
while (Date.now() - seen < (came ? 5000 : 60000)) {
    advanceTime(STEP);
    if (bro.remote.status().clients) { came = true; seen = Date.now(); }
    next += STEP;
    const early = next - perf.now();
    if (early > 1) wallSleep(Math.floor(early));
    else if (early < -100) next = perf.now();   // fell behind: go on from here
}
