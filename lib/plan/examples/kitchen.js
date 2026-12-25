// A kitchen taken out and built anew, by a few trades of whom each has other work too.

export const problem = {
    kind: 'project', name: 'A new kitchen', start: '2026-03-02', deadline: '2026-04-17',
    calendar: { days: 'mon-fri', hours: [['7:30', '12:00'], ['12:30', '16:00']], holidays: [['2026-04-02', '2026-04-06']] },
    resources: [
        { id: 'builder', name: 'Builders', capacity: 2, rate: 420 },
        { id: 'vera', name: 'Vera', skills: ['electrics'], rate: 480, off: [['2026-03-09', '2026-03-11']] },
        { id: 'pavel', name: 'Pavel', skills: ['plumbing', 'tiling'], rate: 460 },
        { id: 'tom', name: 'Tom', skills: ['tiling', 'painting'], rate: 400 },
        { id: 'joiner', name: 'Joiner', rate: 500, off: ['2026-03-27'] },
    ],
    tasks: [
        { id: 'order', name: 'Order the units', duration: '1d', group: 'Before', cost: 9800 },
        { id: 'delivery', name: 'Units are made and delivered', guess: ['15d', '18d', '28d'], after: 'order', group: 'Before' },
        { id: 'strip', name: 'Take the old kitchen out', duration: '2d', needs: { builder: 2 }, group: 'Shell', cost: 350 },
        { id: 'wall', name: 'Open the wall, set the beam', guess: ['2d', '3d', '6d'], after: 'strip', needs: { builder: 2 }, group: 'Shell', cost: 1400 },
        { id: 'pipes', name: 'First pipes', guess: ['1d', '2d', '4d'], after: 'strip', needs: 'plumbing', group: 'Services', cost: 600 },
        { id: 'wires', name: 'First wires', guess: ['2d', '3d', '4d'], after: 'wall:SS+1d', needs: 'electrics', group: 'Services', cost: 700 },
        { id: 'inspect', name: 'Inspection', duration: '2h', after: ['pipes', 'wires'], group: 'Services', cost: 180 },
        { id: 'plaster', name: 'Plaster', guess: ['2d', '3d', '4d'], after: ['wall', 'inspect'], needs: { builder: 1 }, group: 'Surfaces', cost: 500 },
        { id: 'floor', name: 'Floor tiles', guess: ['2d', '3d', '4d'], after: 'plaster+3ed', needs: 'tiling', group: 'Surfaces', cost: 1300 },
        { id: 'paint', name: 'Paint', duration: '2d', after: ['plaster+5ed', 'floor'], needs: 'painting', group: 'Surfaces', cost: 220 },
        { id: 'units', name: 'Set the units', guess: ['2d', '3d', '5d'], after: ['delivery', 'floor+1ed', 'paint'], needs: 'joiner', group: 'Fitting' },
        { id: 'top', name: 'Worktop measured, cut and set', guess: ['5d', '6d', '9d'], after: 'units', group: 'Fitting', cost: 2100 },
        { id: 'splash', name: 'Tiles behind the worktop', duration: '1d', after: 'top', needs: 'tiling', group: 'Fitting', cost: 260 },
        { id: 'taps', name: 'Sink, taps and dishwasher', duration: '1d', after: 'top', needs: 'plumbing', group: 'Fitting', cost: 640 },
        { id: 'lights', name: 'Lights, sockets and hob', duration: '1d', after: ['units', 'paint'], needs: 'electrics', group: 'Fitting', cost: 900 },
        { id: 'done', name: 'Handed over', milestone: true, after: ['splash', 'taps', 'lights'], group: 'Fitting' },
    ],
    risks: [{ name: 'Rot under the old floor', chance: 0.2, adds: { strip: '3d' } }, { name: 'A unit comes damaged', chance: 0.15, adds: { units: '4d' } }],
};

/** How it stood on a Wednesday two weeks in. */
export const state = {
    now: '2026-03-11T16:00',
    done: {
        order: { started: '2026-03-02T07:30', finished: '2026-03-02T16:00', cost: 9800 }, delivery: { started: '2026-03-03T07:30', left: '13d' }, strip: { started: '2026-03-02T07:30', finished: '2026-03-04T16:00', cost: 2870 },
        wall: { started: '2026-03-05T07:30', done: 0.8, cost: 5200 }, pipes: { started: '2026-03-05T07:30', finished: '2026-03-06T16:00', cost: 1500 },
    },
};
