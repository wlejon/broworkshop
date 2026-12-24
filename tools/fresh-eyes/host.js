// Runs inside bro-headless beside an app somebody is trying from another
// computer (server.js starts it): shows them the app and passes on what they
// do. Ends a few seconds after they have gone, or if nobody comes.
const socket = bro.app.argv[bro.app.argv.indexOf('--socket') + 1];

// 2560x1440 pixels of a 1600x900 page, so its words can be read inside a window.
resize(1600, 900);
setDeviceScaleFactor(1.6);
bro.remote.host({ socket, name: 'Fresh Eyes', codecs: ['hevc', 'h264', 'raw'], bitrateKbps: 150000, fps: 60 });

const FRAME = 1000 / 60;
let came = false, seen = Date.now(), last = perf.now();
while (Date.now() - seen < (came ? 5000 : 60000)) {
    const early = last + FRAME - perf.now();
    if (early > 0) wallSleep(Math.ceil(early));
    // As much time as has passed: an app too heavy for 60 frames a second has
    // fewer of them, and still goes at its own speed.
    const now = perf.now();
    advanceTime(Math.min(100, Math.max(FRAME, now - last)));
    last = now;
    if (bro.remote.status().clients) { came = true; seen = Date.now(); }
}
