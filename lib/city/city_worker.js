// Grows a city off the main thread: generates it (or finds it in the cache),
// leaving it in the cache for the page to read back (cache.js growInWorker).
// The page waits on the reply, so a cold start or a lib/city edit costs it
// the wait, not a frozen window. An app's worker script imports its site
// maker and calls serveGrow(siteOf), siteOf(params) making the site from what
// the page sent (growInWorker's `params`: a seed, say):
//
//   import { makeSite } from "./site.js";
//   import { serveGrow } from "/lib/city/city_worker.js";
//   serveGrow((p) => makeSite(p.seed));
//
// message in:  { sources, dir, mounts, params }   (dir: the cache dir; mounts: each source mount's real path)
// message out: { ok, hit, ms } or { ok: false, error }, and before it, while
//   a city grows, { progress }: { stage } as each of generateCity's stages
//   begins, and the streets traced since the last, every PERIOD ms:
//   { lines: { pts: Float32Array (x, z pairs), ends: Int32Array (each line's
//   end, in points), levels: Uint8Array (0 arterial, 1 street) } }; then
//   { ground } once the roads are packed (ground.js packRoads: no surfaces yet)

import { loadOrGenerateCity, cachedCity } from "./cache.js";

// (A worker has performance, not the page's perf; generation times its stages with it.)
globalThis.perf ??= performance;

const PERIOD = 40;

function progressHooks() {
    let pts = [], ends = [], levels = [], last = perf.now();
    const flush = () => {
        if (!ends.length) return;
        const lines = { pts: new Float32Array(pts), ends: new Int32Array(ends), levels: new Uint8Array(levels) };
        self.postMessage({ progress: { lines } }, [lines.pts.buffer, lines.ends.buffer, lines.levels.buffer]);
        pts = []; ends = []; levels = []; last = perf.now();
    };
    return {
        stage(name) { flush(); self.postMessage({ progress: { stage: name } }); },
        ground(g) { flush(); self.postMessage({ progress: { ground: g } }); },
        line(line) {
            for (const v of line.pts) pts.push(v);
            ends.push(pts.length / 2);
            levels.push(line.level);
            if (perf.now() - last > PERIOD) flush();
        },
    };
}

export function serveGrow(siteOf) {
    self.onmessage = (ev) => {
        const { sources, dir, mounts, params } = ev.data;
        try {
            const t0 = perf.now();
            const site = siteOf(params ?? {});
            if (cachedCity(site, { sources, dir, mounts })) { self.postMessage({ ok: true, hit: true, ms: perf.now() - t0 }); return; }
            const hooks = progressHooks();
            const { hit } = loadOrGenerateCity(site, { sources, dir, mounts, hooks });
            hooks.stage('done');
            self.postMessage({ ok: true, hit, ms: perf.now() - t0 });
        } catch (e) {
            self.postMessage({ ok: false, error: `${e.message}\n${e.stack ?? ''}` });
        }
    };
}
