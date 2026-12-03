// scene_defs.js — Shared Lumina Stage grid constants, room presets, and panel swatches.

export const SAMPLE_CHANNELS = 27;
export const COARSE_SPP = 64;
export const RADIANCE_CHANNELS = 7;

export const SCENE_PRESETS = {
    gallery:    { id: 0, label: 'Gallery',     scale: 1.0 },
    atrium:     { id: 1, label: 'Atrium',      scale: 1.0 },
    sanctuary:  { id: 2, label: 'Sanctuary',   scale: 1.0 },
    metropolis: { id: 3, label: 'Metropolis',  scale: 12.0 },
    metronight: { id: 4, label: 'Metro Night', scale: 12.0 },
};

export const PANEL_SWATCHES = {
    crimson: { label: 'Crimson', rgb: [0.96, 0.14, 0.18], hex: '#ef4444' },
    cobalt:  { label: 'Cobalt',  rgb: [0.16, 0.42, 0.98], hex: '#3b82f6' },
    emerald: { label: 'Emerald', rgb: [0.12, 0.88, 0.42], hex: '#10b981' },
    amber:   { label: 'Amber',   rgb: [0.98, 0.62, 0.10], hex: '#f59e0b' },
    ivory:   { label: 'Ivory',   rgb: [0.88, 0.86, 0.82], hex: '#e2e8f0' },
};

export function neuralGridFor(w, h) {
    const gw = Math.max(64, Math.round(w / 32) * 8);
    const gh = Math.max(64, Math.round(h / 32) * 8);
    return { gw, gh };
}
