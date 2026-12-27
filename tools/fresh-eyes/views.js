// One thing on the page: an image, a clip, a 3D model or an app running beside
// this one. Each is looked at by itself: it has its own zoom, or its own turn. A view has
//   el, w, h           its box, and the shape it wants (none for what fills any)
//   shown()            called once it is on the page
//   zoomed(), reset()  whether it is seen closer than at first, and back to that
//   mark(e)            where a click was, to keep with what is said there
//   dispose()
import { h } from "/lib/kit/dom.js";
import { sceneViewport } from "/lib/kit/viewport3d.js";
import { loadIntoScene } from "/lib/kit/mesh-file.js";
import { start } from "/app/apps.js";

/** Calls onClick for a press let go where it began, onDrag for one that moved. */
function pressed(el, onClick, onDrag) {
    el.addEventListener('mousedown', (down) => {
        if (down.button !== 0) return;
        let moved = false, x = down.clientX, y = down.clientY;
        const move = (e) => {
            if (!moved && Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < 5) return;
            moved = true;
            if (onDrag) onDrag(e.clientX - x, e.clientY - y);
            x = e.clientX; y = e.clientY;
        };
        const up = () => {
            window.removeEventListener('mousemove', move);
            window.removeEventListener('mouseup', up);
            if (!moved) onClick(down);
        };
        window.addEventListener('mousemove', move);
        window.addEventListener('mouseup', up);
    });
}

/** A picture that zooms at the mouse and is dragged about; `at` is what part of it is in view. */
function flat(media, onClick) {
    const inner = h('div.inner', null, media), el = h('div.view', null, inner), view = { el, inner }, at = { k: 1, x: 0, y: 0 };
    const place = () => {
        at.x = Math.min(0, Math.max(1 - at.k, at.x)); at.y = Math.min(0, Math.max(1 - at.k, at.y));
        const t = inner.style;
        t.width = t.height = at.k * 100 + '%'; t.left = at.x * 100 + '%'; t.top = at.y * 100 + '%';
    };
    pressed(el, onClick, (dx, dy) => { const r = el.getBoundingClientRect(); at.x += dx / r.width; at.y += dy / r.height; place(); });
    el.addEventListener('wheel', (e) => {
        e.preventDefault();
        const r = el.getBoundingClientRect(), px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
        const k = Math.min(24, Math.max(1, at.k * Math.exp(-e.deltaY * 0.0015)));
        at.x = px - (px - at.x) * k / at.k; at.y = py - (py - at.y) * k / at.k; at.k = k;
        place();
    });
    view.zoomed = () => at.k > 1.001;
    view.reset = () => { at.k = 1; place(); };
    view.mark = (e) => {
        const r = inner.getBoundingClientRect();
        return { x: +((e.clientX - r.left) / r.width).toFixed(4), y: +((e.clientY - r.top) / r.height).toFixed(4) };
    };
    return view;
}

export async function imageView(file, onClick) {
    const img = new Image();
    img.src = file;
    await img.decode();
    return { ...flat(img, onClick), kind: 'image', w: img.naturalWidth, h: img.naturalHeight, dispose() { img.removeAttribute('src'); } };
}

export async function clipView(file, onClick) {
    const video = h('video');
    video.loop = true;
    video.src = file;
    if (!video.videoWidth) throw new Error('the clip would not open');
    const view = flat(video, onClick), place = view.mark;
    return { ...view, kind: 'clip', video, w: video.videoWidth, h: video.videoHeight,
        shown() { video.play(); },
        mark: (e) => ({ ...place(e), t: +video.currentTime.toFixed(3) }),
        dispose() { video.pause(); video.removeAttribute('src'); video.load(); } };
}

/** A model in a plain studio, turning slowly until somebody takes hold of it. */
export async function modelView(file, onClick) {
    const canvas = h('canvas'), el = h('div.view.model', null, canvas);
    let vp = null, held = false, yaw = 0.35, from = 0;
    const view = { el, kind: 'model', dispose() { if (vp && vp.controls) vp.controls.dispose(); } };
    view.shown = () => {
        // (It wants a canvas that is on the page.)
        vp = sceneViewport(canvas, { controls: { orbitButton: 0, panButton: 2, pointerLock: false } });
        const doc = loadIntoScene(vp.scene, file), b = doc.bounds;
        vp.scene.setEnvironment({ panorama: '/lib/kit/hdri/kloppenheim_06_puresky_2k.hdr', background: false, intensity: 0.9 });
        vp.scene.createLight({ type: 'directional', direction: [-0.5, -1, -0.45], color: [1, 0.97, 0.92], intensity: 2.2, castsShadow: true });
        vp.scene.setTemporalAA(true);
        vp.cam.near = b.size / 500; vp.cam.far = b.size * 50;
        const turn = (y, pitch, away) => vp.reframe(b.center, b.size * away, { yaw: y, pitch });
        turn(yaw, -0.22, 1.4);
        from = vp.cam.dist;
        view.turn = (...a) => { held = true; turn(...a); };
        for (const type of ['mousedown', 'wheel']) canvas.addEventListener(type, () => { held = true; });
        vp.onFrame((dt) => { if (!held) turn(yaw += Math.min(dt, 0.1) * 0.35, -0.22, 1.4); });
    };
    view.zoomed = () => vp.cam.dist < from * 0.99;
    view.reset = () => { held = false; };
    pressed(canvas, onClick);
    view.mark = (e) => {
        const r = canvas.getBoundingClientRect(), shot = vp.scene.toImageData();
        const png = bro.image.encodePng(new Uint8Array(shot.data.buffer, shot.data.byteOffset, shot.data.byteLength), shot.width, shot.height, 4);
        return { x: +((e.clientX - r.left) / r.width).toFixed(4), y: +((e.clientY - r.top) / r.height).toFixed(4), shot: Buffer.from(png).toString('base64') };
    };
    return view;
}

/** An app, running beside this one (apps.js). */
export function appView(item, person) {
    const remote = h('remoteview'), wait = h('div.wait', null, 'Starting…'), el = h('div.view', null, remote, wait);
    let session = null, over = false;
    const view = { el, kind: 'app', w: 16, h: 9, remote, dispose() { over = true; if (session) session.close(); } };
    view.shown = async () => {
        const running = start(item.app), from = Date.now();
        // It listens once its page is there, which takes longer the first time.
        while (!over) {
            session = view.session = bro.remote.connect({ socket: running.socket, name: person, audio: false });
            remote.session = session;
            const state = await new Promise((done) => {
                const now = () => { const s = session.status(); if (s.state !== 'connecting') done(s); };
                session.onstate = now;
                now();
            });
            if (over) return session.close();
            if (state.state === 'connected') {
                wait.remove();
                remote.capture();
                session.onstate = () => { if (session.status().state === 'closed' && !over) el.appendChild(h('div.wait', null, 'It stopped. Say what you thought of it, or move on.')); };
                return;
            }
            session.close();
            if (running.ended()) { wait.textContent = 'This one would not start. You can move on.'; return; }
            if (Date.now() - from > 5000) wait.textContent = 'Still starting. The first time can take half a minute.';
            await new Promise((r) => setTimeout(r, 250));
        }
    };
    /** A picture of the app as it is. */
    view.shot = async () => {
        if (!session || session.status().state !== 'connected') return undefined;
        const r = await session.request(['shot', 'fresh-eyes.png'], { outArg: 1 });
        return r.ok && r.file ? Buffer.from(r.file).toString('base64') : undefined;
    };
    return view;
}
