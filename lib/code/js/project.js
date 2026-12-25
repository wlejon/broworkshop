// project.js — which file imports which, from the index of names (names.js): what the
// refactorings over several files (modules.js) are given.
//
//   const project = projectOf(names, { root });      // after names.whole()
//   await rename(project, file, { at, to });

const slashes = (p) => p.replace(/\\/g, '/');
export const folderOf = (file) => slashes(file).split('/').slice(0, -1).join('/');

/** A path without . and .. in it. */
export function normal(path) {
    const out = [];
    for (const part of slashes(path).split('/')) if (part === '..' && out.length && out[out.length - 1] !== '..' && out[out.length - 1] !== '') out.pop(); else if (part !== '.' && (part || !out.length)) out.push(part);
    return out.join('/');
}

/** One file as another imports it: './a.js', '../b/c.js'. */
export function relativeSource(from, to) {
    const a = folderOf(from).split('/'), b = slashes(to).split('/');
    let same = 0;
    while (same < a.length && same < b.length - 1 && a[same] === b[same]) same++;
    const up = a.length - same;
    return (up ? '../'.repeat(up) : './') + b.slice(same).join('/');
}

/** A project of one file, where there is no index: what goes over files then says so. */
export const projectOfOne = (read, key = (f) => f) => ({ read, key, alone: true, left: 0, files: () => [], all: () => [], defined: () => [], root: '', has: () => false, resolve: () => '', imports: () => [], importers: () => [], having: () => [], pages: async () => [] });

/**
 * { read, key, files(), has(file), resolve(from, source), imports(file), importers(file), having(word), pages() }.
 * A source with / before it is looked for in the folders above the file, up to `root`. `pages` is a
 * promise of HTML files, whose scripts the index does not have.
 */
export function projectOf(names, { root = '', pages = async () => [] } = {}) {
    const { key } = names, top = normal(root), entry = (file) => names.files.get(key(file));
    const there = (path) => { for (const end of ['', '.js', '.mjs', '/index.js']) { const e = entry(path + end); if (e) return e.file; } return ''; };
    /** The file that a source in another file means; '' for a package, or when it is not of the index. */
    const resolve = (from, source) => {
        source = source.replace(/[?#].*$/, '');
        if (/^\.\.?\//.test(source)) return there(normal(`${folderOf(from)}/${source}`));
        if (source[0] !== '/') return '';
        for (let dir = folderOf(normal(from)); ; dir = folderOf(dir)) {
            const hit = there(normal(dir + source));
            if (hit) return hit;
            if (key(dir) === key(top) || !dir.includes('/')) return '';
        }
    };
    const imports = (file) => { const e = entry(file); return e ? [...new Set(e.sources.map((s) => resolve(e.file, s)).filter(Boolean))] : []; };
    return {
        read: names.read, key, resolve, imports, pages, left: names.left,
        files: () => [...names.files.values()].map((e) => e.file).filter((f) => /\.(?:[cm]?[jt]s|[jt]sx)$/.test(f)),
        has: (file) => !!entry(file),
        importers: (file) => [...names.files.values()].filter((e) => e.sources.some((s) => { const hit = resolve(e.file, s); return hit && key(hit) === key(file); })).map((e) => e.file),
        having: (word) => names.having(word),
        // For C and C++, whose files are found by the ends of their paths (cpp/project.js).
        defined: (name) => names.definitions(name), all: () => [...names.files.values()].map((e) => e.file), root: top,
    };
}
