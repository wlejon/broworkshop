// hours.js — how dark the hours are.
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** How dark it is at `hour`, 0 by day to 1 by night. */
export const darkAt = (hour) => Math.max(smooth(19.4, 20.9, hour), smooth(6.4, 5, hour));
/** Whether what is lit by night, and seen to by no one, is lit then. */
export const litAt = (hour) => darkAt(hour) > 0.35;
