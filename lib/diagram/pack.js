// lib/diagram/pack.js — boxes put together in rows, for the unconnected parts
// of a diagram and for diagrams that are nothing but boxes in boxes.

/**
 * Places `boxes` ({ w, h }) in rows, in their order, so that the whole is about
 * `aspect` times as wide as high and wastes little. Gives `{ at: [[x, y]...], w, h }`.
 */
export function pack(boxes, { gap = 24, aspect = 1.6, columns = 0 } = {}) {
    if (!boxes.length) return { at: [], w: 0, h: 0 };
    const total = boxes.reduce((a, b) => a + b.w + gap, -gap), widest = Math.max(...boxes.map((b) => b.w)), area = boxes.reduce((a, b) => a + (b.w + gap) * (b.h + gap), 0);
    if (columns) return grid(boxes, columns, gap);
    const tries = new Set([widest, total]);
    for (let k = 1; k <= 14; k++) tries.add(Math.max(widest, Math.sqrt(area * aspect) * (0.6 + k * 0.1)));
    let best = null, least = Infinity;
    for (const width of tries) {
        const p = rows(boxes, width, gap), cost = Math.max(p.w / aspect, p.h) ** 2 + 0.15 * p.w * p.h;
        if (cost < least - 1e-6) { least = cost; best = p; }
    }
    return best;
}

/**
 * `boxes` packed, and in rows under them the `lone` ones, which nothing is joined to. `held` is the room
 * at the left and right of what they may take where the boxes are what the whole has to be as wide as.
 */
export function packWithLone(boxes, lone, { gap = 24, aspect = 1.6, held = null } = {}) {
    if (!lone.length || !boxes.length) return pack(boxes.concat(lone), { gap, aspect });
    const p = pack(boxes, { gap, aspect }), [left, right] = held || [0, 0], area = lone.reduce((a, b) => a + (b.w + gap) * (b.h + gap), 0);
    const width = held ? p.w - left - right : Math.max(p.w, Math.sqrt(area * aspect), ...lone.map((b) => b.w)), r = rows(lone, width, gap * 0.7), y = p.h + gap;
    return { at: p.at.concat(r.at.map(([a, b]) => [a + left, b + y])), w: held ? p.w : Math.max(p.w, r.w), h: y + r.h };
}

function rows(boxes, width, gap) {
    const at = [], line = [];
    let x = 0, y = 0, high = 0, w = 0;
    const end = () => { for (const i of line) at[i][1] = y + (high - boxes[i].h) / 2; line.length = 0; };
    boxes.forEach((b, i) => {
        if (x && x + b.w > width + 0.5) { end(); y += high + gap; x = 0; high = 0; }
        at.push([x, y]); line.push(i);
        x += b.w + gap; high = Math.max(high, b.h); w = Math.max(w, x - gap);
    });
    end();
    return { at, w, h: y + high };
}

function grid(boxes, columns, gap) {
    const wide = new Array(columns).fill(0), high = [];
    boxes.forEach((b, i) => { const c = i % columns, r = Math.floor(i / columns); wide[c] = Math.max(wide[c], b.w); high[r] = Math.max(high[r] || 0, b.h); });
    const x = [0], y = [0];
    wide.forEach((w, i) => x.push(x[i] + w + gap)); high.forEach((h, i) => y.push(y[i] + h + gap));
    return { at: boxes.map((b, i) => [x[i % columns] + (wide[i % columns] - b.w) / 2, y[Math.floor(i / columns)] + (high[Math.floor(i / columns)] - b.h) / 2]), w: x[Math.min(columns, boxes.length)] - gap, h: y[high.length] - gap };
}
