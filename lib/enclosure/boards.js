// lib/enclosure/boards.js — boards that cases are made for, and the plugs that go into them.
//
// All of these numbers are from memory, not from the makers' drawings: `memory: true` says so,
// and a case's report repeats it. Measure the board on the table before a long print.

/**
 * What goes into a port, mm: `mouth` is the connector's face, `boot` the plug's grip behind its
 * metal, and `slack` how far the grip may stay away from the mouth with the plug still holding.
 */
export const PLUGS = {
    'usb-c': { mouth: [9, 3.2], boot: [12.5, 6.5], slack: 1 },
    'micro-usb': { mouth: [8, 3], boot: [11, 7.5], slack: 1 },
    'usb-a': { mouth: [13.2, 5.8], boot: [15.6, 8], slack: 2 },
    'usb-a twice': { mouth: [13.2, 15.6], boot: [15.6, 16.4], slack: 2 },
    'usb-b': { mouth: [12, 11], boot: [12.4, 11.4], slack: 3 },
    'micro-hdmi': { mouth: [6.5, 3.2], boot: [11.6, 7.5], slack: 1 },
    'ethernet': { mouth: [16, 13.5], boot: [14, 11], slack: 12 },
    'audio': { mouth: [6, 6], boot: [9, 9], slack: 1.5, round: true },
    'barrel': { mouth: [9, 11], boot: [11, 11], slack: 2 },
    'card': { mouth: [12, 1.6], boot: [15, 5], slack: 0.5 },
};

// A port: the plug, the side, how far along the side its middle is, how far it sticks out over the
// board's edge, how deep it is on the board, and its middle above the board's top.
const port = (name, plug, side, at, out, deep, z = PLUGS[plug].mouth[1] / 2) => ({ name, plug, side, at, out, deep, z });

/**
 * x goes along the board from its left edge, y from its front edge, z up from its top.
 * `under` is how far things stick out below it, `blocks` what stands on it, as [name, x, y, width, depth, height].
 */
export const BOARDS = {
    'Raspberry Pi 4': {
        memory: true, size: [85, 56, 1.5], under: 2.5, watts: 6,
        holes: { diameter: 2.7, screw: 'M2.5', at: [[3.5, 3.5], [61.5, 3.5], [3.5, 52.5], [61.5, 52.5]] },
        blocks: [['pins', 7.1, 50, 50.8, 5, 8.5], ['chip', 22, 25, 15, 15, 2.4]],
        ports: [
            port('power', 'usb-c', 'front', 11.2, 1.3, 7.3), port('screen 1', 'micro-hdmi', 'front', 26, 1.5, 6.5), port('screen 2', 'micro-hdmi', 'front', 39.5, 1.5, 6.5), port('sound', 'audio', 'front', 54, 2.5, 12),
            port('usb 2', 'usb-a twice', 'right', 9, 2.8, 14.5), port('usb 3', 'usb-a twice', 'right', 27, 2.8, 14.5), port('network', 'ethernet', 'right', 45.75, 2.5, 18.5),
            port('card', 'card', 'left', 28, 2.5, 12, -2.4),
        ],
    },
    'Raspberry Pi 5': {
        memory: true, size: [85, 56, 1.5], under: 2.5, watts: 10,
        holes: { diameter: 2.7, screw: 'M2.5', at: [[3.5, 3.5], [61.5, 3.5], [3.5, 52.5], [61.5, 52.5]] },
        blocks: [['pins', 7.1, 50, 50.8, 5, 8.5], ['chip', 22, 25, 17, 17, 2.4]],
        ports: [
            port('power', 'usb-c', 'front', 11.2, 1.3, 7.3), port('screen 1', 'micro-hdmi', 'front', 25.8, 1.5, 6.5), port('screen 2', 'micro-hdmi', 'front', 39.2, 1.5, 6.5),
            port('network', 'ethernet', 'right', 10.2, 2.5, 18.5), port('usb 3', 'usb-a twice', 'right', 29.1, 2.8, 14.5), port('usb 2', 'usb-a twice', 'right', 47, 2.8, 14.5),
            port('card', 'card', 'left', 28, 2.5, 12, -2.4),
        ],
    },
    'Raspberry Pi Pico': {
        memory: true, size: [51, 21, 1], under: 0.5, watts: 0.5,
        holes: { diameter: 2.1, screw: 'M2', at: [[2, 4.8], [2, 16.2], [49, 4.8], [49, 16.2]] },
        blocks: [['chip', 22, 7, 7, 7, 1]],
        ports: [port('usb', 'micro-usb', 'left', 10.5, 1.3, 4.5)],
    },
    'Arduino Uno': {
        memory: true, size: [68.6, 53.4, 1.6], under: 2.5, watts: 0.5,
        holes: { diameter: 3.2, screw: 'M3', at: [[14, 2.5], [15.3, 50.7], [66.1, 7.6], [66.1, 35.5]] },
        blocks: [['pins, back', 18.5, 49.5, 46, 2.5, 8.5], ['pins, front', 27.5, 1.2, 36, 2.5, 8.5], ['chip', 28, 14, 35, 9, 8]],
        ports: [port('usb', 'usb-b', 'left', 38.1, 6.2, 10), port('power', 'barrel', 'left', 7.6, 1.8, 12)],
    },
    // Made by many, with 30 or 38 pins; this is the one of 30 with a hole in each corner.
    'ESP32 dev kit': {
        memory: true, size: [51.5, 28.3, 1.6], under: 9, watts: 0.8,
        holes: { diameter: 3, screw: 'M2.5', at: [[2.5, 2.5], [49, 2.5], [2.5, 25.8], [49, 25.8]] },
        blocks: [['radio', 26, 5.1, 25.5, 18, 3.2]],
        ports: [port('usb', 'micro-usb', 'left', 14.15, 1, 5)],
    },
};

/** A board by its name, however it is written: 'pi 4', 'Pico', 'uno', 'esp32'. */
export function boardNamed(name) {
    const words = (s) => s.toLowerCase().match(/[a-z]+|\d+/g) || [], want = words(name), all = Object.keys(BOARDS);
    const found = all.filter((k) => { const have = words(k); return want.length && want.every((w) => have.includes(w)); });
    // 'pi' alone is any of them, and is not guessed.
    if (found.length !== 1) throw new RangeError(`enclosure: ${found.length ? `'${name}' may be ${found.join(' or ')}` : `'${name}' is not a board that is known: ${all.join(', ')}; or give its size, holes and ports in mm`}`);
    return { board: found[0], ...BOARDS[found[0]] };
}
