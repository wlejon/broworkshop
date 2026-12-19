// hands.js — what one does in the valley: looks and walks, takes the stream by
// the hand and moves it, rewrites the rules, undoes either, and lets time go
// by. Every change goes by the host's one way (world/host.js), as it would
// from anywhere else: `valley.host.change(...)` from bro-ctl is the same.
import { grid } from "/lib/nature/build.js";
import { createLand, wrongWith } from "/app/world/land.js";

const $ = (id) => document.getElementById(id);
const PHASES = [[5, 'night'], [8, 'early'], [11, 'morning'], [15, 'midday'], [18.5, 'afternoon'], [20.5, 'evening'], [22, 'dusk'], [24, 'night']];

/** s seconds in words. */
export function long(s) {
    const [n, unit] = s < 90 ? [s, 'second'] : s < 5400 ? [s / 60, 'minute'] : s < 129600 ? [s / 3600, 'hour'] : [s / 86400, 'day'], k = Math.round(n);
    return `${k} ${unit}${k === 1 ? '' : 's'}`;
}

/** The hands on `place`, over its `canvas`. */
export function createHands(place, canvas) {
    const { host, scene, cam, land } = place, keys = new Set();
    let moving = false, held = null, sayUntil = 0, rule = host.rules.includes('deer') ? 'deer' : host.rules[0];

    const say = (text, s = 9) => { $('told').textContent = text; $('told').classList.add('shown'); sayUntil = performance.now() + 1000 * s; };
    /** Do `change`, a promise of host's, and say how it went. */
    const doing = async (change, done) => {
        try { const c = await change; say(c ? done(c) : 'There is nothing to do.'); return true; }
        catch (e) { say(`Nothing was changed: ${e.message}`); return false; }
    };

    // Where the stream would go, as it is being moved: a ribbon over the land.
    const ribbon = (course) => {
        const to = createLand(course), z0 = held.z - held.wide, long = 2 * held.wide;
        return grid(2, 120, (u, v, o) => {
            const z = z0 + v * long, x = to.middle(z) + (u - 0.5) * 2 * to.halfWidth(z);
            o.p[0] = x; o.p[1] = Math.max(0, land.landAt(x, z)) + 0.12; o.p[2] = z;
            o.c = [0.015, 0.1, 0.22, 0.6];
        });
    };
    let mark = null;
    const show = (course) => {
        if (!course) { mark?.destroy(); mark = null; return; }
        const data = ribbon(course);
        if (mark) mark.updateMesh(data);
        else mark = scene.createMesh({ name: 'where to', data, color: [1, 1, 1, 0.99], roughness: 0.9, doubleSided: true, castsShadow: false });
    };
    /** Where on the water's level the pointer is, or null. */
    const under = (e) => {
        const r = canvas.getBoundingClientRect(), ray = scene.unprojectLocal(e.clientX - r.left, e.clientY - r.top);
        if (!ray || ray.dir[1] > -0.01) return null;
        // (Down to the land, not through it.)
        let t = 0;
        for (let i = 0; i < 400; i++) {
            const x = ray.origin[0] + t * ray.dir[0], y = ray.origin[1] + t * ray.dir[1], z = ray.origin[2] + t * ray.dir[2], over = y - Math.max(0, land.landAt(x, z));
            if (over < 0.02) return [x, z];
            t += Math.max(0.02, 0.5 * over);
            if (t > 400) return null;
        }
        return null;
    };

    const setMoving = (on) => {
        moving = on;
        $('move').classList.toggle('on', on);
        canvas.style.cursor = on ? 'grab' : '';
        if (on) say('Take the stream and draw it aside.');
        held = null;
        show(null);
    };
    canvas.addEventListener('mousedown', (e) => {
        if (!moving || e.button !== 0) return;
        const at = under(e);
        if (!at || land.pastEdge(...at) > 1.5) { say('Take hold of the stream itself.'); return; }
        held = { from: at[0], z: at[1], wide: 16, course: null };
    });
    addEventListener('mousemove', (e) => {
        if (held) {
            const at = under(e);
            if (!at) return;
            const by = at[0] - held.from, wide = Math.max(16, 2.6 * Math.abs(by)), course = [...host.course, { z: held.z, wide, by }], wrong = wrongWith(course);
            if (wrong) { say(`No farther: ${wrong}.`, 3); return; }
            Object.assign(held, { wide, course: Math.abs(by) > 0.3 ? course : null, by });
            show(held.course);
        } else if ((e.buttons & 1) && e.target === canvas) {
            cam.yaw += e.movementX * 0.003;
            cam.pitch = Math.max(-1.5, Math.min(1.5, cam.pitch - e.movementY * 0.003));
        }
    });
    addEventListener('mouseup', async () => {
        if (!held) return;
        const { course, by } = held;
        if (!course) { held = null; return; }
        const says = `the stream was moved ${Math.abs(by).toFixed(1)} m to the ${by > 0 ? 'east' : 'west'}`;
        held = null;
        say('Trying it…');
        // (Where it is to go is shown till it goes there.)
        const went = doing(host.change({ course, says }), () => `So: ${says}. Its old bed will green over in a few days.`);
        moving = false;
        $('move').classList.remove('on');
        canvas.style.cursor = '';
        await went;
        if (!held) show(null);
    });

    const typing = () => document.activeElement === $('text');
    addEventListener('keydown', (e) => { if (!typing()) keys.add(e.key.toLowerCase()); else if (e.key === 'Escape') $('text').blur(); });
    addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

    // The rules, each as its text.
    const wrong = (text) => { $('wrong').textContent = text; $('wrong').classList.toggle('shown', Boolean(text)); };
    const open = (name) => {
        rule = name;
        $('text').value = host.rule(name);
        for (const t of $('tabs').children) t.classList.toggle('on', t.dataset.rule === name);
        wrong('');
    };
    const apply = async (text) => {
        wrong('Trying it…');
        try {
            const c = await host.change({ rule, text });
            wrong('');
            say(c ? `The rule ${rule} is as you have written it.` : `The rule ${rule} is so already.`);
        } catch (e) { wrong(`${e.line ? `Line ${e.line}: ` : ''}${e.message}. Nothing was changed.`); }
    };
    for (const name of host.rules) {
        const tab = document.createElement('button');
        tab.textContent = tab.dataset.rule = name;
        tab.onclick = () => open(name);
        $('tabs').appendChild(tab);
    }
    const shut = () => { $('editor').classList.remove('shown'); $('told').classList.remove('aside'); $('rules').classList.remove('on'); $('text').blur(); };
    $('rules').onclick = () => {
        if ($('editor').classList.contains('shown')) { shut(); return; }
        $('editor').classList.add('shown');
        $('told').classList.add('aside');
        $('rules').classList.add('on');
        open(rule);
    };
    $('shut').onclick = shut;
    $('apply').onclick = () => apply($('text').value);
    $('shipped').onclick = async () => { const text = host.shipped(rule); $('text').value = text; await apply(text); };

    $('move').onclick = () => setMoving(!moving);
    const reopen = () => { if ($('editor').classList.contains('shown')) open(rule); };
    $('undo').onclick = async () => { if (await doing(host.undo(), (c) => `Undone: ${c.says}.`)) reopen(); };
    $('redo').onclick = async () => { if (await doing(host.redo(), (c) => `Done again: ${c.says}.`)) reopen(); };
    /** Let s seconds go by, and say what came about in them. */
    const pass = (s) => {
        const from = host.world.time;
        host.skip(s);
        const wait = () => {
            if (host.world.time < from + s) { requestAnimationFrame(wait); return; }
            const tale = host.world.tale.filter((t) => t.time > from);
            say(`${long(s)} later. ${tale.slice(-3).map((t) => t.says).join(' ')}`, 14);
        };
        wait();
    };
    $('hourOn').onclick = () => pass(3600);
    $('dayOn').onclick = () => pass(86400);
    $('deer').onclick = () => place.findDeer();
    host.onTrouble = (e) => { say(`The world could not go on by it: ${e.message}.`, 20); reopen(); };

    let shown = '';
    return {
        say,
        /** The valley is in sight: say how long it was alone, and what came about. */
        begin() {
            const { seconds, tale, mended, spoilt } = host.since;
            if (spoilt) say('The valley that was saved could not be read, and was put aside: this is a new one.', 20);
            else if (mended.length) say(`While you were away ${mended.at(-1)}.`, 20);
            else if (seconds > 60) say(`You were away ${long(seconds)}. ${tale.slice(-4).map((t) => t.says).join(' ') || 'Nothing much came about.'}`, 18);
            else say('Drag to look, WASD to walk.');
            $('hands').classList.add('shown');
        },
        /** Walk as the keys say, dt s on. */
        walk(dt, tread) {
            const f = (keys.has('w') ? 1 : 0) - (keys.has('s') ? 1 : 0), r = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0);
            if (!f && !r) return;
            // (One walks with wide eyes, whatever was looked at from afar.)
            cam.fov += (46 - cam.fov) * Math.min(1, 3 * dt);
            const [x0, y0, z0] = cam.eye, step = (keys.has('shift') ? 5 : 1.8) * dt, s = Math.sin(cam.yaw), c = Math.cos(cam.yaw);
            const x = x0 + step * (s * f + c * r), z = z0 + step * (-c * f + s * r);
            cam.eye = [x, y0 + tread(x, z) - tread(x0, z0), z];
        },
        update() {
            const { time } = host.world, h = time / 3600 % 24;
            const now = [`${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor(h % 1 * 60)).padStart(2, '0')}`, `day ${1 + Math.floor(time / 86400)}, ${PHASES.find(([to]) => h < to)[1]}`, host.past.length, host.ahead.length].join('|');
            if (now !== shown) {
                shown = now;
                [$('hour').textContent, $('phase').textContent] = now.split('|');
                $('undo').disabled = !host.past.length;
                $('redo').disabled = !host.ahead.length;
                $('undo').title = host.past.at(-1) ?? '';
            }
            if (sayUntil && performance.now() > sayUntil) { sayUntil = 0; $('told').classList.remove('shown'); }
        },
    };
}
