// One thing on the stage: an image, a clip, a 3D model or an app running on the
// server. Every view has
//   el                 its box
//   mark(e)            where a click was, to keep with what is said there
//   dispose()
// and flat ones share a `lens` (zoom and drag), models an orbit, so that two
// side by side are always looked at in the same way.
import { h } from "/lib/kit/dom.js";
import { sceneViewport } from "/lib/kit/viewport3d.js";
import { loadIntoScene } from "/lib/kit/mesh-file.js";

/** What part of a picture is in view: `k` times its fitted size, its corner at x, y (in boxes). */
export function createLens() {
    const lens = { k: 1, x: 0, y: 0, views: [] };
    lens.apply = () => {
        const least = 1 - lens.k;
        lens.x = Math.min(0, Math.max(least, lens.x));
        lens.y = Math.min(0, Math.max(least, lens.y));
        for (const v of lens.views) {
            const t = v.inner.style;
            t.width = t.height = lens.k * 100 + '%';
            t.left = lens.x * 100 + '%'; t.top = lens.y * 100 + '%';
        }
    };
    return lens;
}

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

function flat(media, lens, onClick) {
    const inner = h('div.inner', null, media), el = h('div.view', null, inner), view = { el, inner };
    lens.views.push(view);
    pressed(el, onClick, (dx, dy) => { const r = el.getBoundingClientRect(); lens.x += dx / r.width; lens.y += dy / r.height; lens.apply(); });
    el.addEventListener('wheel', (e) => {
        e.preventDefault();
        const r = el.getBoundingClientRect(), px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
        const k = Math.min(24, Math.max(1, lens.k * Math.exp(-e.deltaY * 0.0015)));
        lens.x = px - (px - lens.x) * k / lens.k;
        lens.y = py - (py - lens.y) * k / lens.k;
        lens.k = k;
        lens.apply();
    });
    view.mark = (e) => {
        const r = inner.getBoundingClientRect();
        return { x: +((e.clientX - r.left) / r.width).toFixed(4), y: +((e.clientY - r.top) / r.height).toFixed(4) };
    };
    return view;
}

export async function imageView(file, lens, onClick) {
    const img = new Image();
    img.src = file;
    await img.decode();
    return { ...flat(img, lens, onClick), kind: 'image', w: img.naturalWidth, h: img.naturalHeight, dispose() { img.removeAttribute('src'); } };
}

export async function clipView(file, lens, onClick) {
    const video = h('video');
    video.src = file;
    if (!video.videoWidth) throw new Error('the clip would not open');
    const view = flat(video, lens, onClick), place = view.mark;
    return { ...view, kind: 'clip', video, w: video.videoWidth, h: video.videoHeight,
        mark: (e) => ({ ...place(e), t: +video.currentTime.toFixed(3) }),
        dispose() { video.pause(); video.removeAttribute('src'); video.load(); } };
}

/** A model in a plain studio. `orbit` is shared: { views: [] }. */
export async function modelView(file, orbit, onClick) {
    const canvas = h('canvas'), el = h('div.view.model', null, canvas);
    let vp = null;
    const view = { el, kind: 'model', w: 1, h: 1, dispose() { orbit.views.splice(orbit.views.indexOf(view), 1); if (vp && vp.controls) vp.controls.dispose(); } };
    // It wants a canvas that is on the page.
    view.shown = () => {
        vp = sceneViewport(canvas, { controls: { orbitButton: 0, panButton: 2, pointerLock: false, onChange: () => { orbit.led = view; } } });
        const doc = loadIntoScene(vp.scene, file), b = doc.bounds;
        vp.scene.setEnvironment({ panorama: '/lib/kit/hdri/kloofendal_43d_clear_puresky_2k.hdr', background: false, intensity: 0.9 });
        vp.scene.createLight({ type: 'directional', direction: [-0.5, -1, -0.45], color: [1, 0.97, 0.92], intensity: 2.2, castsShadow: true });
        vp.scene.setTemporalAA(true);
        vp.cam.near = b.size / 500; vp.cam.far = b.size * 50;
        vp.reframe(b.center, b.size * 1.9, { yaw: 0.6, pitch: -0.3 });
        view.look = { cam: vp.cam, center: b.center, size: b.size };
        view.turn = (yaw, pitch, away, at) => vp.reframe(at, away, { yaw, pitch });
        vp.onFrame(() => {
            const from = orbit.led;
            if (!from || from === view || !from.look) return;
            const a = from.look, put = (p) => p.map((v, i) => (v - a.center[i]) / a.size * b.size + b.center[i]);
            vp.cam.rot = a.cam.rot.slice(); vp.cam.pivot = put(a.cam.pivot); vp.cam.pos = put(a.cam.pos);
        });
    };
    pressed(canvas, onClick);
    view.mark = (e) => {
        const r = canvas.getBoundingClientRect(), shot = vp.scene.toImageData();
        const png = bro.image.encodePng(new Uint8Array(shot.data.buffer, shot.data.byteOffset, shot.data.byteLength), shot.width, shot.height, 4);
        return { x: +((e.clientX - r.left) / r.width).toFixed(4), y: +((e.clientY - r.top) / r.height).toFixed(4), shot: Buffer.from(png).toString('base64') };
    };
    orbit.views.push(view);
    return view;
}

/** An app on the server's machine, `open()` having started it there. */
export function appView(store, item, person) {
    const remote = h('remoteview'), wait = h('div.wait', null, 'Starting…'), el = h('div.view', null, remote, wait);
    let session = null, over = false;
    const view = { el, kind: 'app', w: 16, h: 9, remote, dispose() { over = true; if (session) session.close(); } };
    view.shown = async () => {
        const { socket } = await store.open(item.id);
        // It takes a moment to start listening.
        for (let tries = 0; !over; ++tries) {
            session = view.session = bro.remote.connect({ socket, name: person, mic: false, ...(store.machine ? { ssh: store.machine } : {}) });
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
            if (tries >= 40) throw new Error(state.message);
            await new Promise((r) => setTimeout(r, 500));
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
