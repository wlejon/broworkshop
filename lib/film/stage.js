// stage.js — painting a frame of a film on a canvas.
//
//   const stage = new Stage(pool, { width: 960 });
//   stage.show(film, 120);         // stage.canvas is the picture
//   stage.pixels()                 // its bytes
//
// The stage is as large as it is told to be, whatever the film's size: places and sizes
// in a film are parts of its width and height.

import { GpuGrader, bake, forgetTables, gradePixels, isNeutral, parseCube } from './colour.js';
import { setAt } from './edit.js';
import { evaluate, layerAt } from './evaluate.js';
import { findClip } from './film.js';
import { paintCaption, paintText } from './text.js';

const BLENDS = { normal: 'source-over', add: 'lighter' };

let gpu;
const theGpu = () => (gpu === undefined ? (gpu = GpuGrader.make()) : gpu);

/** What transitions there are. Each paints `a` going and `b` coming, `u` of the way. */
export const TRANSITIONS = {
    dissolve(s, a, b, u) {
        s.add(a, 1 - u);
        s.add(b, u);
    },
    dip(s, a, b, u, spec) {
        const { ctx, width, height } = s.group, k = 1 - Math.abs(2 * u - 1);
        s.add(u < 0.5 ? a : b, 1);
        ctx.globalAlpha = k;
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = spec.colour || '#000';
        ctx.fillRect(0, 0, width, height);
    },
    // A straight edge across the picture, at `angle` degrees, `soft` of its width wide.
    wipe(s, a, b, u, spec) {
        const { width: w, height: h } = s.group, angle = (spec.angle || 0) * Math.PI / 180, dx = Math.cos(angle), dy = Math.sin(angle);
        const reach = (Math.abs(dx) * w + Math.abs(dy) * h) / 2, soft = Math.max(1, (spec.soft === undefined ? 0.04 : spec.soft) * w), at = -reach - soft / 2 + u * (2 * reach + soft);
        s.masked(a, b, (ctx) => ctx.createLinearGradient(w / 2 + dx * (at - soft / 2), h / 2 + dy * (at - soft / 2), w / 2 + dx * (at + soft / 2), h / 2 + dy * (at + soft / 2)));
    },
    iris(s, a, b, u, spec) {
        const { width: w, height: h } = s.group, x = w * (spec.x === undefined ? 0.5 : spec.x), y = h * (spec.y === undefined ? 0.5 : spec.y);
        const far = Math.hypot(Math.max(x, w - x), Math.max(y, h - y)), soft = Math.max(1, (spec.soft === undefined ? 0.04 : spec.soft) * w), r = u * (far + soft);
        s.masked(a, b, (ctx) => ctx.createRadialGradient(x, y, Math.max(0, r - soft), x, y, Math.max(0.01, r)));
    },
    slide(s, a, b, u, spec) {
        const [x, y] = way(spec, s.group), e = smooth(u);
        s.add(a, 1);
        s.over(b, x * (1 - e), y * (1 - e));
    },
    push(s, a, b, u, spec) {
        const [x, y] = way(spec, s.group), e = smooth(u);
        s.over(a, -x * e, -y * e);
        s.over(b, x * (1 - e), y * (1 - e));
    },
    zoom(s, a, b, u) {
        const e = smooth(u);
        s.add(a, 1 - e, 1 + 0.6 * e);
        s.add(b, e, 1.6 - 0.6 * e);
    },
    blur(s, a, b, u) {
        const k = (1 - Math.abs(2 * u - 1)) * 0.04 * s.group.height;
        s.add(a, 1 - u, 1, k);
        s.add(b, u, 1, k);
    },
};

const smooth = (u) => u * u * (3 - 2 * u);

// Where what comes comes from: `angle` 0 is from the right, 90 from below.
function way(spec, { width, height }) {
    const a = Math.round((spec.angle || 0) / 90) & 3;
    return [[width, 0], [0, height], [-width, 0], [0, -height]][a];
}

function sheet(width, height) {
    const c = new OffscreenCanvas(width, height);
    return { canvas: c, ctx: c.getContext('2d'), width, height };
}

export class Stage {
    /** `canvas`: paint on this one. Otherwise `width` (and `height`, or as the film's shape has it) of its own. */
    constructor(pool, { canvas = null, width = 0, height = 0, gpu: useGpu = true } = {}) {
        this.pool = pool;
        this.canvas = canvas;
        this.asked = { width, height };
        this.useGpu = useGpu;
        this.ctx = null;
        this.sheets = [];
        this.cubes = new Map();
        /** Media that could not be shown in the last frame. */
        this.missing = [];
        /** Set to a list, it gets what drawings write: { clip, text, height }, capitals as a part of the picture's height. */
        this.words = null;
    }

    fit(film) {
        const { width: w, height: h } = this.asked;
        const width = Math.round(w || (h ? h * film.width / film.height : film.width)), height = Math.round(h || width * film.height / film.width);
        if (!this.canvas) this.canvas = new OffscreenCanvas(width, height);
        if (this.canvas.width !== width || this.canvas.height !== height) { this.canvas.width = width; this.canvas.height = height; }
        if (!this.ctx) this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
        if (this.width !== width || this.height !== height) this.sheets = [];
        this.width = width;
        this.height = height;
    }

    resize(width, height = 0) { this.asked = { width, height }; }

    // Paper of the stage's size, kept: 0 the group, 1 and 2 the two sides of a transition.
    paper(i) {
        const s = this.sheets[i] || (this.sheets[i] = sheet(this.width, this.height));
        s.ctx.reset();
        return s;
    }

    /** Paint a frame. `only`: a function that says of a layer whether it is painted. */
    show(film, frame, { only = null, captions = true, bare = false } = {}) {
        this.fit(film);
        const { ctx, width, height } = this, state = evaluate(film, frame);
        this.missing = [];
        this.pool.turn++;
        ctx.reset();
        ctx.imageSmoothingQuality = 'high';
        if (!bare) {
            ctx.fillStyle = state.background || '#000';
            ctx.fillRect(0, 0, width, height);
        }
        for (const l of state.layers) {
            if (only && !only(l)) continue;
            if (l.mix) this.mix(film, l); else this.layer(ctx, film, l);
        }
        if (state.grade && !isNeutral(state.grade)) {
            const p = ctx.getImageData(0, 0, width, height);
            this.grade(p.data, width, height, state.grade);
            ctx.putImageData(p, 0, 0);
        }
        if (captions) {
            let lift = 0;
            for (const c of state.captions) lift += paintCaption(ctx, c, width, height, lift);
        }
        return state;
    }

    pixels() { return this.ctx.getImageData(0, 0, this.width, this.height).data; }

    // ── A layer ─────────────────────────────────────────────────────────────

    layer(ctx, film, l) {
        const { width: W, height: H } = this;
        if (!(l.opacity > 0) || !(l.scale > 0)) return;
        ctx.save();
        ctx.globalAlpha = Math.min(1, l.opacity);
        ctx.globalCompositeOperation = BLENDS[l.blend] || l.blend || 'source-over';
        if (l.blur > 0) ctx.filter = `blur(${(l.blur * H).toFixed(2)}px)`;
        ctx.translate(W * (0.5 + l.x), H * (0.5 + l.y));
        if (l.rotate) ctx.rotate(l.rotate * Math.PI / 180);
        ctx.scale(l.scale, l.scale);
        if (l.kind === 'text') paintText(ctx, l.text, l.style, { width: W, height: H, animate: l.animate, seconds: l.seconds, len: l.len });
        else if (l.kind === 'colour') {
            ctx.fillStyle = l.colour || '#000';
            const w = W * (l.width === undefined ? 1 : l.width), h = H * (l.height === undefined ? 1 : l.height);
            ctx.beginPath();
            ctx.roundRect(-w / 2, -h / 2, w, h, (l.radius || 0) * H);
            ctx.fill();
        } else this.picture(ctx, film, l);
        ctx.restore();
    }

    picture(ctx, film, l) {
        const words = this.words && l.kind === 'canvas' ? [] : null, p = this.pool.picture(film, l, this.width / film.width, words);
        if (!p) {
            // Told, not hidden: a hole in a film looks like a black frame.
            this.missing.push(l.media);
            const { width: W, height: H } = this;
            ctx.fillStyle = '#3a1420';
            ctx.fillRect(-W / 2, -H / 2, W, H);
            paintText(ctx, `${(film.media[l.media] || {}).path || l.media}\ncannot be shown`, { size: 0.045, colour: '#ffb3c0', weight: 500 }, { width: W, height: H });
            return;
        }
        const [cl, ct, cr, cb] = l.crop || [0, 0, 0, 0], sw = p.width * Math.max(0.001, 1 - cl - cr), sh = p.height * Math.max(0.001, 1 - ct - cb);
        const { w, h } = fitted(l.fit, sw, sh, this.width, this.height, (film.media[l.media].width || p.width) / film.width * this.width / p.width);
        if (words && l.opacity > 0.5) for (const q of words) this.words.push({ clip: l.clip, text: q.text, height: q.height * h / sh * l.scale / this.height });
        ctx.drawImage(this.graded(p, l), p.width * cl, p.height * ct, sw, sh, -w / 2, -h / 2, w, h);
    }

    graded(p, l) {
        if (!l.grade || isNeutral(l.grade)) return p.image;
        const { width: w, height: h } = p, name = JSON.stringify(l.grade);
        // A still, graded the same way again, is what it was.
        if (p.done && p.done.name === name && !p.pixels) return p.done.canvas;
        const s = p.done || (p.done = sheet(w, h)), from = p.pixels ? new ImageData(new Uint8ClampedArray(p.pixels), w, h) : p.ctx.getImageData(0, 0, w, h);
        this.grade(from.data, w, h, l.grade);
        s.ctx.putImageData(from, 0, 0);
        // Pages, scenes and drawings are new each frame, in the same canvas; only a still is not.
        s.name = l.kind === 'image' ? name : null;
        return s.canvas;
    }

    grade(data, w, h, grade) {
        const table = bake(grade, (path) => this.cube(path)), g = this.useGpu ? theGpu() : null;
        return g ? g.apply(data, w, h, table) : gradePixels(data, table);
    }

    /** Read the `.cube` files again when they are next needed. */
    forgetCubes() {
        this.cubes.clear();
        forgetTables();
    }

    // A `.cube` that cannot be read is said once, and changes nothing.
    cube(path) {
        const at = this.pool.path({ path });
        if (!this.cubes.has(at)) {
            let lut = null;
            try { lut = parseCube(require('fs').readFileSync(at, 'utf8')); } catch (e) { console.error(`film: ${at}: ${e.message}`); }
            this.cubes.set(at, lut);
        }
        return this.cubes.get(at);
    }

    // ── A transition ────────────────────────────────────────────────────────

    mix(film, l) {
        const sides = [l.a, l.b].map((side, i) => {
            if (!side) return null;
            const s = this.paper(i + 1);
            // Onto its own paper plainly; how it blends with what is below is the pair's.
            this.layer(s.ctx, film, { ...side, blend: 'normal' });
            return s;
        });
        this.group = this.paper(0);
        (TRANSITIONS[l.mix] || TRANSITIONS.dissolve)(this, sides[0], sides[1], l.u, l.spec || {});
        const { ctx } = this, blend = (l.b || l.a).blend;
        ctx.save();
        ctx.globalCompositeOperation = BLENDS[blend] || blend || 'source-over';
        ctx.drawImage(this.group.canvas, 0, 0);
        ctx.restore();
    }

    /** Add a side to the group, as light: two that add up to one are a true dissolve, see-through parts too. */
    add(side, alpha, scale = 1, blur = 0) {
        if (!side || alpha <= 0) return;
        const { ctx, width: w, height: h } = this.group;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = alpha;
        if (blur > 0.1) ctx.filter = `blur(${blur.toFixed(2)}px)`;
        ctx.drawImage(side.canvas, w / 2 - w * scale / 2, h / 2 - h * scale / 2, w * scale, h * scale);
        ctx.restore();
    }

    over(side, x, y) {
        if (side) this.group.ctx.drawImage(side.canvas, Math.round(x), Math.round(y));
    }

    /** `b` where the gradient begins, `a` where it ends, and in between some of each. */
    masked(a, b, gradient) {
        [[a, 'rgba(0,0,0,0)', '#000'], [b, '#000', 'rgba(0,0,0,0)']].forEach(([side, first, last]) => {
            if (!side) return;
            const { ctx } = side, g = gradient(ctx);
            g.addColorStop(0, first);
            g.addColorStop(1, last);
            ctx.save();
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.globalCompositeOperation = 'destination-in';
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, this.width, this.height);
            ctx.restore();
            this.add(side, 1);
        });
    }
}

/**
 * A layer cropped otherwise with what is left of it staying where it is and as large: { crop, x, y, scale }.
 * A picture that is made to fit would else grow as it is cropped. One that fills the frame has no size of its own, and does.
 */
export function cropInPlace(film, layer, crop) {
    const m = film.media[layer.media], w = m.width || 1280, h = m.height || 720, old = layer.crop || [0, 0, 0, 0], { x, y, scale } = layer;
    if (layer.fit === 'fill') return { crop, x, y, scale };
    const wide = (c) => w * Math.max(0.001, 1 - c[0] - c[2]), one = (c) => fitted(layer.fit, wide(c), h * Math.max(0.001, 1 - c[1] - c[3]), film.width, film.height).w / wide(c);
    const k = one(old) * scale, a = layer.rotate * Math.PI / 180;
    // How far the middle of what is left has moved in the picture, and so on the stage.
    const dx = w * k * (crop[0] - old[0] - crop[2] + old[2]) / 2, dy = h * k * (crop[1] - old[1] - crop[3] + old[3]) / 2;
    return { crop, x: x + (dx * Math.cos(a) - dy * Math.sin(a)) / film.width, y: y + (dx * Math.sin(a) + dy * Math.cos(a)) / film.height, scale: k / one(crop) };
}

/** Crop a clip to [left, top, right, bottom], parts of its picture, as it is `local` frames after its first: what is left stays where it is. */
export function cropClip(film, id, local, crop) {
    const { track, clip } = findClip(film, id), next = cropInPlace(film, layerAt(film, track, clip, local), crop), round = (x) => Math.round(x * 1e5) / 1e5;
    return ['crop', 'x', 'y', 'scale'].reduce((f, k) => setAt(f, id, k, k === 'crop' ? crop.map(round) : round(next[k]), { local }), film);
}

/** The size a picture of w × h has on a stage of W × H. `one` is what 'none' multiplies by: a film pixel for a picture's. */
export function fitted(fit, w, h, W, H, one = 1) {
    if (fit === 'fill') return { w: W, h: H };
    const k = fit === 'none' ? one : fit === 'cover' ? Math.max(W / w, H / h) : Math.min(W / w, H / h);
    return { w: w * k, h: h * k };
}
