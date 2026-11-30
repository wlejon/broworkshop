// analytics.js — the Worker tab's worker: speed percentiles per district and
// kind over a vehicles snapshot it was posted (shared chunks, not a copy).
// The district of each vehicle comes from the edges snapshot posted with it.

onmessage = (msg) => {
    const { vehicles, edges, districts, kinds } = msg.data;
    const t0 = performance.now();
    const edgeDistrict = edges.columnArray('district');
    const edge = vehicles.columnArray('edge'), kind = vehicles.columnArray('kind'), speed = vehicles.columnArray('speed');
    const buckets = new Map();
    for (let i = 0; i < edge.length; i++) {
        const key = edgeDistrict[edge[i]] + '|' + kind[i];
        let b = buckets.get(key);
        if (!b) buckets.set(key, b = []);
        b.push(speed[i]);
    }
    const rows = [];
    for (const d of districts) {
        for (const k of kinds) {
            const b = buckets.get(d + '|' + k);
            if (!b || !b.length) continue;
            const s = Float32Array.from(b).sort();
            const at = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
            rows.push({ district: d, kind: k, n: s.length, p10: at(0.1), p50: at(0.5), p90: at(0.9) });
        }
    }
    postMessage({ rows, ms: performance.now() - t0, rowsSeen: edge.length });
};
