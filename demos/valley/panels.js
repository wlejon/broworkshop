// panels.js — the panels on the screen that things of the valley show: each is
// what its thing has put in me.panel (world/roles.js), drawn here of a few
// fixed pieces, so that nothing of what made it runs in the page.

/** ms between looks at what they show. */
const LOOKS = 120;
const el = (kind, name, text) => { const e = document.createElement(kind); e.className = name; if (text !== undefined) e.textContent = String(text).slice(0, 400); return e; };
const color = (c) => (typeof c === 'string' && /^(#[0-9a-f]{3,8}|[a-z]+)$/i.test(c) ? c : Array.isArray(c) ? `rgb(${c.map((v) => Math.round(255 * v)).join(',')})` : '#9fd3ff');

/** The panels of `place`'s world, in #left and #right; `self` is who looks at them (self.js), `say` says something to the keeper. */
export function createPanels(place, self, say) {
    const { host, cam, land } = place, shown = new Map(), sides = { left: document.getElementById('left'), right: document.getElementById('right') };
    let looked = 0;

    /** The country from above, north up, with oneself in its middle. */
    const drawMap = (canvas, { wide = 160, marks = [] }) => {
        const g = canvas.getContext('2d'), n = canvas.width, k = n / Math.min(1200, Math.max(10, wide)), [x0, z0] = self.at, at = (x, z) => [n / 2 + (x - x0) * k, n / 2 + (z - z0) * k];
        g.fillStyle = '#22321f';
        g.fillRect(0, 0, n, n);
        g.strokeStyle = '#4f8fb5';
        g.lineWidth = Math.max(2, 2 * land.halfWidth(z0) * k);
        g.beginPath();
        for (let i = 0; i <= 60; i++) { const z = z0 + (i / 60 - 0.5) * n / k; g[i ? 'lineTo' : 'moveTo'](...at(land.middle(z), z)); }
        g.stroke();
        g.font = '10px sans-serif';
        for (const { x, z, name, color: c } of marks) {
            const [u, v] = at(x, z);
            if (u < 0 || v < 0 || u > n || v > n) continue;
            g.fillStyle = color(c);
            g.beginPath(); g.arc(u, v, 3, 0, 7); g.fill();
            if (name) g.fillText(String(name).replace(/^the /, '').slice(0, 18), u + 5, v + 3);
        }
        g.save();
        g.translate(n / 2, n / 2);
        g.rotate(cam.yaw);
        g.fillStyle = '#fff';
        g.beginPath(); g.moveTo(0, -8); g.lineTo(5, 6); g.lineTo(-5, 6); g.closePath(); g.fill();
        g.restore();
    };
    /** The ways round one, what one looks at in the middle. */
    const drawCompass = (canvas) => {
        const g = canvas.getContext('2d'), { width: w, height: h } = canvas;
        g.clearRect(0, 0, w, h);
        g.font = '13px sans-serif';
        g.textAlign = 'center';
        for (let i = 0; i < 24; i++) {
            const a = i * Math.PI / 12, off = Math.atan2(Math.sin(a - cam.yaw), Math.cos(a - cam.yaw)), x = w / 2 + off * w / 2.4, name = { 0: 'N', 3: 'NE', 6: 'E', 9: 'SE', 12: 'S', 15: 'SW', 18: 'W', 21: 'NW' }[i];
            if (x < 8 || x > w - 8) continue;
            g.fillStyle = name ? '#fff' : 'rgba(226,240,250,0.5)';
            if (name) g.fillText(name, x, 15); else g.fillRect(x, 6, 1, 8);
        }
        g.fillStyle = '#9fd3ff';
        g.fillRect(w / 2 - 1, 20, 2, 6);
    };

    /** The panel of the thing `id` anew, as `p` has it. */
    const build = (id, p) => {
        const root = el('div', 'panel'), bars = [];
        if (p.title) root.append(el('div', 'title', p.title));
        const compass = p.compass ? el('canvas', 'compass') : null, map = p.map ? el('canvas', 'map') : null;
        if (compass) { Object.assign(compass, { width: 248, height: 28 }); root.append(compass); }
        if (map) { Object.assign(map, { width: 248, height: 248 }); root.append(map); }
        if (p.text !== undefined) root.append(el('div', 'text', p.text));
        for (const [label, value] of p.rows ?? []) { const row = el('div', 'row'); row.append(el('div', 'label', label), el('div', 'value', value)); root.append(row); }
        for (const [label, full] of p.bars ?? []) { const row = el('div', 'bar'), fill = el('div', 'fill'), track = el('div', 'track'); fill.style.width = `${100 * Math.min(1, Math.max(0, Number(full) || 0))}%`; track.append(fill); row.append(el('div', 'label', label), track); root.append(row); bars.push(fill); }
        for (const [label, says] of p.buttons ?? []) { const b = el('div', 'button', label); b.onclick = () => { host.press?.(id, String(label)); if (says) say(String(says)); }; root.append(b); }
        return { root, map, compass };
    };
    return {
        shown,
        update() {
            const t = performance.now();
            if (t - looked < LOOKS) return;
            looked = t;
            const states = host.world.things ?? {};
            for (const [id, s] of shown) if (!states[id]?.panel) { s.root.remove(); shown.delete(id); }
            for (const [id, { panel: p }] of Object.entries(states)) {
                if (!p) continue;
                // (Only what is read in it is built again; a map is drawn again each time.)
                const { map, ...read } = p, side = p.side === 'left' ? 'left' : 'right', now = JSON.stringify([read, Boolean(map)]);
                let s = shown.get(id);
                if (s?.now !== now) {
                    const made = { ...build(id, p), now, side };
                    if (s?.side === side) s.root.replaceWith(made.root); else { s?.root.remove(); sides[side].append(made.root); }
                    shown.set(id, s = made);
                }
                if (s.map) drawMap(s.map, map);
                if (s.compass) drawCompass(s.compass);
            }
        },
    };
}
