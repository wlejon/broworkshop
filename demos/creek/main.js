// Creek — a stony creek bank from morning to moonlight, made of photoscanned
// matter under bro's physical sky, and its sounds. Drag looks, WASD walks, 1
// to 9 go to the views, T on to the next hour, [ and ] turn it, R brings
// a shower or sends it on, M mutes.
import { createCreek, VIEWS } from "/app/creek.js";
import { HOURS } from "/app/day.js";
import { createSound } from "/app/sound.js";
import { middle } from "/app/land.js";
import { treadAt, createWoods } from "/app/walk.js";

const canvas = document.getElementById('stage');
const fit = () => { canvas.width = Math.max(320, canvas.clientWidth); canvas.height = Math.max(200, canvas.clientHeight); };
fit();
addEventListener('resize', fit);

const scene = canvas.getContext('scene');
const creek = await createCreek(scene), { day } = creek;
const sound = createSound(creek), round = createWoods(creek.trees.spruces, creek.trees.stands.slice(creek.trees.spruces.length));
/** The first of HOURS still to come. */
const nextHour = () => {
    const from = day.gliding ? day.target : day.hour, ahead = (h) => (((h - from) % 24) + 24) % 24 || 24;
    return Object.values(HOURS).reduce((a, b) => (ahead(b) < ahead(a) ? b : a));
};

const cam = { eye: [0, 2, 0], yaw: 0, pitch: 0, fov: 45 };
const keys = new Set();
const push = () => {
    const c = Math.cos(cam.pitch), d = [Math.sin(cam.yaw) * c, Math.sin(cam.pitch), -Math.cos(cam.yaw) * c];
    creek.stand(cam.eye);
    scene.setCamera({ eye: cam.eye, target: cam.eye.map((v, i) => v + d[i]), fov: cam.fov, near: 0.04, far: 3000 });
};
/** Stand at one of VIEWS (x from the channel's middle). */
export function look(name) {
    const v = VIEWS[name], eye = [middle(v.eye[2]) + v.eye[0], 0, v.eye[2]], at = [middle(v.at[2]) + v.at[0], v.at[1], v.at[2]];
    eye[1] = Math.max(0, creek.groundAt(eye[0], eye[2])) + v.eye[1];
    const d = at.map((a, i) => a - eye[i]);
    Object.assign(cam, { eye, yaw: Math.atan2(d[0], -d[2]), pitch: Math.atan2(d[1], Math.hypot(d[0], d[2])), fov: v.fov });
    push();
}
look('bank');

canvas.addEventListener('mousemove', (e) => {
    if (!(e.buttons & 1)) return;
    cam.yaw += e.movementX * 0.003;
    cam.pitch = Math.max(-1.5, Math.min(1.5, cam.pitch - e.movementY * 0.003));
});
addEventListener('keydown', (e) => {
    const view = Object.keys(VIEWS)[Number(e.key) - 1];
    if (view) look(view);
    if (!e.repeat && e.key.toLowerCase() === 't') day.glideTo(nextHour());
    if (!e.repeat && e.key.toLowerCase() === 'r') creek.weather.shower();
    if (!e.repeat && e.key.toLowerCase() === 'm') sound.mute();
    keys.add(e.key.toLowerCase());
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

let last = performance.now();
function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const f = (keys.has('w') ? 1 : 0) - (keys.has('s') ? 1 : 0), r = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0);
    if (f || r) {
        const [x0, y0, z0] = cam.eye, step = 1.4 * dt;
        const to = [x0 + step * (Math.sin(cam.yaw) * f + Math.cos(cam.yaw) * r), z0 + step * (-Math.cos(cam.yaw) * f + Math.sin(cam.yaw) * r)];
        // (Over the trees, as from some of the views, there is nothing to go round.)
        const [x, z] = y0 - treadAt(x0, z0) < 4 ? round(...to) : to;
        cam.eye = [x, y0 + treadAt(x, z) - treadAt(x0, z0), z];
    }
    push();
    // Held, [ and ] turn the hour back and on.
    const turn = (keys.has(']') ? 1 : 0) - (keys.has('[') ? 1 : 0);
    if (turn) { day.gliding = false; day.apply(day.hour + turn * 0.6 * dt); }
    creek.update(dt);
    sound.update(dt, cam.eye);
    requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
const status = document.getElementById('status');
status.textContent = 'T  the next hour   ·   [ ]  turn it by hand   ·   R  a shower   ·   M  sound   ·   1–9  views   ·   WASD, drag';
setTimeout(() => { status.style.opacity = 0; }, 9000);
globalThis.creek = { ...creek, sound, look, treadAt, round, cam, VIEWS, HOURS };
