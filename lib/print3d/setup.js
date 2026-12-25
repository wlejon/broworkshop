// lib/print3d/setup.js — printers, plastics and how fine to print: what bro.cad.slice is
// asked for by name.

/** mm; `acceleration` in mm/s2, `corner` the speed kept through a right angle, `speed` the most that is asked of it, mm/s. */
export const PRINTERS = {
    'plain 220': { bed: [220, 220], height: 250, nozzle: 0.4, acceleration: 1000, corner: 5, speed: 60, travel: 150 },
    'large 300': { bed: [300, 300], height: 400, nozzle: 0.4, acceleration: 800, corner: 5, speed: 60, travel: 150 },
    'small 120': { bed: [120, 120], height: 120, nozzle: 0.4, acceleration: 1500, corner: 5, speed: 60, travel: 150 },
    'fast 250': { bed: [250, 250], height: 250, nozzle: 0.4, acceleration: 8000, corner: 8, speed: 180, travel: 300 },
};

/** kg/m3, degrees C, the fan of 255, mm3/s that it melts at, how far it hangs over by itself, and what a kilogram costs. */
export const PLASTICS = {
    PLA: { density: 1240, hot: 210, bed: 60, fan: 255, melts: 12, hangs: 50, price: 20 },
    PETG: { density: 1270, hot: 240, bed: 80, fan: 128, melts: 9, hangs: 45, price: 22 },
    ABS: { density: 1040, hot: 245, bed: 100, fan: 0, melts: 11, hangs: 45, price: 22 },
    ASA: { density: 1070, hot: 250, bed: 100, fan: 0, melts: 11, hangs: 45, price: 28 },
    TPU: { density: 1210, hot: 225, bed: 50, fan: 128, melts: 3, hangs: 45, price: 35 },
};

/** The height of a layer as a share of the nozzle, and how fast of what the printer can do. */
export const QUALITIES = { fine: { layer: 0.3, pace: 0.7 }, normal: { layer: 0.5, pace: 1 }, draft: { layer: 0.7, pace: 1 } };

function pick(list, v, or, what) {
    if (v === undefined) v = or;
    if (typeof v !== 'string') return { name: 'own', ...list[or], ...v };
    if (!list[v]) throw new RangeError(`print3d: '${v}' is not a ${what} that is known: ${Object.keys(list).join(', ')}`);
    return { name: v, ...list[v] };
}

/**
 * All that a print needs to know, from names and any of slice's own options, which go
 * before them: { printer, plastic, quality, slice }.
 */
export function setup({ printer, plastic, quality, ...own } = {}) {
    const m = pick(PRINTERS, printer, 'plain 220', 'printer'), p = pick(PLASTICS, plastic, 'PLA', 'plastic'), q = pick(QUALITIES, quality, 'normal', 'quality');
    const layer = own.layer || Math.round(q.layer * m.nozzle * 100) / 100, width = own.width || Math.round(m.nozzle * 1.125 * 100) / 100;
    // No faster than the plastic melts.
    const speed = Math.round(Math.min(m.speed * q.pace, p.melts / (layer * width)));
    return {
        printer: m, plastic: p, quality: q,
        slice: {
            layer, width, nozzle: m.nozzle, hot: p.hot, bed: p.bed, fan: p.fan, density: p.density, supportAngle: p.hangs,
            speed, wallSpeed: Math.round(speed * 0.6), firstSpeed: Math.min(20, speed), bridgeSpeed: Math.min(25, speed), travel: m.travel,
            // The widest gap that beads are laid across in the air, held at both ends.
            bridge: 20,
            bedX: m.bed[0], bedY: m.bed[1], height: m.height, ...own,
        },
    };
}
