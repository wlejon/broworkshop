// The apps somebody has installed from here. Each is kept with its versions in
// this app's own folder (everybody's on this computer: it is at the same path on
// every one, which is what the compiled code that comes with an app needs) and runs on this copy's engine; the system is told of
// none. What an app itself keeps (its drawings, its settings) lies in the app's
// folder, not here, and stays when it is removed.
//
//   apps/index.json           what is offered: [{ id, name, about, facts, how, size, version, number, engine }] (pack-app.sh)
//   apps/<id>/                its signed versions (bro.app.versions) and picture.jpg
//   played                    beside apps/: what somebody says of one they played goes there (server.js)
const fs = require('fs'), path = require('path'), { spawn } = require('child_process');

/** Where they are kept: everybody's folder, or one's own where somebody else made that one. */
function keptIn() {
    const all = path.join(bro.app.sharedDir || bro.app.dataDir, 'apps');
    const mine = (dir) => { const probe = path.join(dir, '.mine-' + process.pid); fs.writeFileSync(probe, ''); fs.unlinkSync(probe); };
    try { fs.mkdirSync(all, { recursive: true }); mine(all); for (const id of fs.readdirSync(all)) mine(path.join(all, id)); return all; } catch { return path.join(bro.app.dataDir, 'apps'); }
}
/** Not reached, as against refused. */
const away = Symbol('away');
const read = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

/**
 * @param {{ url: string, key: string, engine: number, dir?: string, exe?: string, env?: object, who?: () => string }} from
 *   Where the apps are served (http://…/apps/), the public key they are signed by, which engine this copy has;
 *   whose copy this is, for what is said of an app; and, for tests, where they are kept and what runs them.
 */
export function installer({ url, key, engine, dir = keptIn(), exe = path.join(path.dirname(bro.app.exePath), 'bro.exe'), env, who = () => '' }) {
    const home = (id) => { if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) throw new Error('no such app: ' + id); return path.join(dir, id); };
    const busy = new Map();

    async function offered() {
        try {
            const r = await fetch(url + 'index.json', { signal: AbortSignal.timeout(4000) });
            return r.ok ? await r.json() : away;
        } catch { return away; }
    }

    /** What is kept of an app: { path, app, number, name, about, version }, or null. */
    function kept(id) {
        const now = bro.app.versions.current(home(id)), top = now && read(path.join(now.path, 'bro.json'));
        if (!top) return null;
        const app = path.join(now.path, top.default_app), own = read(path.join(app, 'bro.json')) || {};
        return { path: now.path, app, number: now.number, name: own.name || own.title || id, about: own.description || '', version: own.version || '', facts: own.shelf?.facts || [], how: own.shelf?.how || [] };
    }

    function runs(id) {
        const was = read(path.join(home(id), 'running.json'));
        return !!was && alive(was.pid);
    }

    /** Whether it was played since somebody last said how it was, or that they would rather not. */
    const asks = (id) => { const p = read(path.join(home(id), 'played.json')); return !!p && !p.said; };

    async function fetched(id, progress) {
        const { path: to } = await bro.app.versions.fetch(home(id), { url: url + id + '/', key, app: id,
            onProgress: ({ done, total }) => progress?.(total ? done / total : 1) });
        progress?.(1);
        return to;
    }

    /** One thing at a time with an app: a second click waits for the first. */
    function alone(id, does) {
        const next = (busy.get(id) || Promise.resolve()).catch(() => {}).then(does);
        busy.set(id, next);
        return next;
    }

    return {
        /**
         * Every app offered or installed: { id, name, about, facts, how, picture, size, version, installed, newer, needsNewer, offline, runs, asks }.
         * `picture` goes into an img's src; `version` is the day it was packed when the app names none, and '' for one no longer offered; `newer`, a newer one is
         * offered; `asks`, it was played and nobody has said how it was; `needsNewer`, it was packed for a newer Fresh Eyes than this; `offline`, the server was not reached.
         */
        async list() {
            const there = await offered(), offline = there === away, all = new Map();
            for (const o of offline ? [] : there)
                all.set(o.id, { id: o.id, name: o.name, about: o.about, facts: o.facts || [], how: o.how || [], picture: url + o.id + '/picture.jpg', size: o.size, version: o.version || new Date(o.number * 1000).toISOString().slice(0, 10),
                    installed: false, newer: false, needsNewer: o.engine > engine, offline, runs: false, asks: false, number: o.number });
            let ids = [];
            try { ids = fs.readdirSync(dir); } catch { /* none yet */ }
            for (const id of ids) {
                const k = /^[a-z0-9][a-z0-9-]*$/.test(id) && kept(id);
                if (!k) continue;
                const o = all.get(id);
                all.set(id, { ...(o || { id, size: 0, version: '', needsNewer: false, offline }), name: k.name, about: k.about, facts: k.facts, how: k.how,
                    picture: 'file:///' + path.join(k.app, 'shelf.jpg').replace(/\\/g, '/'), installed: true, newer: !!o && o.number > k.number, runs: runs(id), asks: !runs(id) && asks(id) });
            }
            if (offline && !all.size) throw new Error('the apps are not reached');
            return [...all.values()].map(({ number, ...a }) => a).sort((a, b) => a.name.localeCompare(b.name));
        },

        /** Brings it here; `progress` is told 0 to 1. */
        install: (id, progress) => alone(id, async () => { await fetched(id, progress); }),

        /** Starts it, newest version first; the one that is here when that cannot be had. */
        play: (id, progress) => alone(id, async () => {
            if (runs(id)) return;
            const there = await offered(), o = there !== away && there.find((a) => a.id === id), was = kept(id);
            if (o && !(o.engine > engine) && !(was && was.number >= o.number)) {
                try { await fetched(id, progress); } catch (e) { if (!was) throw e; }
            }
            const now = kept(id);
            if (!now) throw new Error(there === away ? 'it is not here yet, and the server is not reached' : 'it is not installed');
            const child = spawn(exe, [now.path], { cwd: now.path, detached: true, stdio: 'ignore', ...(env ? { env } : {}) });
            await new Promise((ok, no) => { child.once('spawn', ok); child.once('error', no); });
            const mark = path.join(home(id), 'running.json');
            fs.writeFileSync(mark, JSON.stringify({ pid: child.pid }));
            fs.writeFileSync(path.join(home(id), 'played.json'), JSON.stringify({ said: false }));
            child.once('exit', () => { try { fs.unlinkSync(mark); } catch { /* removed */ } });
            child.unref();
        }),

        /** Tells the server whether they would play it again (2 yes, 1 maybe, 0 no) and what they add to it; without `again` nothing is told. Either way it is not asked until the next time. */
        tell: (id, again, words = '') => alone(id, async () => {
            if (again !== undefined) {
                let r;
                try { r = await fetch(new URL('../played', url), { method: 'POST', body: JSON.stringify({ app: id, version: kept(id)?.version || '', person: who() || 'somebody', again, words }) }); } catch { throw new Error('the server is not reached'); }
                if (!r.ok) throw new Error('the server did not take it');
            }
            fs.writeFileSync(path.join(home(id), 'played.json'), JSON.stringify({ said: true }));
        }),

        /** Takes it away, but nothing it keeps for the person. Not while it runs. */
        remove: (id) => alone(id, async () => {
            if (runs(id)) throw new Error('close it first');
            fs.rmSync(home(id), { recursive: true, force: true });
        }),
    };
}
