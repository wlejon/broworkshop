// light.js — light on a drawing: everything is drawn in its own colours, as by day, and then lit.
//
//   import { createLight } from '/lib/draw/light.js';
//   const light = createLight({ width: 1920, height: 1080 });
//   const now = { dark: '#2b3566', lamps: [{ x: 900, y: 400, reach: 700, color: '#ffc677', power: 1 }] };
//   light.drawn(ctx, now, (g) => figure.draw(g, pose, how), { feet: 860, across: [600, 700], round: 14 });   // lit from the side the lamp is on
//   light.over(ctx, now);                  // last: the dark, and what each lamp takes away of it
//   light.glow(ctx, now);                  // and the air about a lamp, which is not a thing and is never dark
//
// What is far off and what is near are lit apart: `g = light.layer('near')` is an empty canvas to draw the near
// on; `light.over(g, now, { within: true })` lights only that; then it is laid on the page.
//
// `dark` is what is left of white where no lamp reaches. A lamp has a place on the page, how far it
// reaches (px), its colour, its `power` 0 to 1 and `air`, how much the air about it shows (0 to 1).
//
// A thing drawn through drawn() gets a bright edge towards each lamp and a shaded side away
// from it, `round` px deep, and with `feet`, the height of the ground under it, a shadow that
// lies on the ground away from the lamp and swings as the lamp does. With `alone` it is lit by itself, dark and all,
// and laid on a page that has been lit already: so somebody can go by in front of a window that shines.
const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)), rgba = (c, a) => `rgba(${hex(c).join(',')},${a})`;
const sheet = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d'); };

export function createLight({ width, height, coarse = 4 }) {
    const thing = sheet(width, height), form = sheet(width, height), map = sheet(Math.ceil(width / coarse), Math.ceil(height / coarse));
    const clear = (g) => { g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.clearRect(0, 0, g.canvas.width, g.canvas.height); };
    const lit = (now) => now.lamps.filter((l) => (l.power ?? 1) > 0.01);

    /** The thing's shape in one colour, less itself moved by dx, dy: an edge of it, on `form`. */
    const edge = (color, dx, dy) => {
        clear(form); form.drawImage(thing.canvas, 0, 0); form.globalCompositeOperation = 'source-in'; form.fillStyle = color; form.fillRect(0, 0, width, height);
        form.globalCompositeOperation = 'destination-out';
        // (In a few steps, so that it goes off softly inwards.)
        for (const k of [0.35, 0.65, 1]) { form.globalAlpha = k === 1 ? 1 : 0.4; form.drawImage(thing.canvas, dx * k, dy * k); }
    };

    /** Draws a thing lit from where the lamps are. `across` is the x of its left and right side, for the way to the lamp. */
    function drawn(ctx, now, draw, { feet = null, across = [0, width], middle = height / 2, round = 14, shade = 0.42, shine = 0.6, alone = false } = {}) {
        clear(thing); draw(thing);
        const x = (across[0] + across[1]) / 2, lamps = lit(now);
        for (const l of lamps) {
            const dx = l.x - x, dy = l.y - middle, d = Math.hypot(dx, dy) || 1, near = Math.max(0, 1 - d / l.reach) * (l.power ?? 1);
            if (feet !== null && near > 0.02) {
                // What it hides from the lamp: itself, laid down on the ground.
                const high = Math.max(60, feet - l.y), lean = Math.max(-2.4, Math.min(2.4, -dx / high)) * 0.9;
                clear(form); form.setTransform(1, 0, -lean, -0.16, lean * feet, feet * 1.16); form.drawImage(thing.canvas, 0, 0);
                form.setTransform(1, 0, 0, 1, 0, 0); form.globalCompositeOperation = 'source-in'; form.fillStyle = now.dark; form.fillRect(0, 0, width, height);
                ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = Math.min(0.75, near * 1.3); ctx.drawImage(form.canvas, 0, 0); ctx.restore();
            }
        }
        thing.setTransform(1, 0, 0, 1, 0, 0);
        const marks = lamps.map((l) => { const dx = l.x - x, dy = l.y - middle, d = Math.hypot(dx, dy) || 1; return { l, ux: dx / d, uy: dy / d, near: Math.min(1, Math.max(0, 1.25 - d / l.reach)) * (l.power ?? 1) }; }).filter((m) => m.near > 0.02);
        for (const [how, m] of marks.flatMap((m) => [['shade', m], ['shine', m]])) {
            if (how === 'shade') edge(now.dark, m.ux * round * 2.2, m.uy * round * 1.2); else edge(m.l.color ?? '#ffffff', -m.ux * round * 0.55, -m.uy * round * 0.55);
            own.push([how === 'shade' ? 'multiply' : 'screen', (how === 'shade' ? shade : shine) * m.near, snapshot()]);
        }
        for (const [op, a, im] of own.splice(0)) { thing.save(); thing.globalCompositeOperation = op; thing.globalAlpha = a; thing.drawImage(im, 0, 0); thing.restore(); }
        if (alone) over(thing, now, { within: true });
        ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(thing.canvas, 0, 0); ctx.restore();
    }
    // Each edge is cut from the thing as it was drawn, before any other is laid on it.
    const own = [], kept = [];
    const snapshot = () => { const k = own.length; kept[k] ??= sheet(width, height); clear(kept[k]); kept[k].drawImage(form.canvas, 0, 0); return kept[k].canvas; };

    const round = (g, l, k, stops) => { const r = l.reach / k, q = g.createRadialGradient(l.x / k, l.y / k, 0, l.x / k, l.y / k, r); for (const [at, a] of stops) q.addColorStop(at, rgba(l.color ?? '#ffffff', a * (l.power ?? 1))); g.fillStyle = q; g.fillRect(l.x / k - r, l.y / k - r, 2 * r, 2 * r); };

    const layers = {};
    /** A canvas of its own by a name, empty: to draw what is lit together, and lay it over what is not, as a sky. */
    const layer = (name) => { layers[name] ??= sheet(width, height); clear(layers[name]); return layers[name]; };

    /** The dark over all of it, less what the lamps give; `within` true, over what is on this canvas and not where it is clear. */
    function over(ctx, now, { within = false } = {}) {
        clear(map); map.fillStyle = now.dark; map.fillRect(0, 0, map.canvas.width, map.canvas.height);
        // (Each fills some of what is still dark. Were they added, red, green and blue would be full at different places, and a white lamp have a rainbow.)
        map.globalCompositeOperation = 'screen';
        for (const l of lit(now)) round(map, l, coarse, [[0, 1], [0.12, 0.92], [0.3, 0.6], [0.55, 0.26], [0.8, 0.07], [1, 0]]);
        clear(form); form.drawImage(map.canvas, 0, 0, width, height); if (within) { form.globalCompositeOperation = 'destination-in'; form.drawImage(ctx.canvas, 0, 0); }
        ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'multiply'; ctx.drawImage(form.canvas, 0, 0); ctx.restore();
    }

    /** What the air about each lamp shows of it. */
    function glow(ctx, now) {
        ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'screen';
        for (const l of lit(now)) if (l.air ?? 0.3) round(ctx, { ...l, reach: l.reach * 0.55, power: (l.power ?? 1) * (l.air ?? 0.3) }, 1, [[0, 1], [0.08, 0.7], [0.3, 0.26], [0.65, 0.06], [1, 0]]);
        ctx.restore();
    }
    return { layer, drawn, over, glow };
}
