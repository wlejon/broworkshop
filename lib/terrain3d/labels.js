// labels.js: names that stand over their places, as large at any distance. Each is a
// picture on a card of the scene, so it is in what the scene captures too. The more
// important go first, none lies on another, and none is there whose place is behind a hill.

const SHARP = 2;           // pixels of a card to one of the page
const AHEAD = 0.35;        // cards stand this share of the way to their place, before most of what would cut them
const LOOKS = {
    city: { font: '600 17px system-ui, "Segoe UI", sans-serif', reach: 160000, stem: 34 },
    town: { font: '600 14px system-ui, "Segoe UI", sans-serif', reach: 60000, stem: 26 },
    village: { font: '500 12px system-ui, "Segoe UI", sans-serif', reach: 16000, stem: 20 },
    peak: { font: 'italic 600 12px system-ui, "Segoe UI", sans-serif', reach: 60000, stem: 14, mark: true },
    water: { font: 'italic 13px Georgia, "Times New Roman", serif', reach: 40000, stem: 0, color: '#d5ecfa' },
};
const QUAD = { positions: Float32Array.from([-0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0]), normals: Float32Array.from([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), uvs: Float32Array.from([0, 1, 1, 1, 0, 0, 1, 0]), indices: Uint32Array.from([0, 1, 2, 2, 1, 3]) };

export class Labels {
    /** `list`: { at: [lon, lat], text, kind, rank }, the higher ranks first. */
    constructor(scene, { frame, heights, list = [], most = 40 }) {
        Object.assign(this, { scene, frame, heights, most });
        this.on = true;
        this.setList(list);
        this.since = 1;
    }
    setList(list) {
        this.close();
        this.list = list.map((l) => ({ ...l, look: LOOKS[l.kind] || LOOKS.town, rank: l.rank || 0, node: null, shown: 0, wanted: false }));
        this.place();
    }
    /** Finds the ground under each, when the heights are drawn anew. */
    place() {
        for (const l of this.list) {
            const [x, z] = this.frame.xz(l.at);
            l.foot = [x, this.frame.y(this.heights.ground(l.at), x, z), z];
        }
    }

    // Its picture: the words, dark around them, on a stem that ends at the place.
    draw(l) {
        const { look } = l, measure = new OffscreenCanvas(4, 4).getContext('2d'), lines = String(l.text).split('\n');
        measure.font = look.font;
        const size = Number(/(\d+)px/.exec(look.font)[1]), wide = Math.ceil(Math.max(...lines.map((t) => measure.measureText(t).width))) + 12, tall = Math.ceil(lines.length * size * 1.25) + 8 + look.stem;
        const canvas = new OffscreenCanvas(wide * SHARP, tall * SHARP), ctx = canvas.getContext('2d');
        ctx.scale(SHARP, SHARP);
        const mid = wide / 2;
        if (look.stem) {
            for (const [color, w] of [['rgba(10,16,22,0.55)', 3], ['#ffffff', 1.2]]) {
                ctx.strokeStyle = color;
                ctx.lineWidth = w;
                ctx.beginPath();
                ctx.moveTo(mid, tall - look.stem + 1);
                ctx.lineTo(mid, tall);
                ctx.stroke();
            }
        }
        ctx.font = look.font;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        lines.forEach((t, i) => {
            const y = 4 + size * 1.25 * (i + 0.5);
            ctx.strokeStyle = 'rgba(10,16,22,0.72)';
            ctx.lineWidth = 3.6;
            ctx.strokeText(t, mid, y);
            ctx.fillStyle = look.color || '#ffffff';
            ctx.fillText(t, mid, y);
        });
        const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
        // What is clear has the outline's colour, so that edges stay dark as they are blended.
        for (let i = 0; i < data.length; i += 4) if (!data[i + 3]) { data[i] = 10; data[i + 1] = 16; data[i + 2] = 22; }
        l.size = [wide, tall];
        l.node = this.scene.createMesh({ name: `name: ${l.text}`, mesh: QUAD, unlit: true, twoSided: true, castsShadow: false, probed: false, color: [1, 1, 1, 0], texture: { width: canvas.width, height: canvas.height, data: new Uint8Array(data.buffer) }, visible: false });
    }

    // Whether the way from the eye to a place is free: straight in the scene is a line of sight.
    free(eye, foot, far) {
        const { frame, heights } = this, steps = Math.min(40, Math.max(6, Math.ceil(far / (heights.step * frame.k)))), level = heights.level(far / frame.k / steps);
        for (let k = 1; k < steps; k++) {
            const f = k / steps, x = eye[0] + (foot[0] - eye[0]) * f, y = eye[1] + (foot[1] + 12 * frame.steep - eye[1]) * f, z = eye[2] + (foot[2] - eye[2]) * f;
            if (y < frame.y(heights.ground(frame.place(x, z), level), x, z) - far * 0.002 * (1 - f)) return false;
        }
        return true;
    }

    // Which are there: those in view and near enough, as long as there is room.
    choose(view, height) {
        const wide = height * view.aspect, found = [], placer = bro.geo.labelPlacer([0, 0, wide, height], 5), scale = this.scale(height);
        for (const l of this.list) {
            l.wanted = false;
            const [x, y, ahead] = view.shows(l.foot, height), far = Math.hypot(l.foot[0] - view.eye[0], l.foot[1] - view.eye[1], l.foot[2] - view.eye[2]);
            if (ahead < 50 || far > l.look.reach || Math.abs(x) > wide / 2 || y > height / 2 || y < -height / 2 + 30) continue;
            // Those that were there stay sooner than others come.
            found.push([l.rank * 40 - 30 * Math.log2(1 + far / 4000) + (l.shown > 0 ? 12 : 0), l, x + wide / 2, y + height / 2, far]);
        }
        found.sort((a, b) => b[0] - a[0]);
        let n = 0;
        for (const [, l, x, y, far] of found.slice(0, this.most * 3)) {
            if (n >= this.most) break;
            if (!l.size) this.draw(l);
            const w = l.size[0] * scale / 2, h = l.size[1] * scale, stem = l.look.stem * scale;
            if (!this.free(view.eye, l.foot, far) || !placer.take([x - w, y - h, x + w, y - stem])) continue;
            l.wanted = true;
            n++;
        }
    }
    // Names are as large as on the page; on a large picture in proportion.
    scale(height) { return Math.max(1, height / 900); }

    /** `height`: pixels of the picture, in CSS pixels on a page. With `at_once` names do not fade. */
    update(view, height, dt, at_once = false) {
        this.since += dt;
        if (this.on && (at_once || this.since > 0.2)) {
            this.since = 0;
            this.choose(view, height);
        }
        const [qx, qy, qz, qw] = view.quaternion, one = 2 * view.ty / height * this.scale(height);
        for (const l of this.list) {
            if (!l.node) continue;
            const goal = this.on && l.wanted ? 1 : 0;
            l.shown = at_once ? goal : l.shown + Math.max(-dt * 4, Math.min(dt * 4, goal - l.shown));
            if (l.node.visible !== l.shown > 0) l.node.visible = l.shown > 0;
            if (!l.shown) continue;
            const { eye, ahead } = view, d = [0, 1, 2].map((k) => l.foot[k] - eye[k]), depth = (d[0] * ahead[0] + d[1] * ahead[1] + d[2] * ahead[2]) * AHEAD;
            if (depth <= 0) {
                l.node.visible = false;
                continue;
            }
            l.node.setPosition(eye[0] + d[0] * AHEAD, eye[1] + d[1] * AHEAD, eye[2] + d[2] * AHEAD);
            l.node.setRotation(qx, qy, qz, qw);
            l.node.setScale(l.size[0] * one * depth, l.size[1] * one * depth, 1);
            l.node.color = [1, 1, 1, l.shown];
        }
    }

    /** The names that are there now. */
    get shown() { return (this.list || []).filter((l) => l.shown > 0).map((l) => l.text); }
    close() {
        for (const l of this.list || []) if (l.node) l.node.destroy();
        this.list = [];
    }
}
