// Three cases, each from the sentence above it.

import { enclosure } from '../index.js';

// "A case for my Raspberry Pi 4 that I can screw shut, with air for the chip and PI on the lid."
export const pi = () => enclosure('Raspberry Pi 4', { name: 'Pi 4 case', lid: 'screws', vents: true, text: 'PI 4' });

// "A box for a Pico and a small battery beside it, that clicks shut, with a hole for a switch in the front."
export const pocket = () => enclosure([
    { board: 'Pico', turn: 0, at: [0, 0] },
    { name: 'battery', size: [50, 34, 8], at: [0, 28], ports: [{ name: 'switch', side: 'right', at: 17, diameter: 6.4, z: 10 }] },
], { name: 'Pocket sensor', lid: 'snaps' });

// "An ESP32 behind a display that I can see through the lid, with a lid that slides."
export const display = () => enclosure([
    { board: 'esp32', at: [0, 0] },
    { name: 'display', size: [27, 27, 4], at: [58, 0], lift: 9, ports: [{ name: 'screen', side: 'top', at: [13.5, 15], size: [23, 12] }] },
], { name: 'Weather', lid: 'slide', text: { text: 'Weather', side: 'front', size: 6 } });

export const CASES = { pi, pocket, display };
