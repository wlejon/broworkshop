// panels.js — the panels on the screen that things of the valley show: each is
// what its thing has put in me.panel (world/roles.js), drawn here of a few
// fixed pieces, so that nothing of what made it runs in the page. What a
// button or a slider does is an act (world/acts.js), or a line to the keeper.
import { asButton } from "/lib/kit/dom.js";
import { VALUE } from "/app/world/acts.js";

/** How large a thing's picture is, px (valley.css's .picture). */
const TILE = [116, 87];
/** ms between looks at what they show. */
const LOOKS = 120;
const el = (kind, name, text) => { const e = document.createElement(kind); e.className = name; if (text !== undefined) e.textContent = String(text).slice(0, 400); return e; };
const color = (c) => (typeof c === 'string' && /^(#[0-9a-f]{3,8}|[a-z]+)$/i.test(c) ? c : Array.isArray(c) ? `rgb(${c.map((v) => Math.round(255 * v)).join(',')})` : '#9fd3ff');

const asSaid = (v) => (Math.abs(v) >= 100 || Number.isInteger(v) ? String(Math.round(v)) : v.toFixed(Math.abs(v) < 1 ? 2 : 1));
/** The act `a` with `value` wherever it leaves room for one. */
const filled = (a, value) => (a === VALUE ? value : Array.isArray(a) ? a.map((v) => filled(v, value)) : a && typeof a === 'object' ? Object.fromEntries(Object.entries(a).map(([k, v]) => [k, filled(v, value)])) : a);
/** ms that a slider last moved is held to be in hand. */
const HOLDS = 1500;

/** The panels of `place`'s world, in #left and #right; `self` is who looks at them (self.js), `say` says something to the keeper, `run` does an act (select.js). */
export function createPanels(place, self, { say, run }) {
    const { host, cam, land } = place, shown = new Map(), mine = new Map(), sides = { left: document.getElementById('left'), right: document.getElementById('right') };
    let looked = 0, held = 0;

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
        const root = el('div', p.wide ? 'panel wide' : 'panel'), bars = [];
        if (p.title) root.append(el('div', 'title', p.title));
        const compass = p.compass ? el('canvas', 'compass') : null, map = p.map ? el('canvas', 'map') : null;
        if (compass) { Object.assign(compass, { width: 248, height: 28 }); root.append(compass); }
        if (map) { Object.assign(map, { width: 248, height: 248 }); root.append(map); }
        if (p.text !== undefined) root.append(el('div', 'text', p.text));
        for (const [label, value] of p.rows ?? []) { const row = el('div', 'row'); row.append(el('div', 'label', label), el('div', 'value', value)); root.append(row); }
        for (const [label, full] of p.bars ?? []) { const row = el('div', 'bar'), fill = el('div', 'fill'), track = el('div', 'track'); fill.style.width = `${100 * Math.min(1, Math.max(0, Number(full) || 0))}%`; track.append(fill); row.append(el('div', 'label', label), track); root.append(row); bars.push(fill); }
        for (const [label, value, least, most, does, whole] of p.sliders ?? []) {
            const row = el('div', 'slide'), shows = el('div', 'value', asSaid(value)), bar = el('input', 'range');
            Object.assign(bar, { type: 'range', min: least, max: most, step: whole || (Number.isInteger(least) && Number.isInteger(most) && Number.isInteger(value) && most - least > 1 && most - least < 8) ? 1 : (most - least) / 200, value });
            // (It is told as it goes, and done when it is let go: till then the panel is not made anew.)
            bar.oninput = () => { held = performance.now(); shows.textContent = asSaid(Number(bar.value)); };
            bar.onchange = () => { held = 0; run(filled(does, Number(Number(bar.value).toFixed(3)))); };
            row.append(el('div', 'label', label), shows);
            root.append(row, bar);
        }
        if (p.colours?.length) { const row = el('div', 'colours'); for (const [c, does] of p.colours) { const b = el('div', 'colour'); b.style.background = color(c); b.onclick = () => run(does); row.append(asButton(b, { name: `The colour ${color(c)}` })); } root.append(row); }
        // (Only the page's own have these: what there is in groups, [[name, whether it is the one shown, what a touch does]], and things by their pictures, [[name, picture, act]].)
        if (mine.has(id) && p.tabs) { const row = el('div', 'tabs'); for (const [label, on, does] of p.tabs) { const b = el('div', on ? 'tab on' : 'tab', label); b.onclick = does; row.append(asButton(b)); } root.append(row); }
        if (mine.has(id) && p.tiles) {
            const all = el('div', 'tiles');
            for (const [label, pic, does] of p.tiles) {
                const tile = el('div', 'tile'), shows = el('div', 'picture');
                if (pic) Object.assign(shows.style, { backgroundImage: `url(${pic.url})`, backgroundSize: `${pic.of[0] * TILE[0]}px ${pic.of[1] * TILE[1]}px`, backgroundPosition: `${-pic.at[0] * TILE[0]}px ${-pic.at[1] * TILE[1]}px` });
                tile.append(shows, el('div', 'name', label));
                tile.onclick = () => run(does);
                all.append(asButton(tile));
            }
            root.append(all);
        }
        if (p.buttons?.length) {
            const all = el('div', 'buttons');
            for (const [label, does] of p.buttons) {
                const b = el('div', String(label).length > 14 ? 'button' : 'button half', label);
                // (An act is done at once; words are said to the keeper; and its own code hears of either.)
                b.onclick = () => { if (typeof does === 'function') { does(); return; } if (!mine.has(id)) host.press?.(id, String(label)); if (does && typeof does === 'object') run(does); else if (does) say(String(does)); };
                all.append(asButton(b));
            }
            root.append(all);
        }
        return { root, map, compass };
    };
    return {
        shown,
        /** Show the page's own panel `p` by the name `id`, beside those of things; null, it goes. */
        own(id, p) { if (p) mine.set(id, p); else mine.delete(id); looked = 0; },
        /** They go from the screen, till the next update. */
        rest() { for (const { root } of shown.values()) root.remove(); shown.clear(); looked = 0; },
        update() {
            const t = performance.now();
            if (t - looked < LOOKS) return;
            looked = t;
            if (t - held < HOLDS) return;
            const states = { ...host.world.things, ...Object.fromEntries([...mine].map(([id, panel]) => [id, { panel }])) };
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
