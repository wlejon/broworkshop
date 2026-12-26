// What the page says: one line for each tool, and how a number is written.

/** What to do with a tool, shown while nothing else is being said. */
export const HELP = {
    select:    'Click a shape',
    move:      'Drag a shape, or one of its arrows',
    rotate:    'Click a shape, then drag a ring',
    scale:     'Click a shape, then drag a handle',
    pushpull:  'Drag a face in or out',
    line:      'Click from point to point; come back to one to fill the shape',
    rectangle: 'Click two corners',
    circle:    'Click the middle, then the edge',
    arc:       'Click the start, the end, then how far it bends',
    offset:    'Click a face, then how far in or out',
    followme:  'Choose a line, then click the face to sweep along it',
    erase:     'Click a face to remove it',
    tape:      'Click two points',
};

/** The key that takes each tool. */
export const KEYS = {
    ' ': 'select', m: 'move', q: 'rotate', s: 'scale', p: 'pushpull', l: 'line', r: 'rectangle',
    c: 'circle', a: 'arc', f: 'offset', w: 'followme', e: 'erase', t: 'tape',
};

/** A length for reading: at most two decimals. */
export const num = (v) => String(+v.toFixed(2) + 0);

/** How far something went, by the ways it went: "x 1.5, z -2". */
export function by(delta) {
    const parts = delta.map((v, i) => [num(v), 'xyz'[i]]).filter(([v]) => v !== '0').map(([v, a]) => `${a} ${v}`);
    return parts.join(', ') || '0';
}
