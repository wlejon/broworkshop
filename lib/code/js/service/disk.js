// disk.js — the disk as workspace.js asks for it, and where bro keeps its docs.

import { normal, slashes } from './workspace.js';

const fs = () => require('fs');

/** { read(path), time(path), walk(root) }: a text or null, when it was changed or -1, the files of a folder. */
export const disk = {
    read(path) { try { return fs().readFileSync(path, 'utf8'); } catch { return null; } },
    time(path) { try { const s = fs().statSync(path); return s.isFile() ? s.mtimeMs : -1; } catch { return -1; } },
    names(dir) { try { return fs().readdirSync(dir); } catch { return []; } },
    /** Every file, without what is not of the project itself. For when nobody has a better list. */
    walk(root, most = 50000) {
        const out = [], next = [slashes(root).replace(/\/$/, '')];
        while (next.length && out.length < most) {
            const dir = next.pop();
            let list = [];
            try { list = fs().readdirSync(dir, { withFileTypes: true }); } catch { continue; }
            for (const e of list) if (e.isDirectory()) { if (!/^(?:\.|node_modules$|_deps$|build(?:-|$))/.test(e.name)) next.push(`${dir}/${e.name}`); } else out.push(`${dir}/${e.name}`);
        }
        return out;
    },
};

/** The folder of bro's docs: beside the program that runs this, or beside the folder that is open; '' when it is in neither. */
export function docsFolder(program, root, host = disk) {
    const exe = slashes(program || ''), dir = exe.slice(0, exe.lastIndexOf('/')), near = [];
    if (dir) near.push(`${dir}/docs`, `${dir}/../docs`, `${dir}/../../docs`, `${dir}/../Resources/docs`, `${dir}/../share/bro/docs`);
    for (let at = slashes(root || ''), i = 0; at.includes('/') && i < 6; at = at.slice(0, at.lastIndexOf('/')), i++) near.push(`${at}/docs`, `${at}/bro/docs`);
    return near.map(normal).find((d) => host.time(`${d}/bro.d.ts`) >= 0 && host.time(`${d}/catalog.json`) >= 0) || '';
}

/** The files of it that say something of the API: docs/catalog.json lists them. */
export function docsFiles(folder, host = disk) {
    let names = [];
    try { names = JSON.parse(host.read(`${folder}/catalog.json`)).apiGroups.flatMap((g) => g.items.map((i) => i.file)).filter((f) => /\.js$/.test(f)); } catch { names = host.names(folder).filter((f) => /-api\.js$/.test(f)); }
    return ['headless.md', ...new Set(names), 'bro.d.ts'].map((f) => `${folder}/${f}`);
}
