// kinds.js — things ready to be put in the valley by a word: each a maker of
// the kit's with what it is given, and what the thing then does (world/roles.js).
// moduleOf() writes such a thing as the module it is, so that it is tried,
// copied, changed and undone as one written by hand.

const beast = (name, is, does = {}) => ({ name, make: 'beast', is, does: { grazes: {}, ...does } });
const ridden = (speed, run, more = {}) => ({ drives: { how: 'walk', speed, run, ...more } });
const figure = (name, is, does = { wanders: { range: 8 } }) => ({ name, make: 'figure', is: { high: 1.75, ...is }, does: { ...does, drives: { how: 'walk', speed: 1.6, run: 5 } } });
const bird = (name, is, does) => ({ name, make: 'bird', is, does: { ...does, drives: { how: 'fly', speed: 7, run: 14 } } });
const build = (name, make, is = {}, does = {}) => ({ name, make, is, does });
const potion = (name, gives, glow) => build(name, 'magic', { kind: 'potion', glow }, { carried: {}, drunk: { gives } });
const motor = (speed, run) => ({ drives: { how: 'roll', speed, run, seat: 'driver' } });

const BROWN = [0.42, 0.26, 0.15], DARK = [0.08, 0.06, 0.05], CREAM = [0.85, 0.78, 0.66];
/** A horse's proportions and colours, which its skin (worn.js) has too. */
export const HORSE = { high: 1.6, long: 1.75, leg: 0.55, stout: 1.05, feet: 'hooves', hair: 0.012, neck: { long: 0.75, up: 0.62 }, head: { long: 0.58, wide: 0.92, muzzle: 0.72 }, ears: { long: 0.15, point: 0.8, out: 0.12 }, tail: { long: 0.8, thick: 0.11, up: -0.85, bushy: 1 }, tint: BROWN, colors: { mane: DARK, tail: DARK, legs: [0.14, 0.09, 0.07], muzzle: [0.16, 0.11, 0.09], feet: [0.12, 0.1, 0.09] } };
/** A stag's and a hind's, which theirs have. */
export const STAG = { high: 1.3, long: 1.5, leg: 0.58, stout: 1, feet: 'hooves', hair: 0.025, neck: { long: 0.6, up: 0.7 }, head: { long: 0.38, muzzle: 0.75 }, ears: { long: 0.18, point: 0.6, out: 0.6 }, horns: { long: 0.75, thick: 0.03, out: 0.5, back: 0.3 }, tail: { long: 0.15, up: -0.8 }, tint: [0.45, 0.28, 0.16], colors: { belly: [0.5, 0.36, 0.24] } };
export const HIND = { ...STAG, high: 1.12, long: 1.3, stout: 0.92, hair: 0.015, neck: { long: 0.52, up: 0.75 }, head: { long: 0.33, muzzle: 0.75 }, horns: undefined };
const PERSON = { head: { size: 0.145 }, colors: { hair: [0.24, 0.15, 0.08] }, hair: { long: 0.2 }, tint: [0.8, 0.6, 0.47] };

/** The kinds: { name, make: the kit's maker, is: what it is given, does }. */
export const KINDS = {
    horse: beast('the horse', { ...HORSE, skin: 'horse' },ridden(1.8, 9, { seat: 'back' })),
    'winged horse': beast('the winged horse', { ...HORSE, mane: { long: 0.4 },tint: [0.88, 0.87, 0.84], colors: { mane: CREAM, tail: CREAM }, wings: { kind: 'feathers', tint: [0.9, 0.89, 0.86] } }, { drives: { how: 'fly', speed: 9, run: 18, seat: 'back' } }),
    unicorn: beast('the unicorn', { ...HORSE, mane: { long: 0.45 },tint: [0.9, 0.89, 0.87], colors: { mane: CREAM, tail: CREAM, horns: [0.95, 0.85, 0.55] }, horns: { long: 0.5, thick: 0.03, out: 0, back: -0.3 } }, ridden(1.8, 10, { seat: 'back' })),
    donkey: beast('the donkey', { ...HORSE, mane: { long: 0.09 },high: 1.15, long: 1.3, neck: { long: 0.45, up: 0.5 }, head: { long: 0.46, muzzle: 0.65 }, ears: { long: 0.3, point: 0.7, out: 0.25 }, tail: { long: 0.5, thick: 0.04, up: -0.9 }, hair: 0.03, tint: [0.42, 0.39, 0.36], colors: { muzzle: CREAM, belly: CREAM } }, ridden(1.5, 5, { seat: 'back' })),
    cow: beast('the cow', { high: 1.4, long: 1.9, leg: 0.46, stout: 1.3, feet: 'hooves', hair: 0.015, neck: { long: 0.5, up: 0.2 }, head: { long: 0.5, wide: 1.15, muzzle: 0.55 }, ears: { long: 0.2, out: 0.95, point: 0.3 }, horns: { long: 0.22, thick: 0.035, out: 0.8, back: -0.1 }, tail: { long: 0.9, thick: 0.04, up: -0.95 }, tint: [0.45, 0.24, 0.13], colors: { face: CREAM, belly: CREAM } }, ridden(1.2, 5, { seat: 'back' })),
    sheep: beast('the sheep', { high: 0.72, long: 1.05, leg: 0.42, stout: 1.35, feet: 'hooves', hair: 0.09, neck: { long: 0.22, up: 0.45 }, head: { long: 0.26, muzzle: 0.5 }, ears: { long: 0.12, out: 0.95, point: 0.4 }, tail: { long: 0.15, up: -0.9 }, tint: [0.86, 0.83, 0.76], colors: { face: [0.16, 0.13, 0.12], legs: [0.16, 0.13, 0.12], ears: [0.16, 0.13, 0.12] } }, ridden(1, 4)),
    goat: beast('the goat', { high: 0.75, leg: 0.52, stout: 1.1, feet: 'hooves', hair: 0.05, neck: { long: 0.28, up: 0.7 }, head: { long: 0.25, muzzle: 0.55 }, ears: { long: 0.12, out: 0.9, point: 0.6 }, horns: { long: 0.3, back: 0.7, out: 0.2 }, tail: { long: 0.12, up: 0.6 }, tint: [0.8, 0.77, 0.72], colors: { face: [0.4, 0.33, 0.28], legs: [0.45, 0.39, 0.34] } }, ridden(1.2, 6)),
    pig: beast('the pig', { high: 0.75, long: 1.25, leg: 0.34, stout: 1.5, feet: 'hooves', hair: 0.006, neck: { long: 0.16, up: 0.12 }, head: { long: 0.34, wide: 1.15, muzzle: 0.8 }, ears: { long: 0.15, out: 0.5, point: 0.7 }, tail: { long: 0.2, thick: 0.02, up: 0.4 }, tint: [0.86, 0.6, 0.54] }, ridden(1, 5)),
    boar: beast('the wild boar', { high: 0.85, long: 1.35, leg: 0.4, stout: 1.35, feet: 'hooves', hair: 0.07, neck: { long: 0.2, up: 0.2 }, head: { long: 0.42, muzzle: 0.9 }, ears: { long: 0.12, point: 0.8 }, tusks: { long: 0.13, thick: 0.014, up: 0.8 }, tail: { long: 0.25, thick: 0.025, up: -0.6 }, tint: [0.2, 0.15, 0.11] }, ridden(1.3, 8)),
    dog: beast('the dog', { high: 0.55, long: 0.68, leg: 0.52, stout: 1, hair: 0.04, neck: { long: 0.17, up: 0.6 }, head: { long: 0.23, muzzle: 0.6 }, ears: { long: 0.1, out: 0.6, point: 0.3 }, tail: { long: 0.32, up: 0.5, bushy: 0.5 }, tint: [0.55, 0.38, 0.2], colors: { belly: CREAM, muzzle: [0.24, 0.16, 0.1] } }, { grazes: undefined, follows: {}, ...ridden(1.4, 9) }),
    wolf: beast('the wolf', { high: 0.8, long: 1, leg: 0.54, stout: 0.95, hair: 0.06, neck: { long: 0.26, up: 0.35 }, head: { long: 0.3, muzzle: 0.75 }, ears: { long: 0.12, point: 0.9 }, tail: { long: 0.42, up: -0.6, bushy: 0.9 }, eyes: { color: [0.8, 0.62, 0.2] }, tint: [0.36, 0.34, 0.32], colors: { belly: [0.7, 0.66, 0.6], legs: [0.6, 0.55, 0.48], muzzle: [0.6, 0.55, 0.48] } }, { grazes: undefined, wanders: { range: 40, speed: 1.6 }, ...ridden(1.6, 11) }),
    fox: beast('the fox', { high: 0.38, long: 0.5, leg: 0.48, stout: 0.9, hair: 0.04, neck: { long: 0.13, up: 0.4 }, head: { long: 0.18, muzzle: 0.9 }, ears: { long: 0.1, point: 0.9 }, tail: { long: 0.4, up: -0.3, bushy: 1 }, tint: [0.68, 0.36, 0.15], colors: { belly: CREAM, throat: CREAM, legs: DARK, tailTip: CREAM } }, { grazes: undefined, wanders: { range: 30, speed: 1.4 }, ...ridden(1.5, 10) }),
    cat: beast('the cat', { high: 0.27, long: 0.38, leg: 0.5, stout: 0.95, hair: 0.015, neck: { long: 0.08, up: 0.55 }, head: { long: 0.1, muzzle: 0.1 }, ears: { long: 0.05, point: 0.8 }, tail: { long: 0.32, up: 0.6 }, eyes: { color: [0.55, 0.7, 0.25] }, tint: [0.36, 0.3, 0.24], bands: { tint: [0.14, 0.11, 0.09], size: 0.03 } }, { grazes: undefined, wanders: { range: 12, speed: 0.9 }, ...ridden(1.2, 8) }),
    lion: beast('the lion', { high: 1.15, long: 1.7, leg: 0.5, stout: 1.1, hair: 0.015, neck: { long: 0.4, up: 0.4 }, head: { long: 0.42, wide: 1.2, muzzle: 0.24 }, ears: { long: 0.1, out: 0.5 }, tail: { long: 0.95, thick: 0.05, up: -0.4 }, mane: { long: 0.3, full: 1 }, eyes: { color: [0.75, 0.55, 0.2] }, tint: [0.72, 0.54, 0.32], colors: { mane: [0.36, 0.2, 0.1], belly: CREAM, tailTip: [0.2, 0.12, 0.08] } }, { grazes: undefined, wanders: { range: 30, speed: 1.3 }, ...ridden(1.6, 13, { seat: 'back' }) }),
    bear: beast('the bear', { high: 1.15, long: 1.7, leg: 0.42, stout: 1.5, hair: 0.09, neck: { long: 0.3, up: 0.2 }, head: { long: 0.42, wide: 1.2, muzzle: 0.55 }, ears: { long: 0.1, out: 0.6 }, tail: { long: 0.08 }, tint: [0.25, 0.16, 0.1], colors: { muzzle: [0.5, 0.37, 0.25] } }, ridden(1.4, 10, { seat: 'back' })),
    rabbit: beast('the rabbit', { high: 0.2, long: 0.3, leg: 0.42, stout: 1.2, hair: 0.02, neck: { long: 0.05, up: 0.5 }, head: { long: 0.1, muzzle: 0.4 }, ears: { long: 0.1, point: 0.4 }, tail: { long: 0.04, up: 0.6, bushy: 1 }, tint: [0.5, 0.41, 0.31], colors: { belly: CREAM, tail: CREAM } }, ridden(0.9, 7)),
    mouse: beast('the mouse', { high: 0.06, long: 0.09, leg: 0.35, stout: 1.3, hair: 0.007, neck: { long: 0.012, up: 0.3 }, head: { long: 0.036, muzzle: 0.85 }, ears: { long: 0.02, wide: 1.2, point: 0, out: 0.4 }, tail: { long: 0.09, thick: 0.003, up: -0.2 }, tint: [0.42, 0.34, 0.27], colors: { belly: CREAM, tail: [0.65, 0.5, 0.45], ears: [0.65, 0.48, 0.42] } }, { grazes: undefined, wanders: { range: 5, speed: 0.4 }, ...ridden(0.6, 2.5) }),
    squirrel: beast('the squirrel', { high: 0.13, long: 0.2, leg: 0.4, stout: 1.1, hair: 0.015, neck: { long: 0.03, up: 0.5 }, head: { long: 0.06, muzzle: 0.5 }, ears: { long: 0.035, point: 0.9 }, tail: { long: 0.2, up: 0.8, bushy: 1 }, tint: [0.6, 0.3, 0.14], colors: { belly: CREAM } }, { grazes: undefined, wanders: { range: 12, speed: 0.9 }, ...ridden(1, 5) }),
    stag: beast('the stag', { ...STAG, skin: 'stag' }, ridden(1.5, 12, { seat: 'back' })),
    deer: beast('the hind', { ...HIND, skin: 'hind' }, ridden(1.4, 12, { seat: 'back' })),
    crocodile: beast('the crocodile', { scaled: true, high: 0.5, long: 1.9, leg: 0.45, stout: 1.3, neck: { long: 0.3, up: 0 }, head: { long: 0.7, muzzle: 1 }, tail: { long: 1.9, thick: 0.16, up: -0.15 }, tint: [0.28, 0.32, 0.18] }, { grazes: undefined, wanders: { range: 12, speed: 0.6 }, ...ridden(0.9, 4, { seat: 'back' }) }),
    elephant: beast('the elephant', { high: 2.9, long: 3.2, leg: 0.5, stout: 1.35, hair: 0.005, neck: { long: 0.5, up: 0.3 }, head: { long: 1, wide: 1.2, muzzle: 0.5 }, ears: { long: 1.15, wide: 1.3, out: 0.8, hang: 1 }, trunk: {}, tusks: { long: 0.9 }, tail: { long: 1.1, thick: 0.06, up: -0.95 }, tint: [0.4, 0.38, 0.36] }, ridden(1.6, 6, { seat: 'back' })),
    mammoth: beast('the mammoth', { high: 3.2, long: 3.3, leg: 0.46, stout: 1.4, hair: 0.16, neck: { long: 0.5, up: 0.45 }, head: { long: 1.05, wide: 1.2, muzzle: 0.5 }, ears: { long: 0.6, out: 0.9, hang: 1 }, trunk: {}, tusks: { long: 2.3, thick: 0.1 }, tail: { long: 0.8, thick: 0.08, up: -0.95 }, tint: [0.24, 0.14, 0.08] }, ridden(1.6, 6, { seat: 'back' })),
    dragon: { name: 'the dragon', make: 'beast', is: { scaled: true, high: 1.8, long: 2.8, leg: 0.42, wings: {}, tint: [0.32, 0.1, 0.08] }, does: { wanders: { range: 25, speed: 1.4 }, drives: { how: 'fly', speed: 12, run: 24, seat: 'back' } } },
    villager: figure('the villager', { ...PERSON, wears: { coat: [0.32, 0.4, 0.28], trousers: [0.3, 0.24, 0.18], boots: [0.16, 0.11, 0.08], belt: DARK } }),
    farmer: figure('the farmer', { ...PERSON, high: 1.72, stout: 1.18, beard: { long: 0.12 }, colors: { hair: [0.42, 0.25, 0.12] }, tint: [0.72, 0.5, 0.37], hat: { kind: 'straw' }, wears: { coat: [0.5, 0.43, 0.3], trousers: [0.22, 0.25, 0.32], boots: [0.2, 0.13, 0.08], belt: [0.3, 0.18, 0.1] } }),
    woman: figure('the woman', { ...PERSON, high: 1.66, broad: 0.9, shape: 1, hair: { long: 0.65 }, colors: { hair: [0.32, 0.17, 0.08] }, wears: { robe: [0.24, 0.32, 0.45], boots: [0.16, 0.11, 0.08], belt: [0.5, 0.36, 0.2] } }),
    child: figure('the child', { ...PERSON, high: 1.15, leg: 0.44, broad: 0.92, shape: 0.3, head: { size: 0.19, jaw: 0.05, brow: 0 }, nose: { long: 0.02, thick: 0.85 }, eyes: { size: 1.25 }, colors: { hair: [0.5, 0.3, 0.13] }, hat: { kind: 'woolly' }, wears: { coat: [0.6, 0.2, 0.16], trousers: [0.25, 0.27, 0.35], boots: [0.18, 0.12, 0.08] } }),
    knight: figure('the knight', { ...PERSON, high: 1.82, broad: 1.12, stout: 1.1, hat: { kind: 'helm' }, wears: { coat: [0.5, 0.52, 0.55], trousers: [0.33, 0.34, 0.37], boots: [0.36, 0.37, 0.4], gloves: [0.42, 0.43, 0.46], belt: [0.2, 0.12, 0.07], cloak: [0.12, 0.2, 0.42] } }),
    king: figure('the king', { ...PERSON, stout: 1.25, beard: { long: 0.4 }, colors: { hair: [0.5, 0.47, 0.43], beard: [0.5, 0.47, 0.43] }, hat: { kind: 'crown' }, wears: { robe: [0.45, 0.06, 0.08], trim: [0.85, 0.65, 0.25], gloves: CREAM, boots: [0.2, 0.12, 0.07], belt: [0.8, 0.6, 0.2], cloak: [0.3, 0.03, 0.08] } }),
    wizard: figure('the wizard', { ...PERSON, stoop: 0.15, hair: { long: 0.8 }, beard: { long: 0.8 }, colors: { hair: [0.82, 0.81, 0.78], beard: [0.82, 0.81, 0.78] }, hat: { kind: 'pointed' }, wears: { robe: [0.16, 0.18, 0.38], trim: [0.65, 0.5, 0.2], boots: [0.16, 0.11, 0.08], belt: [0.5, 0.4, 0.2] } }),
    queen: figure('the queen', { ...PERSON, high: 1.68, broad: 0.88, shape: 1, hair: { long: 0.9 }, colors: { hair: [0.35, 0.18, 0.08] }, hat: { kind: 'crown' }, wears: { robe: [0.36, 0.12, 0.4], trim: [0.85, 0.65, 0.25], gloves: CREAM, boots: [0.2, 0.12, 0.07], belt: [0.8, 0.6, 0.2], cloak: [0.8, 0.76, 0.68] } }),
    witch: figure('the witch', { ...PERSON, high: 1.6, broad: 0.85, shape: 0.7, stoop: 0.35, head: { size: 0.145, jaw: 0.35, brow: 0.35 }, nose: { long: 0.35 }, hair: { long: 0.8 }, colors: { hair: [0.35, 0.34, 0.33] }, tint: [0.66, 0.6, 0.45], hat: { kind: 'pointed', tint: [0.1, 0.09, 0.12], trim: [0.35, 0.2, 0.4] }, wears: { robe: [0.1, 0.09, 0.12], boots: [0.1, 0.08, 0.07], belt: [0.35, 0.2, 0.4] } }),
    goblin: figure('the goblin', { high: 1.05, stout: 0.85, leg: 0.4, arms: 1.3, stoop: 0.4, hands: 1.4, feet: 1.4, head: { size: 0.28, wide: 1.2 }, nose: { long: 0.5 }, ears: { long: 0.9, point: 1, out: 0.9 }, tint: [0.36, 0.45, 0.2], eyes: { color: [0.8, 0.65, 0.1] }, wears: { trousers: [0.28, 0.2, 0.12] } }),
    troll: figure('the troll', { high: 2.9, stout: 1.6, leg: 0.36, broad: 1.4, arms: 1.35, stoop: 0.45, hands: 1.5, feet: 1.4, head: { size: 0.19, jaw: 0.8, brow: 0.9 }, nose: { long: 0.45, thick: 1.8 }, ears: { long: 0.5, out: 0.6 }, tusks: { long: 0.09 }, fur: 0.02, tint: [0.36, 0.38, 0.32], wears: { trousers: [0.22, 0.17, 0.12] } }),
    giant: figure('the giant', { ...PERSON, high: 6.5, stout: 1.3, broad: 1.25, beard: { long: 0.5 }, wears: { coat: [0.35, 0.26, 0.17], trousers: [0.24, 0.22, 0.2], boots: [0.14, 0.1, 0.08] } }),
    crow: bird('the crow', { span: 0.95, wings: { wide: 0.4, fingers: 0.8 }, beak: { long: 0.17, thick: 1.3, hook: 0.2 }, tint: [0.1, 0.1, 0.12], colors: { beak: [0.1, 0.1, 0.1], legs: [0.1, 0.1, 0.1] } }, { circles: { wide: 18, up: 14, speed: 9 } }),
    gull: bird('the gull', { span: 1.35, wings: { wide: 0.26 }, tint: [0.62, 0.64, 0.67], colors: { head: [0.94, 0.94, 0.93], belly: [0.94, 0.94, 0.93], tail: [0.94, 0.94, 0.93], tips: DARK, beak: [0.9, 0.7, 0.15], legs: [0.85, 0.6, 0.5] } }, { circles: { wide: 30, up: 18, speed: 9 } }),
    eagle: bird('the eagle', { span: 2.1, wings: { wide: 0.45, fingers: 1 }, stands: 0.8, beak: { long: 0.13, thick: 1.5, hook: 1 }, tail: { up: 0.35, wide: 0.6 }, tint: [0.27, 0.17, 0.1], colors: { head: [0.55, 0.38, 0.2], beak: [0.8, 0.62, 0.15], legs: [0.85, 0.66, 0.15] } }, { circles: { wide: 45, up: 35, speed: 12 } }),
    owl: bird('the owl', { span: 1.05, long: 0.42, stout: 1.5, legs: 0.16, stands: 1.1, head: 1.35, owlish: true, wings: { wide: 0.42, fingers: 0.4 }, tail: { long: 0.22, up: 0.45 }, beak: { long: 0.04, thick: 0.8, hook: 1 }, neck: { long: 0 }, tint: [0.45, 0.33, 0.2], colors: { face: CREAM, belly: [0.75, 0.66, 0.5], eyes: [0.85, 0.55, 0.1] } }, { circles: { wide: 22, up: 10, speed: 7 } }),
    swan: bird('the swan', { span: 2.2, long: 1.4, stout: 1.3, stands: 0.08, head: 0.8, neck: { long: 0.75 }, beak: { long: 0.1, thick: 1.2, flat: 0.5 }, tail: { long: 0.2, up: 0.3 }, tint: [0.94, 0.94, 0.93], colors: { beak: [0.85, 0.4, 0.1], legs: DARK } }, { circles: { wide: 35, up: 12, speed: 11 } }),
    duck: bird('the duck', { span: 0.9, long: 0.58, stout: 1.4, legs: 0.15, stands: 0.12, neck: { long: 0.2 }, beak: { long: 0.12, thick: 1.3, flat: 1 }, tail: { long: 0.22, up: 0.4 }, tint: [0.4, 0.34, 0.28], colors: { head: [0.06, 0.28, 0.16], belly: [0.62, 0.58, 0.52], neck: [0.3, 0.16, 0.1], beak: [0.8, 0.65, 0.15], legs: [0.85, 0.45, 0.1] } }, { wanders: { range: 8, speed: 0.4 } }),
    hen: bird('the hen', { span: 0.7, long: 0.42, stout: 1.6, legs: 0.3, stands: 0.2, head: 0.75, comb: 1, neck: { long: 0.26 }, beak: { long: 0.07 }, tail: { long: 0.36, wide: 0.35, up: 1.05 }, tint: [0.5, 0.25, 0.12], colors: { beak: [0.8, 0.6, 0.2], legs: [0.8, 0.6, 0.2] } }, { wanders: { range: 6, speed: 0.4 } }),
    house: build('the house', 'house', {}, { opens: {} }),
    cottage: build('the cottage', 'house', { wide: 4.6, deep: 3.8, high: 2.2, walls: 'plaster', roof: 'thatch', pitch: 0.95 }, { opens: {} }),
    barn: build('the barn', 'house', { wide: 8, deep: 6, high: 3.2, walls: 'oak', roof: 'thatch', chimney: false, door: { wide: 2, high: 2.6 } }, { opens: {} }),
    tower: build('the tower', 'tower', {}, { opens: {} }),
    ruin: build('the ruined tower', 'tower', { ruin: 0.5 }),
    windmill: build('the windmill', 'mill', {}, { opens: {}, turns: { part: 'sails', rate: -7, about: 'z', wind: true } }),
    watermill: build('the water mill', 'watermill', {}, { opens: {}, turns: { part: 'paddles', rate: -5, about: 'x' } }),
    castle: build('the castle', 'castle', {}, { opens: { near: 8 } }),
    bridge: build('the bridge', 'bridge'),
    cart: build('the cart', 'cart', {}, { drives: { how: 'roll', speed: 1.5, run: 4, seat: 'driver' } }),
    wagon: build('the covered wagon', 'cart', { wheels: 4, hood: true }, { drives: { how: 'roll', speed: 1.5, run: 4, seat: 'driver' } }),
    'hay cart': build('the hay cart', 'cart', { long: 2.8, wheels: 4, wheel: 0.5, sides: 0.5, load: 'hay', lamp: true }, { drives: { how: 'roll', speed: 1.5, run: 4, seat: 'driver' } }),
    haystack: build('the haystack', 'heap', { kind: 'hay', wide: 2.8, high: 2.3 }),
    car: build('the car', 'car', {}, motor(11, 24)),
    'sports car': build('the sports car', 'car', { style: 'sports' }, motor(14, 36)),
    truck: build('the truck', 'car', { style: 'truck', tint: [0.12, 0.3, 0.42] }, motor(10, 22)),
    van: build('the van', 'car', { style: 'van', tint: [0.86, 0.84, 0.76] }, motor(10, 20)),
    jeep: build('the jeep', 'car', { style: 'jeep', tint: [0.28, 0.32, 0.17] }, motor(10, 22)),
    'hot rod': build('the hot rod', 'car', { style: 'sports', bonnet: false, open: true, tint: [0.72, 0.16, 0.03], engine: { cylinders: 8, litres: 6.5, trumpets: true, muffled: 0.08 } }, motor(14, 34)),
    'electric car': build('the electric car', 'car', { tint: [0.62, 0.68, 0.72], engine: { fuel: 'electric' }, gears: 1 }, motor(13, 32)),
    motorbike: build('the motorbike', 'bike', {}, motor(12, 32)),
    chopper: build('the chopper', 'bike', { style: 'chopper' }, motor(11, 26)),
    'racing bike': build('the racing bike', 'bike', { style: 'racer' }, motor(16, 42)),
    bicycle: build('the bicycle', 'bike', { style: 'bicycle' }, motor(5, 10)),
    tractor: build('the tractor', 'tractor', {}, motor(5, 9)),
    'traction engine': build('the traction engine', 'tractor', { kind: 'steam' }, motor(2.2, 4.5)),
    'steam roller': build('the steam roller', 'tractor', { kind: 'roller' }, motor(1.6, 3)),
    digger: build('the digger', 'digger', {}, motor(1.6, 3)),
    crane: build('the crane', 'crane', {}, { drives: { how: 'work', seat: 'driver' } }),
    'fork lift': build('the fork lift', 'forklift', {}, motor(3, 5.5)),
    crate: build('the crate', 'goods', { kind: 'crate' }),
    barrel: build('the barrel', 'goods', { kind: 'barrel' }),
    pallet: build('the pallet of sacks', 'goods', { kind: 'pallet' }),
    cannon: build('the cannon', 'cannon', {}, { drives: { how: 'work', seat: 'driver' } }),
    ballista: build('the ballista', 'ballista', { kind: 'ballista' }, { drives: { how: 'work', seat: 'driver' } }),
    'harpoon gun': build('the harpoon gun', 'ballista', { kind: 'harpoon' }, { drives: { how: 'work', seat: 'driver' } }),
    catapult: build('the catapult', 'catapult', {}, { drives: { how: 'work', seat: 'driver' } }),
    'earth heap': build('the heap of earth', 'heap', { kind: 'lumps', of: 'earth', size: 0.16, wide: 1.3, high: 0.58 }),
    rails: build('the rails', 'rails', {}),
    train: build('the train', 'train', {}, motor(6, 16)),
    carriage: build('the carriage', 'train', { kind: 'carriage' }, { drives: { how: 'roll', speed: 2, run: 5, seat: 'seat 1' } }),
    'coal wagon': build('the coal wagon', 'train', { kind: 'wagon' }),
    plane: build('the plane', 'plane', {}, { drives: { how: 'fly', speed: 18, run: 34, seat: 'pilot' } }),
    jet: build('the jet', 'plane', { style: 'jet' }, { drives: { how: 'fly', speed: 30, run: 62, seat: 'pilot' } }),
    helicopter: build('the helicopter', 'helicopter', {}, { drives: { how: 'fly', speed: 14, run: 30, seat: 'pilot' } }),
    airship: build('the airship', 'airship', {}, { drives: { how: 'fly', speed: 7, run: 14, seat: 'pilot' } }),
    carousel: build('the merry-go-round', 'carousel', {}, { seats: {}, plays: { tune: 'organ' }, turns: { part: 'round', about: 'y', rate: 5 } }),
    'ferris wheel': build('the big wheel', 'ferris', {}, { seats: {}, plays: { tune: 'organ', loud: 0.6 }, turns: { part: 'round', about: 'z', rate: 1.4 } }),
    'swing boat': build('the swing boat', 'swingboat', {}, { seats: {}, plays: { tune: 'organ', loud: 0.6 }, sways: { part: 'boat', about: 'z', far: 1 } }),
    swing: build('the swing', 'swing', {}, { seats: {}, sways: { part: 'swing', about: 'x', far: 0.62, ridden: true } }),
    bench: build('the bench', 'chair', { wide: 1.6, high: 0.95 }, { seats: {} }),
    'rocking chair': build('the rocking chair', 'chair', { rocks: true, tint: [0.42, 0.23, 0.11], cushion: [0.5, 0.12, 0.1] }, { seats: {}, sways: { part: 'rocker', about: 'x', far: 0.15, ridden: true } }),
    clock: build('the tall clock', 'clock', {}, { tells: { strikes: true }, sways: { part: 'pendulum', about: 'z', far: 0.07, rate: 30 } }),
    'street clock': build('the street clock', 'clock', { kind: 'post' }, { tells: {} }),
    'clock tower': build('the clock tower', 'clock', { kind: 'tower' }, { tells: { strikes: true } }),
    table: build('the table', 'table', {}, { seats: {} }),
    feast: build('the feast', 'table', { laid: true, long: 4 }, { seats: {} }),
    tree: build('the oak', 'tree', {}),
    flowers: build('the flowers', 'flowers', { kinds: ['daisy', 'poppy', 'bluebell'] }),
    lantern: build('the lantern', 'lantern', { at: [0, 0] }),
    woodpile: build('the woodpile', 'heap', { kind: 'logs' }),
    ship: build('the ship', 'ship', {}, { drives: { how: 'sail', speed: 3, run: 8, seat: 'helm' } }),
    boat: build('the rowing boat', 'ship', { long: 4.2, masts: 0 }, { drives: { how: 'sail', speed: 1.6, run: 3.5, seat: 'stern' } }),
    balloon: build('the balloon', 'balloon', {}, { drives: { how: 'fly', speed: 4, run: 9, seat: 'basket' } }),
    staff: build("the wizard's staff", 'magic', { kind: 'staff' }, { carried: {}, casts: { spell: 'bolt' } }),
    'fire staff': build('the fire staff', 'magic', { kind: 'staff', tint: [0.2, 0.1, 0.07], glow: [1, 0.45, 0.12] }, { carried: {}, casts: { spell: 'fire' } }),
    'frost staff': build('the frost staff', 'magic', { kind: 'staff', tint: [0.75, 0.78, 0.8], glow: [0.55, 0.85, 1] }, { carried: {}, casts: { spell: 'frost' } }),
    'storm staff': build('the storm staff', 'magic', { kind: 'staff', tint: [0.14, 0.15, 0.2], glow: [0.72, 0.8, 1] }, { carried: {}, casts: { spell: 'lightning' } }),
    wand: build('the wand', 'magic', { kind: 'wand' }, { carried: {}, casts: { spell: 'charm' } }),
    sword: build('the sword', 'magic', { kind: 'sword' }, { carried: {}, casts: { spell: 'lightning' } }),
    'potion of flight': potion('the potion of flight', 'flight', [0.35, 0.75, 1]),
    'potion of haste': potion('the potion of haste', 'haste', [1, 0.75, 0.12]),
    'potion of giants': potion("the giants' potion", 'giant', [1, 0.2, 0.12]),
    'potion of mice': potion('the potion of mice', 'tiny', [0.75, 0.3, 1]),
    'potion of leaping': potion('the potion of leaping', 'leaping', [0.35, 1, 0.3]),
    crystals: build('the crystals', 'magic', { kind: 'crystals' }, { answers: { how: 'lights' } }),
    cauldron: build('the cauldron', 'magic', { kind: 'cauldron' }),
    orb: build('the orb', 'magic', { kind: 'orb' }, { answers: { how: 'lights' } }),
    circle: build('the circle of runes', 'magic', { kind: 'circle' }, { answers: { how: 'lights' } }),
    gong: build('the gong', 'magic', { kind: 'gong' }, { answers: { how: 'swings', sound: 'gong' } }),
    tank: build('the tank', 'tank', {}, motor(4, 10)),
    rocket: build('the rocket', 'rocket', {}, { answers: { how: 'launches' } }),
    jukebox: build('the jukebox', 'jukebox', {}, { plays: { tune: 'band', near: 9 }, turns: { part: 'record', rate: 33 } }),
    stall: build('the market stall', 'stall', { sells: 'fruit' }),
    'hot dog stand': build('the hot dog stand', 'stall', { sells: 'hot dogs', wheels: true }),
    'ice cream stand': build('the ice cream stand', 'stall', { sells: 'ice cream', wheels: true }),
    chess: build('the chess set', 'chess', {}, { seats: {} }),
    'garden chess': build('the garden chess', 'chess', { wide: 6 }),
    robot: build('the robot', 'robot', {}, { drives: { how: 'walk', speed: 1.6, run: 5 }, turns: { part: 'key', about: 'z', rate: 14 } }),
    walker: build('the walking machine', 'walker', {}, { drives: { how: 'walk', speed: 2.2, run: 6, seat: 'driver' } }),
    slide: build('the slide', 'playslide'),
    'helter-skelter': build('the helter-skelter', 'helter'),
    'zip wire': build('the zip wire', 'zipwire'),
    campfire: build('the campfire', 'campfire', {}, { seats: {} }),
    well: build('the wishing well', 'well', {}, { casts: { spell: 'charm', touched: true } }),
    snowman: build('the snowman', 'snowman', {}, { sways: { part: 'arm', far: 0.35, rate: 46, about: 'z', near: 7 } }),
    mushroom: build('the giant mushroom', 'mushroom', {}, { bounces: { high: 4 } }),
    broom: build("the witch's broom", 'broom', {}, { drives: { how: 'fly', speed: 8, run: 22, seat: 'rider' } }),
    'flying saucer': build('the flying saucer', 'saucer', {}, { drives: { how: 'fly', speed: 12, run: 40, seat: 'driver' }, turns: { part: 'rim', rate: 10 } }),
    'go-kart': build('the go-kart', 'kart', {}, motor(6, 16)),
    'music box': build('the music box', 'musicbox', {}, { plays: { tune: 'musicbox', quiet: true }, turns: { part: 'dancer', rate: 14 } }),
    piano: build('the piano', 'piano', {}, { plays: { tune: 'piano', quiet: true } }),
    submarine: build('the submarine', 'submarine', {}, { drives: { how: 'sail', speed: 2.5, run: 6, seat: 'bridge' } }),
    treehouse: build('the treehouse', 'treehouse', {}, { seats: {} }),
    hovercraft: build('the hovercraft', 'hovercraft', {}, motor(6, 15)),
    lighthouse: build('the lighthouse', 'lighthouse', {}, { turns: { part: 'lamp', about: 'y', rate: 5 } }),
    gates: build('the gates', 'gates', {}, { answers: { how: 'opens' } }),
    trampoline: build('the trampoline', 'trampoline', {}, { bounces: { high: 4 } }),
    'flying carpet': build('the flying carpet', 'carpet', {}, { drives: { how: 'fly', speed: 7, run: 20, seat: 'rider' } }),
    portal: build('the portal', 'magic', { kind: 'portal' }, { takes: {} }),
    fountain: build('the fountain', 'fountain', {}),
    target: build('the target', 'magic', { kind: 'target' }, { answers: { how: 'falls' } }),
    chest: build('the treasure chest', 'chest', { load: 'gold', tint: [0.34, 0.2, 0.1] }, { answers: { how: 'opens' } }),
    panel: { name: 'the panel', make: null, is: {}, does: { shows: { what: 'map' } } },
};
for (const k of Object.values(KINDS)) for (const role of Object.keys(k.does)) if (k.does[role] === undefined) delete k.does[role];

// (What belongs in the stream.)
for (const k of ['bridge', 'watermill', 'ship', 'boat', 'submarine']) KINDS[k].wet = true;
// (What goes down a hill, and how far it reaches if nothing is said, m.)
KINDS['zip wire'].down = 30;
/** m from who asks for it that a thing of `kind` is put, at the least. */
export const roomOf = (kind) => ({ 'helter-skelter': 9, 'flying saucer': 7, crane: 14, digger: 7, tank: 7, rocket: 7, submarine: 7, treehouse: 8, fountain: 5, portal: 5, 'fork lift': 5, cannon: 5, ballista: 5, 'harpoon gun': 5, catapult: 6, castle: 22, barn: 12, house: 9, cottage: 8, tower: 10, windmill: 13, watermill: 12, carousel: 10, 'ferris wheel': 14, 'swing boat': 11, 'clock tower': 11, ruin: 10, balloon: 10, dragon: 8, giant: 9, elephant: 8, mammoth: 9, tree: 7, car: 6, 'sports car': 6, truck: 6.5, van: 6.5, jeep: 6, 'traction engine': 7, 'steam roller': 7, tractor: 5, plane: 9, jet: 10, helicopter: 10, airship: 15, 'hot rod': 6, 'electric car': 6, rails: 20, train: 7, carriage: 7, wagon: 5, 'coal wagon': 5, circle: 5 })[kind] ?? 4;

/** The kinds as one looks for them, each in one group (catalogue.js). */
export const GROUPS = {
    Beasts: ['horse', 'winged horse', 'unicorn', 'donkey', 'cow', 'sheep', 'goat', 'pig', 'boar', 'dog', 'cat', 'fox', 'wolf', 'stag', 'deer', 'rabbit', 'mouse', 'squirrel', 'bear', 'lion', 'crocodile', 'elephant', 'mammoth', 'dragon'],
    Birds: ['crow', 'gull', 'eagle', 'owl', 'swan', 'duck', 'hen'],
    People: ['villager', 'woman', 'child', 'farmer', 'knight', 'king', 'queen', 'wizard', 'witch', 'goblin', 'troll', 'giant', 'robot'],
    Buildings: ['house', 'cottage', 'barn', 'tower', 'ruin', 'windmill', 'watermill', 'clock tower', 'castle', 'lighthouse', 'treehouse', 'gates', 'bridge'],
    'Fair and play': ['carousel', 'ferris wheel', 'swing boat', 'helter-skelter', 'stall', 'hot dog stand', 'ice cream stand', 'slide', 'swing', 'zip wire', 'trampoline', 'mushroom', 'chess', 'garden chess', 'jukebox', 'music box', 'piano', 'target'],
    'On wheels': ['car', 'sports car', 'hot rod', 'electric car', 'go-kart', 'truck', 'van', 'jeep', 'motorbike', 'chopper', 'racing bike', 'bicycle', 'cart', 'hay cart', 'wagon', 'tractor', 'traction engine', 'steam roller', 'digger', 'fork lift', 'crane', 'walker', 'tank', 'cannon', 'ballista', 'harpoon gun', 'catapult', 'rails', 'train', 'carriage', 'coal wagon'],
    'Air and water': ['plane', 'jet', 'helicopter', 'airship', 'balloon', 'rocket', 'flying saucer', 'ship', 'boat', 'submarine', 'hovercraft'],
    Magic: ['staff', 'fire staff', 'frost staff', 'storm staff', 'wand', 'sword', 'potion of flight', 'potion of haste', 'potion of giants', 'potion of mice', 'potion of leaping', 'crystals', 'cauldron', 'orb', 'circle', 'portal', 'flying carpet', 'broom', 'gong'],
    'House and garden': ['tree', 'flowers', 'fountain', 'lantern', 'woodpile', 'haystack', 'earth heap', 'crate', 'barrel', 'pallet', 'table', 'feast', 'bench', 'rocking chair', 'clock', 'street clock', 'campfire', 'well', 'snowman', 'chest'],
};

const plain = (v) => v && typeof v === 'object' && !Array.isArray(v);
/** `a` with what `b` says otherwise, within its groups too. */
export const over = (a, b) => { const all = { ...a }; for (const [k, v] of Object.entries(b ?? {})) all[k] = plain(v) && plain(a?.[k]) ? over(a[k], v) : v; return all; };

/** The module of a thing of `kind`, given `options` over what that is given. */
export function moduleOf(kind, options = {}) {
    const { make, is } = KINDS[kind];
    if (!make) return 'export function step(me, world, dt) {}';
    // (A group to a line, so that a little of it can be changed by itself.)
    const lines = Object.entries(over(is, options)).map(([k, v]) => `    ${/^\w+$/.test(k) ? k : JSON.stringify(k)}: ${JSON.stringify(v)},`);
    return `export function look(kit) {\n  kit.${make}({\n${lines.join('\n')}\n  });\n}`;
}
