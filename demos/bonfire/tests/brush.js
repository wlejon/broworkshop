// brush.js — the farm's brush pile (preset=brush) lit at its foot and
// watched: at each moment asked for, how much of it is alight and where
// (by side, and low / high), its heat, and a frame.
//   bro-headless demos/bonfire demos/bonfire/tests/brush.js -- preset=brush [at=10,30,60] [wind=x,z] [view=x,y,z,yaw,pitch,far] [film=N,S] [out=demos/bonfire/tests/out/brush]
const args = Object.fromEntries((globalThis.scriptArgs ?? []).map((a) => a.split('=')));
const at = (args.at ?? '10,30,60').split(',').map(Number), out = args.out ?? 'demos/bonfire/tests/out/brush';

while (!globalThis.bonfire) await sleep(50);
const app = globalThis.bonfire;
if (args.view) {
    const [x, y, z, yaw, pitch, far] = args.view.split(',').map(Number);
    Object.assign(app.view, { at: [x, y, z], yaw, pitch, far });
    app.look();
}
if (args.wind) {
    // (A steady breeze, for the spread against and with it.)
    const w = args.wind.split(',').map(Number);
    const fires = app.fires, stepOf = fires.step.bind(fires);
    fires.step = (dt, wood) => stepOf(dt, wood, w);
}
app.ignitePreset();
if (args.blaze) {
    // (blaze=1: its heart lit too, to see it in full blaze without waiting minutes.)
    for (const w of app.wood) if (w.pose[1] < 0.8 && Math.hypot(w.pose[0], w.pose[2]) < 1.3) for (let i = 0; i < w.piece.n; i++) w.piece.light(i, 65e3, 10);
}

const rotate = ([x, y, z, w], [vx, vy, vz]) => {
    const tx = 2 * (y * vz - z * vy), ty = 2 * (z * vx - x * vz), tz = 2 * (x * vy - y * vx);
    return [vx + w * tx + (y * tz - z * ty), vy + w * ty + (z * tx - x * tz), vz + w * tz + (x * ty - y * tx)];
};
const report = () => {
    // Alight by quarter (+x, +z, -x, -z) and by height.
    const quarter = [[0, 0], [0, 0], [0, 0], [0, 0]], band = [[0, 0], [0, 0], [0, 0]];
    let glowing = 0, all = 0;
    for (const w of app.wood) {
        if (Math.hypot(w.pose[0], w.pose[2]) > 3) continue;
        w.piece.segs.forEach((s, i) => {
            if (s.r <= 0.002) return;
            const a = rotate(w.pose.slice(3), [0, w.piece.along(i), 0]);
            const x = w.pose[0] + a[0], y = w.pose[1] + a[1], z = w.pose[2] + a[2];
            const q = Math.abs(x) > Math.abs(z) ? (x > 0 ? 0 : 2) : (z > 0 ? 1 : 3);
            const b = y < 0.5 ? 0 : y < 1.1 ? 1 : 2;
            quarter[q][1]++; band[b][1]++; all++;
            if (s.flaming) { quarter[q][0]++; band[b][0]++; }
            if (s.Ts > 800) glowing++;
        });
    }
    const pc = ([a, n]) => `${n ? Math.round(100 * a / n) : 0}%`.padStart(4);
    const f = app.fires.fires;
    console.log(`t ${app.t.toFixed(0).padStart(4)} s  ${(app.fires.power / 1e6).toFixed(2)} MW  fires ${f.length}  pieces ${app.wood.length}  flaming +x ${pc(quarter[0])} +z ${pc(quarter[1])} -x ${pc(quarter[2])} -z ${pc(quarter[3])} | low ${pc(band[0])} mid ${pc(band[1])} high ${pc(band[2])} | glowing ${glowing}/${all}` +
        f.map((fi) => ` | sparks ${fi.sparks?.flung ?? 0} | sources ${fi.handed?.sources ?? 0}`).join(''));
};
let shot = 0, next = 5;
while (shot < at.length) {
    for (let i = 0; i < 60; i++) advanceTime(1000 / 60);
    await app.fires.settled();
    if (app.t >= next) { report(); next += 5; }
    if (app.t >= at[shot]) {
        flush();
        screenshot(`${out}_${shot}.png`, '#stage');
        if (args.film) {
            const [n, every] = args.film.split(',').map(Number);
            for (let k = 1; k <= n; k++) {
                for (let i = 0; i < Math.round(every * 60); i++) advanceTime(1000 / 60);
                flush();
                screenshot(`${out}_${shot}_film${k}.png`, '#stage');
            }
        }
        if (args.slice) {
            // (slice=1: the gas through the fire's middle, beside the frame.)
            const { drawSlice, PANELS } = await import("/lib/fire/slice.js");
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
        if (args.profile && !args.perf) {
            // (profile=1: by half-metre of height, the hottest gas, how much
            // of it is flame-hot, and the fuel still unburnt there.)
            for (const f of app.fires.fires) {
                const [NX, NY, NZ] = f.gas.size, cell = f.gas.cell, g = f.gas.readGas();
                const rows = [];
                for (let band = 0; band * 0.5 < NY * cell; band++) {
                    let hot = 0, flame = 0, fuel = 0;
                    for (let y = Math.floor(band * 0.5 / cell); y < Math.min(NY, Math.floor((band + 1) * 0.5 / cell)); y++)
                        for (let z = 0; z < NZ; z++) for (let x = 0; x < NX; x++) {
                            const i = 4 * (x + NX * (y + NY * z));
                            hot = Math.max(hot, g[i]);
                            if (g[i] > 0.9) flame += cell ** 3;
                            fuel += g[i + 1] * cell ** 3;
                        }
                    rows.push(`${(band * 0.5).toFixed(1)}m ${(293 + 1000 * hot).toFixed(0)}K flame ${flame.toFixed(2)}m3 fuel ${(fuel * 1000).toFixed(1)}g`);
                }
                console.log(`gas by height: ${rows.join(' | ')}`);
            }
        }
        const cs = app.scene.cullStats();
        console.log(`wrote ${out}_${shot}.png at ${app.t.toFixed(0)} s, exposure EV ${cs.exposureEv?.toFixed(2)}`);
        shot++;
    }
}
if (args.perf) {
    // (perf=1: frames as a window runs them, unpaced: what each costs.)
    if (args.gpu) {
        // (gpu=1: the GPU's ms a frame, by pass and by kernel.)
        const g = perf.measure({ frames: 120, warm: 20, budget: 1000 / 60, stepMs: 16 });
        const top = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', ');
        console.log(`gpu: total ${g.total.mean.toFixed(2)} ms (scene ${g.gpu.mean.toFixed(2)}, kernels ${g.kernels.mean.toFixed(2)})`);
        console.log(`passes: ${top(g.passes)}`);
        console.log(`kernels: ${top(g.kernelsBy)}`);
    }
    if (args.profile) bro.profiler.start({ hz: 2000, threads: args.profile });
    const r = runFrames(Number(args.perf) > 1 ? Number(args.perf) : 180, { refreshHz: 0 });
    const m = r.frameMs;
    console.log(`frames: mean ${m.mean.toFixed(1)} ms, median ${m.median.toFixed(1)}, p90 ${m.p90.toFixed(1)}, max ${m.max.toFixed(1)}`);
    // (profile=main|workers|all: where the time went, its text report.)
    if (args.profile) {
        const p = bro.profiler.stop({ report: true, callers: true });
        console.log(p.report ?? '');
        // (Who calls the three hottest functions, each with its share.)
        for (const hot of p.functions.slice(0, 3)) {
            const i = p.functions.indexOf(hot);
            const by = p.callers.filter((e) => e.callee === i).slice(0, 4).map((e) => `${p.functions[e.caller].name.slice(0, 90)} (${e.count})`);
            console.log(`${hot.name.slice(0, 60)} <- ${by.join(' | ')}`);
        }
    }
}
