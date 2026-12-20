// paint.js — a page that stands in for eyes: it has joined a world as its
// painter, and makes pictures of it when asked: from anywhere, at any hour,
// and of the world as it was or might be as well as as it is.

/** Frames a view is given to settle: the first, when much of it is new, and those after it. */
const FIRST = 40, THEN = 26;

const frame = () => new Promise((yes) => requestAnimationFrame(yes));

/**
 * Have `place` (place.js) make the pictures its far host is asked for:
 * { id, shots: [{ eye, target, fov, world }], width, height }. `world`, if a
 * shot has one, is what of the world is otherwise in it. Each is answered with
 * the pixels of all, RGBA.
 */
export function startPainting(place, packBytes) {
    const { host, cam, scene, canvas } = place;
    let doing = Promise.resolve(), asked = 0;
    // (A painter's eye is used to the light at once: from noon to midnight is seconds, for one that eases.)
    const expose = scene.setExposure.bind(scene);
    scene.setExposure = (how) => expose({ ...how, speedUp: 1000, speedDown: 1000 });
    place.day.apply(place.day.hour);
    const sized = (width, height) => { Object.assign(canvas.style, { width: `${width}px`, height: `${height}px` }); Object.assign(canvas, { width, height }); };
    // (Between pictures it rests: the GPU may be the keeper's mind's too, and a scene is drawn as long as there is one.)
    const rest = () => { if (!asked) { place.resting = true; sized(16, 9); scene.setRenderScale(0.25); place.park?.(true); } };
    const paint = async ({ id, shots, width = 768, height = 448 }) => {
        place.park?.(false);
        place.resting = false;
        scene.setRenderScale(1);
        sized(width, height);
        await place.shown();
        const pictures = [];
        for (const [i, { eye, target, fov = 50, world }] of shots.entries()) {
            place.posed = world ? { ...host.world, ...world } : null;
            const d = target.map((v, k) => v - eye[k]);
            Object.assign(cam, { eye, yaw: Math.atan2(d[0], -d[2]), pitch: Math.atan2(d[1], Math.hypot(d[0], d[2])), fov });
            place.hurry = 4;
            for (let k = 0; k < (i ? THEN : FIRST); k++) await frame();
            const { data } = scene.captureFrame(width, height);
            pictures.push(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
        }
        place.posed = null;
        host.send(packBytes({ painted: id, width, height }, pictures));
    };
    host.onAsk = (ask) => {
        asked++;
        doing = doing.then(() => paint(ask)).catch((e) => { console.error('paint:', e); place.posed = null; host.send(packBytes({ painted: ask.id, width: 0, height: 0 }, [])); }).then(() => { asked--; rest(); });
    };
    rest();
}
