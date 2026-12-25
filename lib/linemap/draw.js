/** A line map on a canvas. */
/** A way with its corners rounded, as a path; a corner takes no more than half of what lies beside it. */
export function trace(g, corners, ring = false) {
    const n = corners.length, at = (i) => corners[(i + n) % n], half = (p, q) => Math.hypot(q.x - p.x, q.y - p.y) / 2; g.beginPath(); if (ring) { const a = at(-1), b = at(0); g.moveTo((a.x + b.x) / 2, (a.y + b.y) / 2); } else g.moveTo(corners[0].x, corners[0].y);
    for (let i = ring ? 0 : 1; i < (ring ? n : n - 1); i++) { const p = at(i - 1), c = at(i), q = at(i + 1), ux = p.x - c.x, uy = p.y - c.y, vx = q.x - c.x, vy = q.y - c.y, lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy); if (lu < 0.01 || lv < 0.01) continue; const cos = Math.max(-1, Math.min(1, (ux * vx + uy * vy) / (lu * lv))), tan = Math.tan((Math.PI - Math.acos(cos)) / 2), room = Math.min(ring || i > 1 ? half(p, c) : lu, ring || i < n - 2 ? half(c, q) : lv), r = Math.min(c.r, room / Math.max(1e-4, tan)); if (r > 0.3 && tan > 1e-3) g.arcTo(c.x, c.y, q.x, q.y, r); else g.lineTo(c.x, c.y); }
    if (ring) g.closePath(); else g.lineTo(corners.at(-1).x, corners.at(-1).y);
}
export const LOOK = { paper: '#fbfaf6', ink: '#23262b', water: '#cfe3ee', waterInk: '#5b8ba6', font: 'Helvetica Neue, Helvetica, Arial, sans-serif' };

/** `wide` px a line is thick. `show(kind, id)` 0 to 1: how much of a line, station or name is there yet. */
export function paint(g, map, { look = LOOK, water = 0.62, show = () => 1, names = true } = {}) {
    const { wide, size } = map, all = Object.values(map.stations); g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
    for (const w of map.water) if (w.corners.length > 1) { g.strokeStyle = look.water; g.lineWidth = map.gap * water; trace(g, w.corners); g.stroke(); if (names && w.label) { g.save(); g.translate(w.label.x, w.label.y); g.rotate(w.label.turn); g.font = `italic 500 ${size * 1.05}px ${look.font}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = look.waterInk; g.fillText(w.label.text, 0, 0); g.restore(); } }
    for (const l of map.lines) { const k = show('line', l.id); if (k <= 0) continue; g.globalAlpha = k; g.strokeStyle = l.colour; g.lineWidth = wide; trace(g, l.corners, l.ring); g.stroke(); } g.globalAlpha = 1;
    for (const s of all) { const k = show('station', s.id); if (k <= 0) continue; g.globalAlpha = k; const [a, b] = ends(s); if (s.change) { for (const [c, w] of [[look.ink, wide * 2.3], ['#ffffff', wide * 1.45]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0] + 0.01, b[1]); g.stroke(); } } else for (const [x, y] of s.spots) { g.fillStyle = '#ffffff'; g.beginPath(); g.arc(x, y, wide * (s.end ? 0.42 : 0.34), 0, 7); g.fill(); if (s.end) { g.strokeStyle = map.lines.find((l) => l.id === s.lines[0]).colour; g.lineWidth = wide * 0.5; g.beginPath(); g.arc(x, y, wide * 0.72, 0, 7); g.stroke(); } } }
    if (names) { g.textBaseline = 'alphabetic'; for (const s of all) { const k = show('name', s.id); if (k <= 0) continue; g.globalAlpha = k; g.fillStyle = look.ink; g.font = `${s.change ? 600 : 400} ${size}px ${look.font}`; g.textAlign = s.label.align; s.label.rows.forEach((t, i) => g.fillText(t, s.label.x, s.label.y + i * size * 1.12)); } } g.restore();
}
/** The two spots of a station that lie furthest apart. */
export function ends(s) { let best = [s.spots[0], s.spots[0]], far = -1; for (const p of s.spots) for (const q of s.spots) { const d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d > far) { far = d; best = [p, q]; } } return best; }
/** How wide a name is, set as `paint` sets it; the bold one, which is the wider. */
export function measurer(size, look = LOOK) { const g = new OffscreenCanvas(8, 8).getContext('2d'); g.font = `600 ${size}px ${look.font}`; const known = new Map(); return (t) => { let w = known.get(t); if (w === undefined) known.set(t, w = g.measureText(t).width); return w; }; }
