// counter.js — a number that counts, its digits rolling as on a meter.
//
//   params: {
//     value: { keys: [{ t: 0, v: 0, e: 'outCubic' }, { t: 60, v: 253 }] },
//     decimals: 0, group: ',', prefix: '', suffix: '%', roll: true,
//     size: 0.2,           // a part of the picture's height
//     label: 'pairs', labelSize: 0.05,
//     font, weight, colour, labelColour, align: 'center' | 'left' | 'right', box, ground,
//   }

import { SANS, boxIn, fontAt, ground, measurer, once } from './common.js';

/**
 * How the digits of a number stand: [{ digit, turn, there }], the highest first. `turn` (0..1) is how
 * far a digit has gone on to the next; one turns while all below it go from 9 to 0. `there` is how
 * much of a new highest digit has come.
 */
export function digitsOf(value, decimals = 0) {
    // Counted in the last digit shown.
    const x = Math.abs(value) * 10 ** decimals + 1e-9, whole = Math.floor(x), part = x - whole < 2e-9 ? 0 : x - whole, out = [];
    for (let place = 0; place <= decimals || 10 ** place <= whole + 1; place++) {
        const unit = 10 ** place, digit = Math.floor(whole / unit) % 10, turn = whole % unit === unit - 1 ? part : 0;
        const there = place <= decimals || whole >= unit ? 1 : turn;
        if (there > 0) out.unshift({ digit, turn, there });
    }
    return out;
}

/** The same without rolling: `1,234.5`. */
export function written(value, { decimals = 0, group = ',', prefix = '', suffix = '' } = {}) {
    const [whole, part] = Math.abs(value).toFixed(decimals).split('.');
    return `${value < 0 && Number(value.toFixed(decimals)) ? '−' : ''}${prefix}${whole.replace(/\B(?=(\d{3})+$)/g, group)}${part ? '.' + part : ''}${suffix}`;
}

const metrics = once(({ font, weight }) => {
    const ctx = measurer();
    ctx.font = fontAt(100, { font, weight });
    let digit = 0;
    for (let i = 0; i < 10; i++) digit = Math.max(digit, ctx.measureText(String(i)).width);
    const m = ctx.measureText('0');
    return { digit: digit / 100, high: (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) / 100 };
});

export function draw(ctx, { width, height, params }) {
    ground(ctx, params, width, height);
    const { value = 0, decimals = 0, group = ',', prefix = '', suffix = '', roll = true, font = SANS, weight = 700, colour = '#17181c', align = 'center', label = '' } = params;
    const size = (params.size || 0.2) * height, low = (params.labelSize || 0.05) * height, box = boxIn(params, width, height), m = metrics({ font, weight }), cap = m.high * size;
    const digits = digitsOf(value, decimals), parts = [];
    ctx.font = fontAt(size, { font, weight });
    const sign = (value < 0 ? '−' : '') + prefix;
    if (sign) parts.push({ text: sign, w: ctx.measureText(sign).width });
    if (roll) digits.forEach((d, i) => {
        const place = digits.length - 1 - i - decimals;
        parts.push({ ...d, w: m.digit * size * d.there });
        if (place > 0 && place % 3 === 0 && group) parts.push({ text: group, w: ctx.measureText(group).width * d.there, there: d.there });
        if (place === 0 && decimals) parts.push({ text: '.', w: ctx.measureText('.').width });
    });
    else { const text = written(Math.abs(value), { decimals, group }); parts.push({ text, w: ctx.measureText(text).width }); }
    if (suffix) parts.push({ text: suffix, w: ctx.measureText(suffix).width });
    const total = parts.reduce((n, p) => n + p.w, 0), gap = label ? low * 0.9 : 0, high = cap + (label ? gap + low * 0.75 : 0);
    const at = (w) => (align === 'left' ? box.x : align === 'right' ? box.x + box.w - w : box.x + (box.w - w) / 2);
    const y = box.y + (box.h - high) / 2 + cap, base = ctx.globalAlpha;
    let x = at(total);
    ctx.save();
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillStyle = colour;
    for (const p of parts) {
        ctx.globalAlpha = base * (p.there === undefined ? 1 : p.there);
        if (p.text !== undefined) ctx.fillText(p.text, x, y);
        else if (!p.turn) ctx.fillText(String(p.digit), x + (p.w - ctx.measureText(String(p.digit)).width) / 2, y);
        else {
            // Two digits pass a window as high as they are and a little more.
            const step = cap * 1.45, own = m.digit * size;
            ctx.save();
            ctx.beginPath();
            ctx.rect(x - size * 0.02, y - cap * 1.16, own + size * 0.04, cap * 1.32);
            ctx.clip();
            for (const [d, off] of [[p.digit, -p.turn], [(p.digit + 1) % 10, 1 - p.turn]]) if (!(p.there < 1 && d === 0)) ctx.fillText(String(d), x + p.w - own + (own - ctx.measureText(String(d)).width) / 2, y + off * step);
            ctx.restore();
        }
        x += p.w;
    }
    ctx.globalAlpha = base;
    if (label) {
        ctx.font = fontAt(low, { font, weight: 500 });
        ctx.fillStyle = params.labelColour || colour;
        ctx.fillText(label, at(ctx.measureText(label).width), y + gap + low * 0.75);
    }
    ctx.restore();
}
