// shapes.js — the outlines of shapes as SVG paths in a box of w by h, under the
// names Office has for them (`bro.slides.shapes`).

const poly = (...pts) => `M${pts.map((p) => p.map((v) => Math.round(v * 100) / 100).join(' ')).join('L')}Z`;

export const SHAPES = {
    rect: ['Rectangle', (w, h) => poly([0, 0], [w, 0], [w, h], [0, h])],
    roundRect: ['Rounded', (w, h) => {
        const r = Math.min(w, h) * 0.16667;
        return `M${r} 0H${w - r}A${r} ${r} 0 0 1 ${w} ${r}V${h - r}A${r} ${r} 0 0 1 ${w - r} ${h}H${r}A${r} ${r} 0 0 1 0 ${h - r}V${r}A${r} ${r} 0 0 1 ${r} 0Z`;
    }],
    ellipse: ['Ellipse', (w, h) => `M0 ${h / 2}A${w / 2} ${h / 2} 0 0 1 ${w} ${h / 2}A${w / 2} ${h / 2} 0 0 1 0 ${h / 2}Z`],
    triangle: ['Triangle', (w, h) => poly([w / 2, 0], [w, h], [0, h])],
    diamond: ['Diamond', (w, h) => poly([w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2])],
    hexagon: ['Hexagon', (w, h) => {
        const a = Math.min(w, h) * 0.25;
        return poly([a, 0], [w - a, 0], [w, h / 2], [w - a, h], [a, h], [0, h / 2]);
    }],
    parallelogram: ['Slanted', (w, h) => {
        const a = Math.min(w, h) * 0.25;
        return poly([a, 0], [w, 0], [w - a, h], [0, h]);
    }],
    chevron: ['Chevron', (w, h) => {
        const a = Math.min(w, h) * 0.5;
        return poly([0, 0], [w - a, 0], [w, h / 2], [w - a, h], [0, h], [a, h / 2]);
    }],
    rightArrow: ['Arrow right', (w, h) => {
        const a = Math.min(w, h) * 0.5;
        return poly([0, h / 4], [w - a, h / 4], [w - a, 0], [w, h / 2], [w - a, h], [w - a, h * 0.75], [0, h * 0.75]);
    }],
    leftArrow: ['Arrow left', (w, h) => {
        const a = Math.min(w, h) * 0.5;
        return poly([w, h / 4], [a, h / 4], [a, 0], [0, h / 2], [a, h], [a, h * 0.75], [w, h * 0.75]);
    }],
    star5: ['Star', (w, h) => poly(...Array.from({ length: 10 }, (_, i) => {
        const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.19098 : 0.5;
        return [w / 2 + w * r * Math.cos(a) / 0.95106, h * 0.55279 + h * r * Math.sin(a) / 0.90451];
    }))],
};

/** Where text fits in a shape: the inset of each side, as parts of its width and height. */
export const ROOM = { ellipse: [0.146, 0.146], triangle: [0.25, 0.5, 0.25, 0], diamond: [0.25, 0.25], hexagon: [0.12, 0.1], parallelogram: [0.15, 0], chevron: [0.2, 0], rightArrow: [0.02, 0.25, 0.15, 0.25], leftArrow: [0.15, 0.25, 0.02, 0.25], star5: [0.28, 0.35] };

export const pathOf = (name, w, h) => (SHAPES[name] || SHAPES.rect)[1](w, h);
