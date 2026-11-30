// files.js — the Files tab: the vehicles table through every format
// bro.table reads and writes, timed, sized, and checked by re-running one
// aggregate on what came back.

import { $, h, clear, fmtBytes } from "/lib/kit/index.js";

export function initFiles(lab, status) {
    const q = bro.table;
    const fs = require('fs');
    const path = require('path');
    const { vehicles } = lab.city;

    function dir() {
        let d = '';
        try { d = bro.app.cacheDir; } catch (e) { d = ''; }
        if (!d) d = path.join(require('os').tmpdir(), 'table-lab');
        fs.mkdirSync(d, { recursive: true });
        return d;
    }

    // The check: rows per kind and their summed trips, as a string to compare.
    const fingerprint = (t) => t.query().groupBy('kind').agg({ n: q.count(), trips: q.sum('trips') })
        .orderBy('kind', 'asc').toArray().map((r) => `${r.kind}:${r.n}:${r.trips}`).join(',');

    function toCsv(file) {
        const cols = ['id', 'kind', 'edge', 't', 'x', 'y', 'speed', 'tx', 'ty', 'trips', 'delay'];
        const arrs = cols.map((c) => vehicles.columnArray(c));
        const lines = [cols.join(',')];
        const n = vehicles.stats().rowCount;
        for (let i = 0; i < n; i++) lines.push(arrs.map((a) => a[i]).join(','));
        fs.writeFileSync(file, lines.join('\n') + '\n');
    }

    const FORMATS = [
        { name: '.brotable', ext: 'brotable', note: 'v3 with its hash, range and spatial indexes',
          write: (f) => vehicles.save(f), read: (f) => q.load(f) },
        { name: '.brotable (mmap)', ext: 'brotable', reuse: true, note: 'opened in place: columns and indexes on mapped pages',
          read: (f) => q.mmap(f) },
        { name: '.brotable lz4', ext: 'lz.brotable', note: 'compressed v4',
          write: (f) => vehicles.save(f, { compress: true }), read: (f) => q.load(f) },
        { name: 'Parquet', ext: 'parquet', note: 'lz4 pages',
          write: (f) => vehicles.saveParquet(f, { compress: 'lz4' }), read: (f) => q.fromParquetFile(f) },
        { name: 'Arrow IPC', ext: 'arrow', note: 'stream format, read back mapped',
          write: (f) => vehicles.saveArrowIpc(f), read: (f) => q.mmapArrowIpc(f) },
        { name: 'CSV', ext: 'csv', note: 'text; written here in JS, parsed by bro.table',
          write: toCsv, read: (f) => q.fromCSVFile(f) },
    ];

    function runAll() {
        const base = path.join(dir(), 'vehicles');
        const want = fingerprint(vehicles);
        const t = $('#files');
        clear(t);
        t.append(h('tr', null, h('th', null, 'format'), h('th.num', null, 'size'), h('th.num', null, 'write'),
            h('th.num', null, 'read'), h('th', null, 'check')));
        const results = [];
        for (const f of FORMATS) {
            const file = `${base}.${f.ext}`;
            let wMs = null, rMs, ok, err = null;
            try {
                if (!f.reuse) { const t0 = performance.now(); f.write(file); wMs = performance.now() - t0; }
                const t1 = performance.now();
                const back = f.read(file);
                rMs = performance.now() - t1;
                ok = fingerprint(back) === want;
            } catch (e) { err = e.message; ok = false; }
            const size = fs.existsSync(file) ? fs.statSync(file).size : 0;
            results.push({ name: f.name, size, wMs, rMs, ok, err });
            t.append(h('tr', { title: err || f.note },
                h('td', null, f.name, h('div.dim.small', null, err || f.note)),
                h('td.num', null, size ? fmtBytes(size) : '—'),
                h('td.num', null, wMs == null ? '—' : `${wMs.toFixed(1)} ms`),
                h('td.num', null, rMs == null ? '—' : `${rMs.toFixed(1)} ms`),
                h('td', { className: ok ? 'ok' : 'err' }, ok ? '✓ same' : '✗ differs')));
        }
        status.ok(`round-tripped ${vehicles.stats().rowCount.toLocaleString()} rows through ${FORMATS.length} formats in ${dir()}`);
        return results;
    }

    $('#runFiles').addEventListener('click', runAll);
    return { runAll, formats: FORMATS };
}
