// launcher/catalog.js — the app list: apps.json plus each app's bro.json.
// No DOM. Relative paths resolve against the launcher dir (brokit's fs base
// path), so '../games/snake/bro.json' is <workshop>/games/snake/bro.json.

const fs = require('fs');
const path = require('path');

// Category = the dir's first segment, in launcher order.
export const CATEGORIES = [
    ['apps', 'Apps'],
    ['games', 'Games'],
    ['tools', 'Tools'],
    ['demos', 'Demos'],
    ['ai', 'AI'],
    ['templates', 'Templates'],
];

// BRO_APP_DIR is set by bro before the engine starts; the launcher lives at
// <workshop>/launcher, so apps live at <workshop>/<category>/<app>.
export const LAUNCHER_DIR = process.env.BRO_APP_DIR || process.cwd();
export const APPS_ROOT = path.dirname(LAUNCHER_DIR);

export function readJSON(p) {
    try { return JSON.parse(fs.readFileSync(p, 'utf8')); }
    catch (e) { return null; }
}

/** The raw apps.json entries ({ dir, about?, words?, server?, title?, width?, height? }): `about` is one short line, `words` what else a person might type for it. */
export function manifest() {
    const m = readJSON('apps.json');
    return m && Array.isArray(m.apps) ? m.apps : [];
}

/** Does `dir` (e.g. 'games/snake') hold an app? */
export function appExists(dir) {
    return fs.existsSync('../' + dir + '/index.html');
}

/**
 * Resolved entries: { dir, category, leaf, appPath, title, about, words, width, height,
 * server, thumb } where thumb is 'thumbnails/<leaf>.png' or null. Thumbnails
 * are flat, keyed by the app's leaf name.
 */
export function loadApps() {
    return manifest().map((entry) => {
        const dir = entry.dir;
        const cfg = readJSON('../' + dir + '/bro.json') || {};
        const leaf = dir.split('/').pop();
        const thumb = 'thumbnails/' + leaf + '.png';
        return {
            dir,
            category: dir.split('/')[0],
            leaf,
            appPath: path.join(APPS_ROOT, dir),
            title: entry.title || cfg.title || leaf,
            about: entry.about || cfg.description || '',
            words: entry.words || '',
            width: entry.width || cfg.width || 1280,
            height: entry.height || cfg.height || 720,
            server: entry.server || null,
            thumb: fs.existsSync(thumb) ? thumb : null,
        };
    });
}

const wordsOf = (s) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
/** Whether one of the words begins so; one asked for in the plural is found in the singular too. */
const begins = (words, asked) => words.some((w) => w.startsWith(asked) || (asked.length > 3 && asked === `${w}s`));

/** Whether each word asked for is in its title or folder, or begins one of what it is for or is also called. */
export function matches(app, query) {
    const name = `${app.title} ${app.dir}`.toLowerCase(), more = wordsOf(`${app.about} ${app.words}`);
    return wordsOf(query).every((asked) => name.includes(asked) || begins(more, asked)) && (!query || wordsOf(query).length > 0);
}

/** What is most likely meant of the apps found: the one of that name, the one that is also called so, then by how they begin. */
export function likeliest(apps, query) {
    const q = query.toLowerCase(), title = (a) => a.title.toLowerCase(), words = (a) => wordsOf(a.words);
    for (const is of [(a) => title(a) === q, (a) => words(a).some((w) => w === q || `${w}s` === q), (a) => title(a).startsWith(q), (a) => begins(words(a), q), (a) => title(a).includes(q)]) {
        const found = apps.find(is);
        if (found) return found;
    }
    return apps[0];
}
