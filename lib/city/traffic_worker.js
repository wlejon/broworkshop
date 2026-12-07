// lib/city/traffic_worker.js — the traffic simulation off the page's thread.
// Messages in: { init: { graph (trafficGraph), count, seed, edgeDensity, lines, names } }
// then { frame: { dt, eye, fwd, range, tiers } } (and { close: { x, z, r } }: the roads there
// wrecked, traffic.js's close; { blast: { x, z, r0, r1, speed, front, wrecked } }: an impact's
// blast throwing the cars, its blast; { block: { pts, r } }: rubble come down on them there, its
// block; { crush: { pts, r } }: something rolling over them there, the road left open); out, a frame each (stats.crushed: the cars rubble crushed, ever; thrown: the cars a
// blast has thrown, walled: of them, stopped against a building, buried: crushed where they lay):
// { bufs: [Float32Array a type and tier], stats, crashes: what thrown cars struck since the last
// frame, traffic.js's crashes } (bufs transferred).

import { createTraffic, carInstances } from "./traffic.js";

let traffic = null, names = null, crushed = 0;
self.onmessage = (ev) => {
    const m = ev.data;
    if (m.init) {
        traffic = createTraffic(m.init.graph, { count: m.init.count, seed: m.init.seed, edgeDensity: m.init.edgeDensity, lines: m.init.lines, walls: m.init.walls });
        names = m.init.names;
        self.postMessage({ ready: { cars: traffic.cars.length, lanes: traffic.lanes.length, typeCounts: names.map((n) => traffic.cars.filter((c) => c.type === n).length) } });
        return;
    }
    if (m.close && traffic) { traffic.close(m.close.x, m.close.z, m.close.r); return; }
    if (m.blast && traffic) { const b = m.blast; traffic.blast(b.x, b.z, b.r0, b.r1, b.speed, b.front, b.wrecked); return; }
    if (m.block && traffic) { crushed += traffic.block(m.block.pts, m.block.r); return; }
    if (m.crush && traffic) { crushed += traffic.block(m.crush.pts, m.crush.r, false); return; }
    if (m.frame && traffic) try {
        const f = m.frame;
        const t0 = performance.now();
        traffic.step(f.dt, f.eye);
        const t1 = performance.now();
        const bufs = carInstances(traffic, names, f.eye, f.fwd, f.range, f.tiers);
        const t2 = performance.now();
        let moving = 0, thrown = 0, walled = 0, buried = 0, flying = 0, highest = 0;
        const trams = [];
        if (f.stats) {
            const p = [0, 0, 0, 0, 0];
            for (const c of traffic.cars) {
                if (c.v > 1) moving++;
                if (c.thrown) { thrown++; if (c.thrown.walled) walled++; if (c.thrown.crushed) buried++; if (c.thrown.y > 0) { flying++; highest = Math.max(highest, c.thrown.y); } }
                if (c.route) { traffic.pose(c, p); trams.push([p[0], p[1], p[2], p[3], p[4], c.route.name, c.dwell > 0]); }
            }
        }
        self.postMessage({ bufs, stats: { time: traffic.time, stepMs: t1 - t0, poseMs: t2 - t1, moving, trams, crushed, thrown, walled, buried, flying, highest }, crashes: traffic.crashes.splice(0) }, bufs.map((b) => b.buffer));
    } catch (err) {
        console.error('traffic worker: ' + err + '\n' + err.stack);
    }
};
