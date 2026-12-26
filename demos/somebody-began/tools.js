// tools.js — what lies beside the book: three chalks, a brush in thin ink, a rubber. Each has two ways of being held, and that is all there is to choose.
export const PALETTE = ['black', 'sepia', 'indigo', 'white', 'burntSienna', 'vermilion'];

// `point` and `side` are lib/paint's numbers for a stroke; `shown` is the unlaid end of the line, as wide and as dark as the stroke will be.
export const TOOLS = {
    black: { name: 'Black', key: '1', paint: { black: 1.25 }, shown: '#2b2a2c', point: { medium: 'pencil', grade: 0.9, size: 3.4, point: 0.9 }, side: { medium: 'charcoal', brush: 'stick', size: 26, grit: 1.2, load: 0.35, packs: 0.08, hides: 0.4 } },
    red: { name: 'Red', key: '2', paint: { burntSienna: 0.8, vermilion: 0.5 }, shown: '#94463a', point: { medium: 'pastel', brush: 'stick', size: 5, point: 0.9, grit: 1 }, side: { medium: 'pastel', brush: 'stick', size: 28, grit: 1.2, load: 0.45, packs: 0.08, hides: 0.45 } },
    white: { name: 'White', key: '3', paint: { white: 1.3 }, shown: '#f3f1ea', point: { medium: 'pastel', brush: 'stick', size: 5, point: 0.9, grit: 1 }, side: { medium: 'pastel', brush: 'stick', size: 30, grit: 1.2, load: 0.5, packs: 0.08, hides: 0.5 } },
    brush: { name: 'Thin ink', key: '4', paint: { sepia: 0.085, indigo: 0.06 }, shown: '#5d5a5a', wet: true, point: { medium: 'watercolour', brush: 'round', size: 30, point: 1 }, side: { medium: 'watercolour', brush: 'mop', size: 84, point: 0.6 } },
    rubber: { name: 'Rubber', key: '5', paint: {}, shown: null, point: { medium: 'eraser', size: 13 }, side: { medium: 'eraser', size: 40, pick: 1.4 } },
};
export const WAYS = { black: ['on its point', 'on its side'], red: ['on its point', 'on its side'], white: ['on its point', 'on its side'], brush: ['the round one', 'the wide one'], rubber: ['its corner', 'its face'] };

const grain = '<path d="M46 25h170M52 31h164" stroke="#000" stroke-opacity=".16" fill="none"/>';
/** The things themselves, points to the left, in a box 230 by 56. */
export const DRAWN = {
    black: `<path d="M8 28 34 19v18z" fill="#c9a87a"/><path d="M8 28l9-3.1v6.2z" fill="#242326"/><path d="M34 18.5q3 3 0 6.300 3 3.200 0 6.400 3 3.200 0 6.300H226V18.500z" fill="#2f3b39"/><path d="M34 24.800H226v6.400H34z" fill="#465652"/><path d="M34 31.200H226v6.300H34z" fill="#212b29"/><path d="M196 18.500h5v19h-5z" fill="#b89a5a"/>`,
    red: `<path d="M9 22q-3 6 1 13l34 3V18z" fill="#a34a3b"/><path d="M10 30q-1 3 0 5l34 3V31z" fill="#843629"/><path d="M44 17h150v22H44z" fill="#b5553f"/><path d="M44 31h150v8H44z" fill="#8f3d2d"/><path d="M92 15.500h84v25H92z" fill="#d8d0bd"/><path d="M92 31h84v9.500H92z" fill="#b9b09b"/>`,
    white: `<path d="M12 20q-5 8 0 17l30 2V17z" fill="#f4f2ec"/><path d="M11 31q0 4 1 6l30 2v-8z" fill="#cfccc4"/><path d="M42 16.500h112v23H42z" fill="#f7f5ef"/><path d="M42 31h112v8.500H42z" fill="#d3d0c8"/>${grain.replace('M46 25h170M52 31h164', 'M48 22h30M66 27h52M54 35h40')}`,
    brush: `<path d="M6 30q14-13 40-11l8 1v16l-8 1Q22 39 6 30z" fill="#4b3a2c"/><path d="M6 30q18-4 48-3v9l-8 1Q22 39 6 30z" fill="#33271e"/><path d="M54 19h38l4 2v14l-4 2H54z" fill="#b9bcb8"/><path d="M54 30h42v5l-4 2H54z" fill="#868a87"/><path d="M96 21q38-5 130 5v4q-92 10-130 5z" fill="#7b3f2c"/><path d="M96 29q60 5 130-1v2q-92 10-130 5z" fill="#5a2c1e"/>`,
    rubber: `<path d="M30 11h66l8 6v28l-8 3H32q-10-3-9-16t7-21z" fill="#c9c3b8"/><path d="M24 34q1 11 8 14h64l8-3V34z" fill="#a39c90"/><path d="M28 14q-7 10-5 26 5-3 6-13t5-15z" fill="#8c867c"/>`,
};
