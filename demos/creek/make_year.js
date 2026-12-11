// make_year.js: a year by the creek in a minute, in one take from an eye that
// stays where it is: from a sunrise in spring through a summer's day, its
// sunset, a night of rain and an autumn's sunrise, to the snow and the thaw;
// and what lives there comes by in its season, before the eye, and is gone.
// Not a test.
//   ../bro/build/Release/bro-headless.exe --grant declared,files --width 2560 --height 1440 demos/creek \
//       demos/creek/make_year.js [-- --until S]
// Writes tests/out/film/year.webm and year.wav (finish_year.sh makes one file
// of them). --until S: only its first S seconds.
import { middle, landAt } from "/app/land.js";
import { FPS, DT, OUT, flag, creek, placed, aim, when, sky, hurry, unseen, staying, live, TOPS } from "/app/filming.js";

const { scene, day, weather, clouds, sound, dipper, deer, heron, finches, geese, life, fire } = creek;
const SECONDS = 60, UNTIL = flag('--until', SECONDS);

// ── How time goes ──────────────────────────────────────────────────────────

// [second, value], run through softly: each the mean of the second about it.
const through = (keys) => {
    const at = (s) => {
        const i = keys.findLastIndex(([t]) => t <= s), a = keys[Math.max(0, i)], b = keys[Math.min(keys.length - 1, i + 1)];
        return a === b || i < 0 ? a[1] : a[1] + (b[1] - a[1]) * (s - a[0]) / (b[0] - a[0]);
    };
    return (s) => { let sum = 0; for (let k = -6; k <= 6; k++) sum += at(s + k / 6); return sum / 13; };
};
/** The time of the year (year.js). */
const season = through([[0, 0.1], [7, 0.4], [18, 1.15], [24, 1.4], [31, 1.6], [45, 2.5], [49, 2.8], [52.5, 3.1], [54.5, 3.55], [59, 3.97], [60, 4.08]]);
/** The hour, on past midnight. */
const hour = through([[0, 5.8], [3, 6.6], [8, 9.5], [16.5, 16.5], [20, 19.4], [23, 20.55], [25, 21.9], [30, 28.2], [31.5, 29.5], [34.5, 31], [37, 32.3], [45, 36.5], [53, 38.5], [57, 41], [60, 42.6]]);
const GREY = through([[21.5, 0], [24.5, 1], [29.5, 1], [32.5, 0], [45, 0], [47, 0.9], [50, 0.9], [52.5, 0]]);
/** How hard it rains, or in the cold snows. */
const FALL = through([[23, 0], [25, 1], [29.5, 1], [31, 0], [46, 0], [47.5, 0.95], [50, 0.95], [51.5, 0]]);
const WET = through([[23.5, 0], [26, 1], [31, 1], [36, 0]]), POUR = through([[25, 0], [27, 0.8], [28.5, 0]]);
const CLOUDS = through([[0, 8], [8, 14], [15, 12], [18, 5], [34, 5], [38, 12], [60, 12]]);

// ── Where one looks from, and at ───────────────────────────────────────────

const POSE = placed({ eye: [-2.5, 1.65, 5.8], at: [0.15, 0.85, -4.2], fov: 38 });
const EYE = POSE[0];

// ── What comes by ──────────────────────────────────────────────────────────

// They go as they are told, and not for the eye's being there.
const [NEAR_STONE] = TOPS, FAR_STONE = TOPS.reduce((a, b) => (b[2] < a[2] ? b : a));
const MID_STONE = TOPS.find((p) => p !== NEAR_STONE && p !== FAR_STONE && p[2] < -2) ?? FAR_STONE;
const off = [0, 60, 400];
when(season(0), hour(0)); sky();
unseen(dipper, off, staying);
unseen(heron, () => [heron.at[0] + 60, 0, heron.at[2]], staying);
unseen(finches, [EYE[0], EYE[1] + 14, EYE[2]]);
unseen(deer, () => [deer.home[0] + 70, 0, deer.home[1]]);
const goes = (stone) => () => dipper.leave(off, stone);
/** To a place by (x from the middle, z), as deer are sent. */
const by = (x, z) => [middle(z) + x, z];
const [stag, ...hinds] = deer.each;
const send = (d, from, yaw, to, run = false) => { d.yaw = yaw; d.put(...by(...from)); Object.assign(d, { to: by(...to), way: null, face: null, run, left: run ? 0 : 60, down: 0, head: 0, look: 0 }); };
const on = (d, to, run = true) => Object.assign(d, { to: by(...to), way: null, face: null, run, left: run ? 0 : 60, down: 0 });
/** The herd out of sight, over the rise behind the eye. */
const away = () => { for (const [i, d] of deer.each.entries()) { d.put(...by(-14 - 2 * i, 34 + 2 * (i % 3))); d.left = 1e3; } };

/** Where the finches feed, and s they are on their way there from their tree. */
const FEED = (([x, z]) => ({ kind: 'ground', at: [x, landAt(x, z), z] }))(by(-1.5, 0.3));
for (let i = 0; i < 200; i++) { finches.settle(EYE, 'tree'); if (Math.hypot(finches.at[0] - FEED.at[0], finches.at[2] - FEED.at[2]) < 24) break; }
const FINCHES_TAKE = Math.hypot(...finches.at.map((v, i) => v - FEED.at[i])) / 7 + 1;
const HERON_FROM = -44, HERON_TAKES = (-6 - HERON_FROM) / 7.6 + 2.6;

const EVENTS = [
    // Spring: the dipper comes down the stream to the stone in front, and goes on.
    [3.2, goes(MID_STONE)], [4.6, goes(NEAR_STONE)], [7.6, goes(FAR_STONE)],
    [6.4, () => life.trout.rise()],
    // Early summer: the finches come down to the shingle, and are off.
    [9.6 - FINCHES_TAKE, () => finches.leave(EYE, FEED)], [13, () => finches.leave(EYE)],
    // High summer: the heron, in from up the stream to fish before the eye.
    [13.6 - HERON_TAKES, () => heron.leave(EYE, -6)],
    [14.6, () => heron.hold('watch')], [16, () => heron.hold('strike', 0.42)], [18, () => heron.leave(EYE, HERON_FROM)],
    [13.5, () => life.trout.rise()], [16, () => life.trout.rise()],
    // Autumn: deer down to the water, the stag's roar, and away.
    [34.2, () => { send(hinds[0], [9.5, -11], -1.6, [3.0, -9.5]); send(hinds[1], [11.5, -9.5], -1.6, [4.2, -7.6]); send(stag, [13, -12], -1.6, [5.6, -10.6]); }],
    [39.4, () => sound.sing('stag', EYE)],
    [41.2, () => on(hinds[0], [-27, -19])], [41.6, () => on(hinds[1], [-27, -13])], [42, () => on(stag, [-28, -16])],
    [49.5, away],
    // Winter: one goes through the snow; and the dipper, who stays.
    [51.2, () => send(stag, [-12, -13], 1.6, [15, -11], true)],
    [54, goes(NEAR_STONE)], [57.4, goes(FAR_STONE)],
].sort((a, b) => a[0] - b[0]);

// ── The take ───────────────────────────────────────────────────────────────

// The hours racing, a cloud is over the sun and past it in a tenth of a
// second: they go by without their shade. And the camera is as quick to take
// to the light as the light is to change.
clouds.shade.lay = () => {};
creek.sun.setLightCover(null);
const expose = scene.setExposure;
scene.setExposure = (o) => expose.call(scene, { ...o, speedUp: 8, speedDown: 8 });

const frame = (s) => {
    aim(...POSE);
    when(season(s), hour(s) % 24);
    sky(GREY(s), FALL(s), WET(s), POUR(s));
    hurry(CLOUDS(s));
    advanceTime(1000 * DT);
};
weather.shower(false);
// Begun from: the dipper up the stream, the heron beyond the bend, the finches in their tree, the herd away.
for (let i = 0; i < 6000 && dipper.at !== FAR_STONE; i++) { if (!dipper.aloft) dipper.leave(off, FAR_STONE); dipper.update(DT, null, day); }
heron.leave(EYE, HERON_FROM); live(heron, 20);
// (They have been down to drink, and will not want to again in this minute.)
live(deer, 50);
away();
for (let i = 0; i < 2.5 * FPS; i++) { frame(0); fire.smoke = 0; }

const enc = new VideoEncoder({ path: `${OUT}/year.webm`, width: innerWidth, height: innerHeight, fps: FPS, codec: 'av1', bitrateKbps: 90000 });
sound.ctx.startRecording({ channels: 2, seconds: SECONDS + 2 });
let next = 0, flown = false;
for (let i = 0; i < Math.min(SECONDS, UNTIL) * FPS; i++) {
    const s = i * DT;
    while (next < EVENTS.length && EVENTS[next][0] <= s) EVENTS[next++][1]();
    if (!flown && s >= 24) { flown = true; geese.pass(EYE, 1); }
    frame(s);
    // (Its smoke is gone as soon as the hours go.)
    if (s > 30.5) { fire.smoke *= 0.975; fire.steam *= 0.975; }
    enc.addViewportFrame();
}
enc.finish();
sound.ctx.stopRecording();
sound.ctx.exportRecordingToWav(`${OUT}/year.wav`);
console.log(`make_year: ${enc.framesWritten} frames by ${enc.backend}`);
