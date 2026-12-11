// visit.js — a page that is a place: its cover while the place is made, the
// eye that looks and walks about in it (drag looks, WASD walks), its views,
// its sound and the bar at the foot of it all. The page has the elements
// ui.css and ui.js name.
import { HOURS } from "/lib/nature/clock.js";
import { rehearse } from "/lib/nature/choir.js";
import { createLoading } from "/lib/nature/loading.js";
import { treadAt } from "/lib/nature/walk.js";
import { createBar } from "/lib/nature/ui.js";

/**
 * Open a place on the page. `create(scene, step)` makes it, telling step(name)
 * as it begins each of `parts` (loading.js): it has what the bar tells of and
 * works (ui.js); groundAt(x, z); stand(eye), to lay what an eye there sees;
 * update(dt); and round(x, z), where a walker bound there goes, or, where one
 * does not walk, go(cam, on, aside, dt), which moves cam.eye: forward by `on`
 * and to the right by `aside`, -1 to 1. `sounds` are choir.js's parts, `singer`
 * its worker if the place has its own, and createSound(place, ctx, made) plays them. `views` are where it is looked
 * at from, the first first: an eye and what it looks at, heights over the
 * ground or the water, x from origin(z). `landAt` is the height of the land
 * walked on. Resolves, once it is in sight, to the place, with
 * { sound, look, treadAt, cam, bar, VIEWS, HOURS } added.
 */
export async function visit({ create, parts, sounds, singer, createSound, views, landAt = () => 0, origin = () => 0 }) {
    const canvas = document.getElementById('stage');
    const fit = () => { canvas.width = Math.max(320, canvas.clientWidth); canvas.height = Math.max(200, canvas.clientHeight); };
    fit();
    addEventListener('resize', fit);

    const scene = canvas.getContext('scene');
    const loading = createLoading(parts), ctx = new AudioContext(), made = rehearse(ctx.sampleRate, sounds, { singer });
    const place = await create(scene, loading.step).catch((e) => { loading.fail(e); throw e; });
    await loading.step('sound');
    const sound = createSound(place, ctx, await made);
    sound.mute(true);

    const cam = { eye: [0, 2, 0], yaw: 0, pitch: 0, fov: 45 }, tread = (x, z) => treadAt(landAt, x, z);
    const keys = new Set();
    const push = () => {
        const c = Math.cos(cam.pitch), d = [Math.sin(cam.yaw) * c, Math.sin(cam.pitch), -Math.cos(cam.yaw) * c];
        place.stand(cam.eye);
        scene.setCamera({ eye: cam.eye, target: cam.eye.map((v, i) => v + d[i]), fov: cam.fov, near: 0.04, far: place.far ?? 3000 });
    };
    /** Stand at one of the views. */
    const look = (name) => {
        const v = views[name], eye = [origin(v.eye[2]) + v.eye[0], 0, v.eye[2]], at = [origin(v.at[2]) + v.at[0], v.at[1], v.at[2]];
        eye[1] = Math.max(0, place.groundAt(eye[0], eye[2])) + v.eye[1];
        const d = at.map((a, i) => a - eye[i]);
        Object.assign(cam, { eye, yaw: Math.atan2(d[0], -d[2]), pitch: Math.atan2(d[1], Math.hypot(d[0], d[2])), fov: v.fov });
        push();
    };
    const names = Object.keys(views);
    look(names[0]);

    const bar = createBar({ place, sound, look, views: names });
    canvas.addEventListener('mousemove', (e) => {
        if (!(e.buttons & 1) || bar.holding) return;
        cam.yaw += e.movementX * 0.003;
        cam.pitch = Math.max(-1.5, Math.min(1.5, cam.pitch - e.movementY * 0.003));
    });
    addEventListener('keydown', (e) => keys.add(e.key.toLowerCase()));
    addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

    let last = performance.now();
    const frame = (now) => {
        const dt = Math.min(0.1, (now - last) / 1000);
        last = now;
        const f = (keys.has('w') ? 1 : 0) - (keys.has('s') ? 1 : 0), r = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0);
        if (place.go) place.go(cam, f, r, dt);
        else if (f || r) {
            const [x0, y0, z0] = cam.eye, step = 1.4 * dt;
            const to = [x0 + step * (Math.sin(cam.yaw) * f + Math.cos(cam.yaw) * r), z0 + step * (-Math.cos(cam.yaw) * f + Math.sin(cam.yaw) * r)];
            // (High over the land, as from some of the views, there is nothing to go round.)
            const [x, z] = y0 - tread(x0, z0) < 4 ? place.round(...to) : to;
            cam.eye = [x, y0 + tread(x, z) - tread(x0, z0), z];
        }
        push();
        place.update(dt);
        sound.update(dt, cam.eye);
        bar.update(dt);
        requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    await loading.step('light');
    await loading.lift();
    sound.mute(false);
    const status = document.getElementById('status');
    setTimeout(() => { status.style.opacity = 0; }, 7000);
    return Object.assign(place, { sound, look, treadAt: tread, cam, bar, VIEWS: views, HOURS });
}
