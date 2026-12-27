// The apps to try, which run on this computer: each in a bro-headless of its own,
// so that its crash is not ours, with host.js beside it to show it here.
import { apps } from "/app/place.js";
const path = require('path'), { spawn } = require('child_process');

/** Whether this copy has the app. */
export const has = (app) => !apps || app in apps;
/** Which one it has, to keep with what is said of it; '' in the workshop itself. */
export const version = (app) => (apps && apps[app]) || '';

let count = 0;

/** Starts the app: { socket, ended() }, where ended() is '' or why it is over. */
export function start(app) {
    const socket = 'fresh-eyes-' + process.pid + '-' + ++count, log = path.join(bro.app.cacheDir, 'app.log');
    const exe = path.join(path.dirname(bro.app.exePath), 'bro-headless' + (process.platform === 'win32' ? '.exe' : ''));
    // Tried here it keeps its things apart: the same app may be installed too (installed.js).
    const env = { ...process.env, BRO_APP_HOME: path.join(bro.app.dataDir, 'tried') };
    // It may be seen from here, and has nothing else that would be asked for.
    const child = spawn(exe, ['--audio', '--grant', 'remote', path.resolve(bro.app.dir, '../..', app), path.join(bro.app.dir, 'host.js'), '--', '--socket', socket],
        { stdoutFile: log, stderrFile: log, env });
    let why = '';
    child.on('exit', (code) => { why = 'it ended (' + code + ')'; });
    child.on('error', (e) => { why = e.message; });
    return { socket, ended: () => why };
}
