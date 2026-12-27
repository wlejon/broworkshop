// Installing, starting, updating and removing an app (installed.js), against a
// server of the test's own: what the app keeps is the person's and outlives it.
import { installer } from "/app/installed.js";
const fs = require('fs'), path = require('path'), http = require('http'), cp = require('child_process');

const bin = path.dirname(process.execPath), win = process.platform === 'win32';
const must = (ok, what) => { assert(ok, what); if (!ok) throw new Error(what); };
if (!win || !fs.existsSync(path.join(bin, 'bro.exe'))) skipTest('needs bro.exe beside bro-headless');
else await run();

async function run() {
    const scratch = path.join(require('os').tmpdir(), 'fe_installed_' + process.pid + '_' + Date.now()), served = path.join(scratch, 'served'), dir = path.join(scratch, 'apps');
    fs.mkdirSync(served, { recursive: true });
    const env = { ...process.env, BRO_APP_HOME: path.join(scratch, 'home'), BRO_WINDOW_SYSTEM: 'offscreen', BROAUDIO_BACKEND: 'null' }, bro_ = path.join(bin, 'bro.exe');
    const cli = (...args) => { const r = cp.spawnSync(bro_, args, { env, encoding: 'utf8' }); must(r.status === 0, args.join(' ') + ': ' + r.stdout + r.stderr); return r.stdout.trim(); };
    const keyFile = path.join(scratch, 'test.key'), key = cli('--update-key', keyFile);
    const heard = [];
    const server = http.createServer((req, res) => {
        if (req.method === 'POST') { let t = ''; req.on('data', (c) => { t += c; }); req.on('end', () => { heard.push([req.url, JSON.parse(t)]); res.writeHead(200); res.end('{}'); }); return; }
        const file = path.join(served, req.url.replace('/apps/', ''));
        if (!fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
        const body = fs.readFileSync(file); res.writeHead(200, { 'Content-Length': body.length }); res.end(body);
    });
    await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
    const url = 'http://127.0.0.1:' + server.address().port + '/apps/', home = path.join(scratch, 'home');

    // A page that writes what it is into its own data, and stays open.
    const publish = (number, engine = 5) => {
        const top = path.join(scratch, 'b' + number), v = path.join(top, 'versions', String(number)), app = path.join(v, 'demos', 'jotter');
        fs.mkdirSync(app, { recursive: true });
        fs.writeFileSync(path.join(top, 'versions', 'state.txt'), 'exe=\ncurrent=' + number + '\n');
        fs.writeFileSync(path.join(v, 'bro.json'), JSON.stringify({ default_app: 'demos/jotter', update: { app: 'jotter', url: url + 'jotter/', key } }));
        fs.writeFileSync(path.join(app, 'bro.json'), JSON.stringify({ id: 'jotter', name: 'Jotter', description: 'Keeps a line.', version: '1.' + number, shelf: { facts: ['1 to 4'], how: ['Write.'] } }));
        fs.writeFileSync(path.join(app, 'index.html'), `<p>${number}</p><script>const fs=require('fs');fs.mkdirSync(bro.app.dataDir,{recursive:true});fs.appendFileSync(bro.app.dataDir+'/kept.txt','${number} ');</script>`);
        cli('--publish-update', top, '--key', keyFile, '--to', path.join(served, 'jotter'));
        fs.writeFileSync(path.join(served, 'index.json'), JSON.stringify([{ id: 'jotter', name: 'Jotter', about: 'Keeps a line.', size: 100, version: '1.' + number, number, engine }]));
    };
    const its = installer({ url, key, engine: 5, dir, exe: bro_, env, who: () => 'Kim' }), one = async () => (await its.list()).find((a) => a.id === 'jotter');
    const fails = async (p) => { try { await p; return ''; } catch (e) { return e.message || String(e); } };
    const keptBy = () => { let t = ''; const look = (d) => { for (const f of fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }) : []) f.isDirectory() ? look(path.join(d, f.name)) : f.name === 'kept.txt' && (t = fs.readFileSync(path.join(d, f.name), 'utf8')); }; look(home); return t; };
    const until = async (is, what) => { const t = Date.now(); while (!await is()) { must(Date.now() - t < 20000, what); await new Promise((r) => setTimeout(r, 50)); } };
    const pid = () => JSON.parse(fs.readFileSync(path.join(dir, 'jotter', 'running.json'), 'utf8')).pid;
    const close = async () => { process.kill(pid()); await until(async () => !(await one()).runs, 'it ends'); };
    try {
        publish(100);
        let a = await one();
        must(a.name === 'Jotter' && !a.installed && !a.offline && !a.needsNewer && a.version === '1.100' && a.picture === url + 'jotter/picture.jpg', JSON.stringify(a));
        const told = [];
        await its.install('jotter', (p) => told.push(p));
        must(told.length && told.every((p) => p >= 0 && p <= 1) && told.at(-1) === 1, 'progress: ' + told);
        a = await one();
        must(a.installed && !a.newer && !a.runs && !a.asks && a.facts[0] === '1 to 4' && a.how[0] === 'Write.', JSON.stringify(a));

        await its.play('jotter');
        await until(() => keptBy() === '100 ', 'it runs and keeps its line: ' + keptBy());
        must((await one()).runs && /close it/.test(await fails(its.remove('jotter'))), 'not while it runs');
        await its.play('jotter');
        await close();
        must(keptBy() === '100 ', 'a second click started no second');
        must((await one()).asks, 'played, so it is asked how it was');
        await its.tell('jotter', 2, 'more lines');
        must(JSON.stringify(heard) === JSON.stringify([['/played', { app: 'jotter', version: '1.100', person: 'Kim', again: 2, words: 'more lines' }]]), JSON.stringify(heard));
        must(!(await one()).asks, 'and once is enough');

        publish(200);
        must((await one()).newer, 'a newer one is offered');
        await its.play('jotter');
        await until(() => keptBy() === '100 200 ', 'the newer one starts, with what was kept: ' + keptBy());
        await close();
        must((await one()).asks, 'the next time it is asked again');
        await its.tell('jotter');
        must(!(await one()).asks && heard.length === 1, 'who would rather not say is left alone');

        publish(300, 6);
        must((await one()).needsNewer, 'packed for a newer Fresh Eyes');
        await its.play('jotter');
        await until(() => keptBy() === '100 200 200 ', 'so the one that is here starts: ' + keptBy());
        await close();

        fs.writeFileSync(path.join(served, 'index.json'), '[]');
        a = await one();
        must(a.installed && a.version === '' && !a.offline, 'no longer offered: ' + JSON.stringify(a));
        server.close(); server.closeAllConnections?.();
        a = await one();
        must(a.installed && a.offline && a.name === 'Jotter', 'without the server: ' + JSON.stringify(a));
        await its.play('jotter');
        await until(() => keptBy() === '100 200 200 200 ', 'and it starts: ' + keptBy());
        await close();

        await its.remove('jotter');
        must(/not reached/.test(await fails(its.list())) && !fs.existsSync(path.join(dir, 'jotter')), 'gone');
        must(keptBy() === '100 200 200 200 ', 'and what it kept is not');
        must(/not reached/.test(await fails(its.play('jotter'))), 'nothing to start');
    } finally {
        try { process.kill(pid()); } catch { /* none runs */ }
        server.close();
        fs.rmSync(scratch, { recursive: true, force: true });
    }
    console.log('installed: all as it should be');
}
