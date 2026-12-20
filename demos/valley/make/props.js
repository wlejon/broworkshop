// props.js — what can be changed of a ready-made thing (kinds.js) by its
// numbers and its colour, as whoever has it in hand is shown it: for each of
// the kit's makers its measures, with what they are if nothing is said of them.
import { TOLD } from "/app/make/beast.js";
import { STYLES as BIKE_STYLES } from "/app/make/bike.js";
import { STYLES } from "/app/make/car.js";
import { CLOCKS } from "/app/make/clock.js";
import { KINDS, over } from "/app/make/kinds.js";
import { HIGHS } from "/app/make/magic.js";
import { TRACTORS } from "/app/make/tractor.js";

/** By maker: [option, what it is called, as usual, least, most]. Those in metres grow with the thing; the rest are as they are. */
const MEASURES = {
    beast: [['high', 'Height', 1, 0.06, 4]],
    figure: [['high', 'Height', 1.75, 0.2, 12]],
    bird: [['span', 'Wing span', 1, 0.15, 12]],
    house: [['wide', 'Width', 5, 2.5, 16], ['deep', 'Depth', 4, 2.5, 14], ['high', 'Walls', 2.4, 1.8, 8], ['pitch', 'Roof pitch', 0.8, 0.2, 1.2]],
    tower: [['wide', 'Width', 5, 3, 14], ['high', 'Height', 9, 4, 40]],
    castle: [['wide', 'Width', 18, 11, 40], ['high', 'Walls', 4.6, 3, 12]],
    bridge: [['wide', 'Width', 2.4, 1, 8], ['arches', 'Arches', 1, 1, 7]],
    cart: [['long', 'Length', 1.9, 0.8, 8], ['wide', 'Width', 1.35, 0.6, 4], ['wheel', 'Wheels', 0.6, 0.15, 1.6], ['sides', 'Sides', 0.4, 0, 2]],
    car: [['long', 'Length', 4.3, 2.4, 12], ['wide', 'Width', 1.78, 1.1, 3], ['high', 'Height', 1.42, 0.9, 3.6], ['wheel', 'Wheels', 0.33, 0.2, 1]],
    bike: [['long', 'Length', 2.1, 1.3, 3.6]],
    tractor: [['long', 'Length', 3.5, 1.8, 9]],
    digger: [['long', 'Length', 3.2, 1.2, 9]],
    crane: [['high', 'Height', 20, 7, 42], ['reach', 'Reach', 17, 6, 30]],
    forklift: [['long', 'Length', 2.3, 1.2, 6], ['high', 'Lifts', 3, 0.5, 8]],
    goods: [['wide', 'Width', 0.9, 0.15, 5]],
    cannon: [['long', 'Barrel', 2.1, 0.6, 5]],
    ballista: [['long', 'Length', 2.5, 0.8, 8]],
    catapult: [['long', 'Length', 3.9, 1.2, 10]],
    rails: [['wide', 'Width', 34, 12, 110], ['deep', 'Depth', 24, 12, 110], ['grade', 'Steepest', 0.05, 0.01, 0.3]],
    plane: [['long', 'Length', 6.5, 3.2, 20], ['span', 'Wing span', 8.5, 4, 30], ['wings', 'Wings', 2, 1, 3]],
    mill: [['high', 'Height', 7.5, 4, 20], ['wide', 'Width', 5, 3, 10], ['sails', 'Sails', 4, 3, 8]],
    watermill: [['wide', 'Width', 5, 3, 12], ['high', 'Walls', 3, 2.2, 8], ['wheel', 'Wheel', 1.9, 0.8, 4]],
    carousel: [['wide', 'Width', 7.4, 4.5, 16], ['horses', 'Horses', 10, 2, 20]],
    ferris: [['high', 'Height', 14, 8, 36], ['cars', 'Cars', 10, 3, 16]],
    helicopter: [['long', 'Length', 9, 4, 18], ['blades', 'Blades', 2, 2, 6]],
    swing: [['high', 'Height', 2.5, 1.2, 9], ['seats', 'Seats', 1, 1, 5]],
    swingboat: [['long', 'Length', 7, 4, 16]],
    chair: [['wide', 'Width', 0.56, 0.4, 4], ['high', 'Height', 1.05, 0.7, 2.4]],
    clock: [['high', 'Height', 2.1, 1.2, 4]],
    table: [['long', 'Length', 3, 0.8, 12]],
    tree: [['high', 'Height', 7, 1, 25], ['leaves', 'Leaves', 1, 0, 1]],
    flowers: [['wide', 'Width', 3, 0.5, 12], ['deep', 'Depth', 1.2, 0.4, 10], ['high', 'Height', 1, 0.5, 2]],
    tank: [['long', 'Length', 5.6, 1.5, 14], ['gun', 'Gun', 3, 0.8, 5]],
    rocket: [['high', 'Height', 8, 2, 30], ['fins', 'Fins', 4, 2, 8]],
    stall: [['wide', 'Width', 2, 1.4, 5]],
    chess: [['wide', 'Width', 0.8, 0.6, 16]],
    robot: [['high', 'Height', 1.6, 0.25, 14], ['stout', 'Stoutness', 1, 0.7, 1.6]],
    walker: [['high', 'Height', 3.2, 1.6, 14]],
    playslide: [['high', 'Height', 2.4, 1, 12], ['wide', 'Width', 0.6, 0.5, 2]],
    helter: [['high', 'Height', 7, 4, 16]],
    zipwire: [['long', 'Length', 30, 8, 55], ['high', 'Stage height', 3.3, 2, 14]],
    campfire: [['wide', 'Width', 1.1, 0.4, 4], ['seats', 'Logs', 3, 0, 8]],
    well: [['wide', 'Width', 1.5, 1, 5]],
    snowman: [['high', 'Height', 1.9, 0.4, 10]],
    mushroom: [['wide', 'Width', 2.6, 1.2, 9], ['small', 'Small ones', 4, 0, 12]],
    broom: [['long', 'Length', 2.2, 1, 8]],
    saucer: [['wide', 'Width', 5, 2, 24], ['lights', 'Lamps', 16, 0, 48]],
    kart: [['long', 'Length', 1.9, 1.2, 6], ['number', 'Number', 7, 0, 9]],
    musicbox: [['wide', 'Width', 0.9, 0.25, 6]],
    piano: [['high', 'Height', 1.3, 0.4, 6]],
    hovercraft: [['long', 'Length', 4.4, 2, 14], ['blades', 'Blades', 4, 2, 6]],
    lighthouse: [['high', 'Height', 11, 5, 30], ['wide', 'Width', 4.2, 2.6, 9], ['bands', 'Bands', 2, 0, 6]],
    gates: [['wide', 'Width', 3.4, 1.2, 10], ['high', 'Height', 2.3, 0.8, 6]],
    trampoline: [['wide', 'Width', 3.6, 1.2, 12]],
    carpet: [['long', 'Length', 2.6, 1, 12]],
    jukebox: [['high', 'Height', 1.55, 0.5, 6]],
    submarine: [['long', 'Length', 7, 2.5, 24]],
    treehouse: [['high', 'Deck', 3, 1.6, 9], ['wide', 'Width', 4.4, 3.2, 7]],
    fountain: [['wide', 'Across', 4, 0.6, 16], ['bowls', 'Bowls', 2, 0, 3], ['jet', 'Jet', 0.9, 0, 8]],
    magic: [['high', 'Size', 1.75, 0.15, 14]],
    lantern: [['high', 'Height', 2.3, 0.6, 5], ['bright', 'Brightness', 1, 0.2, 4]],
    heap: [['wide', 'Width', 2, 0.4, 10]],
    chest: [['wide', 'Width', 1, 0.25, 4]],
    ship: [['long', 'Length', 13, 2.5, 37], ['masts', 'Masts', 2, 0, 4]],
    balloon: [['high', 'Height', 12, 6, 30]],
    airship: [['long', 'Length', 18, 10, 38], ['blades', 'Blades', 2, 2, 6]],
};
/** Options that are a count, and those that are no length: neither grows with the thing. */
const COUNTS = ['arches', 'masts', 'wings', 'blades', 'sails', 'horses', 'cars', 'seats', 'fins', 'bands', 'small', 'lights', 'number'], SHARES = ['pitch', 'leaves', 'bright'];
/** What else of a beast is in metres. */
const LONG = { beast: ['long', 'hair', 'neck.long', 'head.long', 'ears.long', 'tail.long', 'tail.thick', 'horns.long', 'horns.thick', 'wings.span'], bird: ['long'], ship: ['wide', 'high', 'tall'], tree: ['wide', 'thick'], car: ['over'], balloon: ['wide'], airship: ['wide'], bridge: ['long'], castle: ['deep'] };
/** Makers that have no colour of their own to say. */
const COLOURLESS = ['flowers', 'balloon', 'carousel', 'campfire', 'well'];
/** Colours to choose from. */
export const COLOURS = [[0.75, 0.08, 0.07], [0.85, 0.42, 0.08], [0.88, 0.72, 0.15], [0.18, 0.42, 0.16], [0.1, 0.3, 0.62], [0.38, 0.16, 0.45], [0.36, 0.22, 0.13], [0.9, 0.88, 0.83], [0.45, 0.46, 0.48], [0.07, 0.07, 0.08]];

const at = (o, path) => path.split('.').reduce((v, k) => v?.[k], o);
const within = (path, v) => path.split('.').reduceRight((inner, k) => ({ [k]: inner }), v);

/** The measures of a thing of `kind` with `options`: [{ key, label, value, least, most, whole }]; none of what is none. */
export function measuresOf(kind, options = {}) {
    const { make, is } = KINDS[kind] ?? {}, now = over(is ?? {}, options);
    const own = make === 'car' ? STYLES[now.style ?? 'saloon'] : make === 'bike' ? BIKE_STYLES[now.style ?? 'roadster'] : {};
    // (A jet has one wing to each side, and is longer.)
    const all = make === 'plane' && now.style === 'jet' ? [['long', 'Length', 10, 5, 24], ['span', 'Wing span', 6.8, 3, 24]] : MEASURES[make] ?? [];
    return all.map(([key, label, usual, least, most]) => {
        if (make === 'magic') [usual, least, most] = HIGHS[now.kind ?? 'staff'];
        if (make === 'tractor') usual = TRACTORS[now.kind ?? 'farm'];
        if (make === 'clock') [usual, least, most] = CLOCKS[now.kind ?? 'case'];
        // (One with a load has room for it behind its bench.)
        if (make === 'cart' && now.load && key === 'long') least = 1.5;
        // (A bird told how long it is has a span that goes with that.)
        if (make === 'bird' && now.long) [least, most] = [Math.max(least, 0.52 * now.long), Math.min(most, 4.9 * now.long)];
        // (And walls are higher and broader than the door in them.)
        const door = make === 'house' ? { high: (now.door?.high ?? 0) + 0.15, wide: (now.door?.wide ?? 0) + 1.2 }[key] : 0;
        if (door) least = Math.max(least, door);
        return { key, label, value: Number(now[key] ?? own[key] ?? usual), least, most, whole: COUNTS.includes(key) };
    });
}
/** Whether a thing of `kind` can be had in another colour, and the options for it to be in `tint`. */
export const colourable = (kind) => Boolean(KINDS[kind]?.make) && !COLOURLESS.includes(KINDS[kind].make);

/** The options by which a thing of `kind` with `options` is `by` times as large, no larger or smaller than it can be. */
export function scaled(kind, options = {}, by = 1) {
    const { make, is } = KINDS[kind], now = over(is, options), all = measuresOf(kind, options).filter(({ key }) => !COUNTS.includes(key) && !SHARES.includes(key) && !(make === 'flowers' && key === 'high'));
    let k = by;
    for (const { value, least, most } of all) k = by > 1 ? Math.min(k, Math.max(1, most / value)) : Math.max(k, Math.min(1, least / value));
    let more = Object.fromEntries(all.map(({ key, value }) => [key, Math.round(value * k * 1000) / 1000]));
    // (What of it can grow no more stays at its most.)
    for (const path of LONG[make] ?? []) { const v = at(now, path), [least, most] = (make === 'beast' && at(TOLD, path)) || [0, 1e3]; if (Number.isFinite(v)) more = over(more, within(path, Math.min(most, Math.max(least, Math.round(v * k * 1e4) / 1e4)))); }
    return more;
}
