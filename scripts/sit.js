// sit.js — keeps a game going by the clock for scripts/sit.sh, until the minutes are over.
const end = Date.now() + (+bro.app.argv.at(-1) || 40) * 60000;
let last = Date.now();
while (Date.now() < end && !globalThis.sitUp) {
    wallSleep(8);
    const now = Date.now();
    advanceTime(Math.min(100, now - last)); flush();
    last = now;
}
