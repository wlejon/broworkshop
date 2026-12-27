// signs.js — a line of signs: [Space] is drawn as a key, {3▲} as a piece, ◍ as a burning lamp. Rules are shown with these, not told.
const KINDS = { '▲': '#f79a45', '●': '#4fd68f', '■': '#c38cff', '◆': '#79cdf5' }, INK = '#0c1820', PART = /(\[[^\]]+\]|\{\d[▲●■◆]\}|◍)/;
export function signs(x, t, a, b, size = 20, col = '#fff', align = 'center') {
    x.font = `600 ${size}px system-ui, sans-serif`; x.textBaseline = 'middle'; x.fillStyle = col;
    if (!PART.test(t)) { x.textAlign = align; x.fillText(t, a, b); return; }
    const parts = t.split(PART).filter(Boolean), kind = (p) => (p === '◍' ? 'lamp' : p[0] === '[' && p.length > 2 ? 'key' : p[0] === '{' ? 'piece' : ''), wide = (p) => ({ lamp: size * 0.95, key: x.measureText(p.slice(1, -1)).width + size, piece: size * 1.25 }[kind(p)] ?? x.measureText(p).width);
    x.textAlign = 'left'; let l = a - parts.reduce((n, p) => n + wide(p), 0) * { left: 0, center: 0.5, right: 1 }[align];
    for (const p of parts) {
        const w = wide(p), k = kind(p); x.textAlign = 'center';
        if (k === 'lamp') { x.beginPath(); x.arc(l + w / 2, b - 1, size * 0.36, 0, 7); x.fillStyle = '#ffd166'; x.fill(); x.strokeStyle = INK; x.lineWidth = 2; x.stroke(); }
        else if (k === 'key') { x.beginPath(); x.roundRect(l + 2, b - size * 0.8, w - 4, size * 1.5, 6); x.fillStyle = '#fbf7ea'; x.fill(); x.strokeStyle = INK; x.lineWidth = 2; x.stroke(); x.fillStyle = INK; x.fillText(p.slice(1, -1), l + w / 2, b); }
        else if (k === 'piece') { const c = KINDS[p[2]]; x.beginPath(); x.roundRect(l + 1, b - size * 0.85, w - 3, size * 1.7, 5); x.fillStyle = '#f6f0df'; x.fill(); x.strokeStyle = INK; x.lineWidth = 2; x.stroke(); x.fillStyle = c; x.fillRect(l + 3, b + size * 0.2, w - 7, size * 0.5); x.fillStyle = INK; x.fillText(p[1], l + w / 2, b - size * 0.25); x.font = `600 ${size * 0.5}px system-ui, sans-serif`; x.fillText(p[2], l + w / 2, b + size * 0.47); x.font = `600 ${size}px system-ui, sans-serif`; }
        else { x.textAlign = 'left'; x.fillStyle = col; x.fillText(p, l, b); }
        l += w;
    }
}
/** How wide such a line is. */
export function signsWidth(x, t, size) { x.font = `600 ${size}px system-ui, sans-serif`; return t.split(PART).filter(Boolean).reduce((n, p) => n + (p === '◍' ? size * 0.95 : p[0] === '[' && p.length > 2 ? x.measureText(p.slice(1, -1)).width + size : p[0] === '{' ? size * 1.25 : x.measureText(p).width), 0); }
