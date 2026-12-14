// drive.js — the bonfire played: a match struck under the teepee's
// kindling, the fire watched as it takes, a log carried from the heap and
// laid on it, and a frame shot at each moment asked for:
//   bro-headless demos/bonfire demos/bonfire/tests/drive.js -- [at=20,60,120] [carry=90] [view=x,y,z,yaw,pitch,far] [out=demos/bonfire/tests/out/drive]
import { drawSlice, PANELS } from "/lib/fire/slice.js";
import { peakFrequency, puffing } from "/lib/fire/meter.js";
import { embersLight } from "/lib/fire/wood.js";

const rotate = ([x, y, z, w], [vx, vy, vz]) => {
    const tx = 2 * (y * vz - z * vy), ty = 2 * (z * vx - x * vz), tz = 2 * (x * vy - y * vx);
    return [vx + w * tx + (y * tz - z * ty), vy + w * ty + (z * tx - x * tz), vz + w * tz + (x * ty - y * tx)];
};

const args = Object.fromEntries((globalThis.scriptArgs ?? []).map((a) => a.split('=')));
const at = (args.at ?? '20,60,120').split(',').map(Number), carryAt = Number(args.carry ?? 90), out = args.out ?? 'demos/bonfire/tests/out/drive';

while (!globalThis.bonfire) await sleep(50);
const app = globalThis.bonfire;
// (steps=1: the frame steps the app takes, the least and most, each report.)
const stepOf = app.step, steps = { lo: Infinity, hi: -Infinity, n: 0 };
// (flicker=T,S: from T s on, for S s, each frame the fire's light and its
// flame's tip, and how often they come and go.)
const [flickerAt, flickerFor] = (args.flicker ?? '0,0').split(',').map(Number), flicker = [];
app.step = (dt) => {
    steps.lo = Math.min(steps.lo, dt); steps.hi = Math.max(steps.hi, dt); steps.n++;
    stepOf(dt);
    const f = app.fires.fires[0];
    if (flickerFor && f && app.t >= flickerAt && app.t < flickerAt + flickerFor) {
        const m = f.gas.meter(), peak = Math.max(...m.heat);
        let tip = 0;
        for (let y = 0; y < m.heat.length; y++) if (m.heat[y] > 0.1 * peak) tip = (y + 0.5) * f.gas.cell;
        const s = f.shines ?? [0, 0, 0];
        flicker.push({ t: app.t, light: 0.2126 * s[0] + 0.7152 * s[1] + 0.0722 * s[2], tip, kW: m.heat.reduce((a, b) => a + b, 0) / 1000 });
    }
    if (flickerFor && flicker.length && app.t >= flickerAt + flickerFor && !flicker.told) {
        flicker.told = true;
        const dt = (flicker.at(-1).t - flicker[0].t) / (flicker.length - 1), mean = (k) => flicker.reduce((a, s) => a + s[k], 0) / flicker.length;
        const sd = (k) => Math.sqrt(flicker.reduce((a, s) => a + (s[k] - mean(k)) ** 2, 0) / flicker.length);
        const light = peakFrequency(flicker.map((s) => s.light), dt), tip = peakFrequency(flicker.map((s) => s.tip), dt);
        const D = 0.3;
        console.log(`flicker over ${flickerFor} s (${flicker.length} frames): light ${mean('light').toFixed(0)} cd ± ${(sd('light') / mean('light') * 100).toFixed(0)} %, its strongest ${light.f.toFixed(2)} Hz (x${light.standsOut.toFixed(1)}); tip ${mean('tip').toFixed(2)} m ± ${sd('tip').toFixed(2)}, strongest ${tip.f.toFixed(2)} Hz (x${tip.standsOut.toFixed(1)}); puffing for D ${D} m: ${puffing(D).toFixed(2)} Hz; ${mean('kW').toFixed(0)} kW`);
        console.log(`  light, every 1/20 s: ${flicker.filter((_, i) => i % Math.max(1, Math.round(0.05 / dt)) === 0).slice(0, 60).map((s) => s.light.toFixed(0)).join(' ')}`);
    }
};
// (view=x,y,z,yaw,pitch,far: looking at x,y,z from far m.)
if (args.view) {
    const [x, y, z, yaw, pitch, far] = args.view.split(',').map(Number);
    Object.assign(app.view, { at: [x, y, z], yaw, pitch, far });
    app.look();
}
const kindling = app.wood.slice(0, 4);
if (!args.unlit) for (const w of kindling.slice(0, 2)) app.strike(w, null);
const report = () => {
    const segs = app.wood.flatMap((w) => w.piece.segs.filter((s) => s.r > 0.002));
    console.log(`t ${app.t.toFixed(0).padStart(4)} s  ${(app.fires.power / 1000).toFixed(1)} kW  fires ${app.fires.fires.length}  flaming ${segs.filter((s) => s.flaming).length}/${segs.length}  pieces ${app.wood.length}`);
    // Each fire's flame as its grid has it: the heat its gas gives, the
    // height under which 99 % of it is given, where its glow ends, against
    // Heskestad's height for that heat over what burns under it.
    if (args.steps) { console.log(`   ${steps.n} frames, steps ${steps.lo.toFixed(4)} to ${steps.hi.toFixed(4)} s`); Object.assign(steps, { lo: Infinity, hi: -Infinity, n: 0 }); }
    const allSegs =app.wood.flatMap((w) => w.piece.segs);
    console.log(`   the wood gives ${(allSegs.reduce((a, s) => a + s.fuel, 0) * 1000).toFixed(2)} g/s of fuel, ${(allSegs.reduce((a, s) => a + s.steam, 0) * 1000).toFixed(2)} g/s of steam`);
    // The gas about the flaming wood, as the wood feels it (gas.probe).
    const lit = allSegs.filter((s) => s.flaming).map((s) => s.Ts).sort((a, b) => a - b);
    if (lit.length) console.log(`   flaming surfaces: ${lit[0].toFixed(0)} / ${lit[lit.length >> 1].toFixed(0)} / ${lit.at(-1).toFixed(0)} K (least / middle / most; charring wood under 50-75 kW/m2 in cone tests: ~1070-1220 K)`);
    const felt = allSegs.filter((s) => s.flaming && s.gas);
    if (felt.length) {
        const mean = (j) => felt.reduce((a, s) => a + s.gas[j], 0) / felt.length;
        console.log(`   about the ${felt.length} flaming segments: gas ${mean(0).toFixed(0)} K, burning ${(mean(1) / 1e6).toFixed(2)} MW/m3, oxygen ${(mean(2) * 100).toFixed(0)} % of the air's, up ${mean(3).toFixed(2)} m/s`);
    }
    for (const f of app.fires.fires) {
        const miss = f.gas.miss();
        console.log(`   its pressure misses the room its heat asks by ${miss.map((v) => v.toFixed(2)).join(' (most), ')} (mean) 1/s`);
        const m = f.gas.meter(), cell = f.gas.cell, total = m.heat.reduce((a, b) => a + b, 0);
        let sum = 0, L99 = 0, tip = 0;
        for (let y = 0; y < m.heat.length; y++) { sum += m.heat[y]; if (sum < 0.99 * total) L99 = (y + 1) * cell; }
        const peak = Math.max(...m.seen);
        for (let y = 0; y < m.seen.length; y++) if (m.seen[y] > 0.02 * peak) tip = (y + 1) * cell;
        const D = 0.3, hesk = Math.max(0.235 * (total / 1000) ** 0.4 - 1.02 * D, 0);
        const unburnt = m.fuel.reduce((a, b) => a + b, 0);
        if (f.sparks) {
            const all = f.sparks.read(), live = [];
            for (let i = 0; i < all.length; i += 8) if (all[i + 7] > 0 && all[i + 3] > 650) live.push(all.subarray(i, i + 8));
            const ys = live.map((s) => s[1]).sort((a, b) => a - b), Ts = live.map((s) => s[3]).sort((a, b) => a - b), mid = (a) => a[a.length >> 1] ?? 0;
            console.log(`   sparks: ${f.sparks.flung} flung, ${live.length} glowing, heights ${mid(ys).toFixed(2)} / ${(ys.at(-1) ?? 0).toFixed(2)} m (middle / most), heat ${mid(Ts).toFixed(0)} K, radius ${(mid(live.map((s) => s[7]).sort((a, b) => a - b)) * 1000).toFixed(2)} mm` +
                (f.sound ? `; heard: ${f.sound.cracks} cracks, roar ${f.sound.now.roar.toFixed(3)} below ${f.sound.now.cutoff.toFixed(0)} Hz, hiss ${f.sound.now.hiss.toFixed(3)}` : ''));
        }
        console.log(`   fire at ${f.foot[0].toFixed(2)},${f.foot[2].toFixed(2)}: shines ${(f.shines ?? [0, 0, 0]).map((c) => c.toFixed(0)).join('/')} cd; its gas gives ${(total / 1000).toFixed(1)} kW (its wood ${(f.power / 1000).toFixed(1)}, handed it last step ${(f.handed.fuel * 15e3).toFixed(1)} in ${f.handed.sources} sources over ${(f.handed.dt * 1000).toFixed(1)} ms), unburnt in it ${(unburnt * 1000).toFixed(1)} g, 99 % below ${L99.toFixed(2)} m, glow to ${tip.toFixed(2)} m, Heskestad ${hesk.toFixed(2)} m`);
        // Up its middle: the heat there, the soot and the glow in each height's row.
        const rows = [0.1, 0.3, 0.5, 0.8, 1.1, 1.5, 2.0].map((z) => Math.min(Math.round(z / cell), m.centre.length - 1));
        console.log('     ' + rows.map((y) => `${(y * cell).toFixed(1)}m soot ${(m.soot[y] * 1e6).toFixed(1)} pale ${(m.pale[y] * 1e6).toFixed(1)} fuel ${(m.fuel[y] * 1e6).toFixed(1)} mg, smoke up ${(m.paleUp[y] * 1000).toFixed(3)} g/s, glow ${(m.seen[y] / peak * 100).toFixed(1)}%`).join(' | '));
        const fuelIn = app.wood.flatMap((w) => w.piece.segs).reduce((a, s) => a + s.fuel, 0), up = m.paleUp[Math.round(1.0 / cell)];
        const radiated = m.light.reduce((a, b) => a + b, 0), hottest = Math.max(...m.centre) + 290;
        // (And its wood's hot surfaces: what they shine out, as fires.js
        // has the ash keep some in; the char burning at them heats them.)
        // (What leaves the heap: each surface's light, less what the others'
        // falls back on it, as fires.js has them light each other.)
        const near = app.wood.filter((w) => Math.hypot(w.pose[0] - f.foot[0], w.pose[2] - f.foot[2]) < 0.6);
        const back = embersLight(near.map((w) => w.piece), near.map((w) => w.piece.segs.map((_, i) => {
            const a = rotate(w.pose.slice(3), [0, w.piece.along(i), 0]);
            return [w.pose[0] + a[0], w.pose[1] + a[1], w.pose[2] + a[2]];
        })));
        let shone = 0;
        near.forEach((w, p) => w.piece.segs.forEach((s, i) => {
            if (s.r > 0.002 && s.Ts > 500) shone += (0.9 * 5.67e-8 * (s.Ts ** 4 - 290 ** 4) * (1 - 0.4 * s.ash) - 0.9 * back[p][i]) * w.piece.area(i);
        }));
        console.log(`     radiates ${(radiated / Math.max(total, 1) * 100).toFixed(0)} % of its gas's heat (wood fires: 20-35 %), hottest on its middle ${hottest.toFixed(0)} K; its wood's surfaces shine ${(shone / 1000).toFixed(1)} kW more, ${((radiated + shone) / Math.max(total + shone, 1) * 100).toFixed(0)} % of all it gives`);
        const fvMost = Math.max(...m.fvMost), sootUp = m.sootUp[Math.round(1.0 / cell)];
        console.log(`     soot: most ${(fvMost * 1e6).toFixed(2)} ppm by volume (wood flames: ~0.5-2), its yield at 1 m ${(sootUp / Math.max(fuelIn, 1e-9) * 100).toFixed(2)} % of the fuel (wood: ~1-1.5 %)`);
        console.log(`     smoke yield at 1 m: ${(up / Math.max(fuelIn, 1e-9) * 100).toFixed(1)} % of the fuel (wood flaming: ~1 %)`);
    }
};
let shot = 0, carried = false;
const frames = (s) => { for (let i = 0; i < Math.round(s * 60); i++) advanceTime(1000 / 60); };
while (shot < at.length) {
    frames(1);
    await app.fires.settled();
    if (!carried && app.t >= carryAt) {
        // A log from the heap, onto the fire.
        const log = app.wood.find((w) => Math.hypot(w.pose[0] - 1.6, w.pose[2] - 0.9) < 0.5);
        if (log) {
            app.carry(log);
            app.holdAt = [0.05, 0.65, 0.0];
            frames(2.5);
            app.carry(null);
            app.holdAt = null;
            console.log(`carried a log ${log.piece.length.toFixed(2)} m long, ${(2 * log.piece.radius * 100).toFixed(0)} cm thick, to the fire`);
        }
        carried = true;
    }
    if (Math.round(app.t) % 10 === 0) report();
    if (app.t >= at[shot]) {
        // (dark=1: the smoke unlit, to see what is the smoke's and what the flame's.)
        if (args.dark) for (const f of app.fires.fires) if (f.flames) { f.flames.update(app.t, { fire: [0, 0, 0] }); }
        // (bare=1: no flames drawn, to see the wood under them.)
        if (args.bare) for (const f of app.fires.fires) if (f.flames) f.flames.node.visible = false;
        flush();
        screenshot(`${out}_${shot}.png`, '#stage');
        // (slice=1: each fire's gas through its middle, beside the frame.)
        if (args.slice) {
            for (const [k, f] of app.fires.fires.entries()) {
                const [NX, NY] = f.gas.size, scale = 2, id = `slice${shot}_${k}`;
                const c = document.createElement('canvas');
                c.id = id;
                c.setAttribute('width', String((NX * PANELS.length + PANELS.length) * scale + 8));
                c.setAttribute('height', String(NY * scale + 24));
                c.style.cssText = 'position:fixed;left:0;top:0;display:block';
                document.body.appendChild(c);
                flush();
                const ctx = c.getContext('2d');
                ctx.fillStyle = '#222'; ctx.fillRect(0, 0, c.width, c.height);
                ctx.font = '11px sans-serif'; ctx.fillStyle = '#ddd';
                PANELS.forEach((p, i) => ctx.fillText(p.name, 4 + i * (NX + 1) * scale, 12));
                drawSlice(ctx, f.gas, 4, 18, scale);
                flush();
                screenshot(`${out}_${shot}_slice${k}.png`, `#${id}`);
                c.remove();
            }
        }
        // (film=N,S: N more frames S s apart, after this one, to see it move.)
        if (args.film) {
            const [n, every] = args.film.split(',').map(Number);
            for (let k = 1; k <= n; k++) {
                for (let i = 0; i < Math.round(every * 60); i++) advanceTime(1000 / 60);
                flush();
                screenshot(`${out}_${shot}_film${k}.png`, '#stage');
            }
            console.log(`filmed ${n} frames ${every} s apart`);
        }
        const cs = app.scene.cullStats();
        for (const w of app.wood.filter((w) => Math.hypot(w.pose[0], w.pose[2]) < 0.8)) {
            console.log(`   piece ${w.piece.length.toFixed(2)} m at ${w.pose.slice(0, 3).map((v) => v.toFixed(2)).join(',')} r ${(w.piece.radius * 1000).toFixed(0)} mm, left ${(w.piece.left * 100).toFixed(0)} %`);
        }
        // (And what lies further off: where, how hot, whether alight.)
        for (const w of app.wood.filter((w) => Math.hypot(w.pose[0], w.pose[2]) >= 0.8)) {
            const segs = w.piece.segs;
            console.log(`   far piece ${w.piece.length.toFixed(2)} m at ${w.pose.slice(0, 3).map((v) => v.toFixed(2)).join(',')}, hottest ${Math.max(...segs.map((s) => s.Ts)).toFixed(0)} K, ${segs.filter((s) => s.flaming).length} of ${segs.length} flaming, charred ${(Math.max(...segs.map((s) => s.char / Math.max(s.r, 1e-6))) * 100).toFixed(0)} %`);
        }
        console.log(`wrote ${out}_${shot}.png at ${app.t.toFixed(0)} s, exposure EV ${cs.exposureEv?.toFixed(2)} (metered ${cs.meteredEv?.toFixed(2)})`);
        shot++;
    }
}
