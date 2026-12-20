// draughts.js — what a drink can do to who drinks it, for a while (the role
// `drunk`, roles.js; self.js, where one is of another size and goes otherwise).

/** Each: what it is, in words; s it lasts if nothing is said; and what it does: `size` times as big, `pace` times as fast, `leap` times as hard a jump, `flies`. */
export const DRAUGHTS = {
    flight: { says: 'you can fly', lasts: 60, flies: true },
    haste: { says: 'you run like the wind', lasts: 45, pace: 3.2 },
    giant: { says: 'you grow as tall as a tower', lasts: 60, size: 6 },
    tiny: { says: 'you shrink to the size of a mouse', lasts: 60, size: 0.11 },
    leaping: { says: 'you leap over houses', lasts: 60, leap: 2.9 },
};

/** What all in `drunk`, { gives: s left }, come to together: { size, pace, leap, flies }. */
export function comesTo(drunk) {
    const all = { size: 1, pace: 1, leap: 1, flies: false };
    for (const gives of Object.keys(drunk)) { const { size = 1, pace = 1, leap = 1, flies = false } = DRAUGHTS[gives]; all.size *= size; all.pace *= pace; all.leap *= leap; all.flies ||= flies; }
    return all;
}

/** `gives` is drunk: `drunk` with it, for `lasts` s more. One that makes of another size takes the place of one that did. */
export function drunkToo(drunk, gives, lasts = DRAUGHTS[gives].lasts) {
    const left = Object.entries(drunk).filter(([k]) => k !== gives && !(DRAUGHTS[k].size && DRAUGHTS[gives].size));
    return { ...Object.fromEntries(left), [gives]: lasts };
}

/** `drunk` dt s on: what is over is gone. */
export const wornOff = (drunk, dt) => Object.fromEntries(Object.entries(drunk).map(([k, s]) => [k, s - dt]).filter(([, s]) => s > 0));
