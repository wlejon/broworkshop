// Things set out together: in a ring, a row or a grid, each with room for itself.

/**
 * Where each of `items` ([{ id, x, z, room }], room: how wide it is, in m) stands, set out as `shape` ('ring', 'row' or 'grid')
 * about the middle [x, z] (left out, the middle of where they are now), `gap` m apart at least. A row runs along `yaw`.
 * `facing`: 'in' (to the middle), 'out', 'along' (the way the row runs or round the ring) or [x, z], a place they all face.
 * Returns { id: { x, z, yaw } }.
 */
export function arranged(items, { shape = 'ring', x, z, yaw = 0, gap = 1.5, facing, radius = 0 } = {}) {
    if (!items.length) return {};
    const mx = x ?? items.reduce((s, t) => s + t.x, 0) / items.length, mz = z ?? items.reduce((s, t) => s + t.z, 0) / items.length;
    const wide = items.map((t) => Math.max(0.5, t.room) + gap), at = [];
    if (shape === 'ring') {
        // (Each takes as much of the ring as it is wide; the ring is as big as they need, or as it is told, if bigger.)
        const round = wide.reduce((s, w) => s + w, 0), r = Math.max(radius, round / (2 * Math.PI), items.length > 1 ? Math.max(...wide) * 0.75 : 0);
        let a = 0;
        for (const w of wide) { const mid = a + (w / round) * Math.PI; at.push([mx + r * Math.sin(mid), mz + r * Math.cos(mid), mid + Math.PI / 2]); a += (w / round) * 2 * Math.PI; }
    } else if (shape === 'grid') {
        const across = Math.ceil(Math.sqrt(items.length)), cell = Math.max(...wide), s = Math.sin(yaw), c = Math.cos(yaw);
        items.forEach((_, i) => {
            const u = (i % across - (across - 1) / 2) * cell, v = (Math.floor(i / across) - (Math.ceil(items.length / across) - 1) / 2) * cell;
            at.push([mx + u * c + v * s, mz - u * s + v * c, yaw]);
        });
    } else {
        // (A row: one after another along yaw, its middle at the middle.)
        const long = wide.reduce((s, w) => s + w, 0), s = Math.sin(yaw), c = Math.cos(yaw);
        let d = -long / 2;
        for (const w of wide) { const m = d + w / 2; at.push([mx + m * s, mz + m * c, yaw]); d += w; }
    }
    const face = facing ?? (shape === 'ring' ? 'in' : null);
    return Object.fromEntries(items.map((t, i) => {
        const [px, pz, along] = at[i], r2 = (v) => Math.round(v * 100) / 100;
        const turn = face === 'in' ? Math.atan2(mx - px, mz - pz) : face === 'out' ? Math.atan2(px - mx, pz - mz) : Array.isArray(face) ? Math.atan2(face[0] - px, face[1] - pz) : face === 'along' ? along : null;
        return [t.id, { x: r2(px), z: r2(pz), ...(turn === null ? {} : { yaw: r2(turn) }) }];
    }));
}
