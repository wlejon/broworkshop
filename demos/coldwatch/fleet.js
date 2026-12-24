// A hundred thousand cooled boxes at sea. Each holds a cargo at the cold it
// needs and says how warm it is twice a second; a second here is ten minutes
// there. Some thaw their coils, some fail, and now and then a ship loses the
// power to its holds; some of it is mended in time.

export const COUNT = 100000, SAMPLES = 48;
export const STATES = ['holding', 'defrost', 'warming', 'lost'];
const HOLDING = 0, DEFROST = 1, WARMING = 2, LOST = 3;

// name, the cold it needs, how many of a thousand boxes, how far it may stray
export const CARGOES = [
    ['Ice cream', -25, 52, 2], ['Tuna', -40, 34, 3], ['Salmon', -20, 71, 2], ['Prawns', -18, 58, 2], ['Beef', -18, 66, 2],
    ['Peas', -18, 40, 3], ['Bread dough', -18, 25, 3], ['Lamb', -1, 38, 1.5], ['Butter', 1, 36, 2], ['Milk', 2, 44, 1.5],
    ['Vaccine', 5, 22, 1], ['Insulin', 5, 14, 1], ['Tulips', 1, 31, 1.5], ['Roses', 2, 29, 1.5], ['Cherries', 0, 43, 1.5],
    ['Apples', 1, 78, 2], ['Pears', 0, 47, 2], ['Grapes', 0, 55, 1.5], ['Lettuce', 1, 39, 1.5], ['Cheese', 4, 48, 2],
    ['Oranges', 6, 52, 2.5], ['Wine', 12, 28, 3], ['Bananas', 13, 50, 1],
].map(([name, set, share, slack]) => ({ name, set, share, slack }));

export const PORTS = ['Hallin', 'Merrowmouth', 'Skarn', 'Tollgate', 'Port Ansel', 'Vessa', 'Oldharbour', 'Brack', 'Ninesands', 'Corrin',
    'Lowen Bay', 'Estrel', 'Farrowhithe', 'Quill', 'Saint Odd', 'Marrable', 'Ostrand', 'Pell', 'Redwick', 'Dunmere', 'Kessock', 'Ilva',
    'Thornhaven', 'Umber', 'Winterfleet', 'Yarrow Point'];
const FIRST = ['Patient', 'Northern', 'Amber', 'Silver', 'Long', 'Quiet', 'Early', 'Second', 'Brave', 'Winter', 'Morning', 'Distant', 'Copper',
    'Gentle', 'Eastern', 'Lucky', 'Steady', 'Hollow', 'Blue', 'Kind'];
const LAST = ['Heron', 'Tide', 'Lantern', 'Margin', 'Petrel', 'Harvest', 'Meridian', 'Anchor', 'Sparrow', 'Current', 'Wren', 'Passage', 'Ember', 'Gannet', 'Promise'];
export const SHIPS = FIRST.flatMap((a) => LAST.map((b) => a + ' ' + b));

const SLACK = Float32Array.from(CARGOES, (c) => c.slack);
let seed = 20261224;
const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

export const fleet = {
    cargo: new Uint8Array(COUNT), from: new Uint8Array(COUNT), to: new Uint8Array(COUNT), ship: new Uint16Array(COUNT), state: new Uint8Array(COUNT),
    set: new Float32Array(COUNT), now: new Float32Array(COUNT), off: new Float32Array(COUNT), eta: new Float32Array(COUNT), id: new Array(COUNT),
    day: new Float32Array(COUNT * SAMPLES), at: new Uint8Array(COUNT), ill: new Uint8Array(COUNT), warm: new Uint16Array(COUNT),
    hours: 0,
};
const f = fleet;

// The ship a box is on goes by where it stands in its cargo: neighbours sail together.
const berth = new Uint16Array(COUNT), dark = new Float32Array(SHIPS.length);
/** The ships without power, the longest first. */
export let darkShips = [];

function sail(i) {
    f.from[i] = rnd() * PORTS.length;
    do f.to[i] = rnd() * PORTS.length; while (f.to[i] === f.from[i]);
    f.ship[i] = berth[i];
    f.eta[i] = 20 + rnd() * 700; f.ill[i] = 0; f.warm[i] = 0; f.state[i] = HOLDING;
}

export function load() {
    let i = 0;
    CARGOES.forEach((c, k) => {
        const end = k === CARGOES.length - 1 ? COUNT : Math.min(COUNT, i + c.share * 100);
        for (let left = 0, ship = 0; i < end; i++, left--) { if (left <= 0) { left = 20 + rnd() * 110; ship = rnd() * SHIPS.length; } f.cargo[i] = k; berth[i] = ship; }
    });
    const letters = 'ABCDEFGHJKLMNPRSTUVWXYZ', l = () => letters[(rnd() * letters.length) | 0];
    for (i = 0; i < COUNT; i++) {
        f.id[i] = l() + l() + l() + 'U ' + String((rnd() * 1e6) | 0).padStart(6, '0');
        const set = f.set[i] = CARGOES[f.cargo[i]].set;
        sail(i); f.now[i] = set;
    }
    // A day behind them, so every line has a past.
    for (let k = 0; k < SAMPLES * 3; k++) { f.hours += 1 / 3; power(); report(0, COUNT); }
}

// Of three hundred ships some four are in the dark at any time, for a day or so.
function power() {
    if (rnd() < 0.05) { const s = (rnd() * SHIPS.length) | 0; dark[s] = f.hours + 8 + rnd() * 30; darkShips.push(s); }
    darkShips = darkShips.filter((s) => { if (dark[s] > f.hours) return true; dark[s] = 0; return false; });
}

let next = 0;
/** The next `n` boxes report. Gives the first of them; they run on, round the end. */
export function hear(n) {
    const first = next, end = next + n;
    if (end <= COUNT) report(next, end); else { report(next, COUNT); report(0, end - COUNT); }
    if (end >= COUNT) power();
    next = end % COUNT;
    f.hours += n / COUNT / 3;
    return first;
}

// Twenty minutes in a box's life... of which it tells the end.
function report(a, b) {
    const { now, set, off, ill, state, warm, eta, day, at, cargo, ship } = f;
    for (let i = a; i < b; i++) {
        const r = rnd();
        let t = now[i];
        if (dark[ship[i]] > 0 && ill[i] !== 1) {
            t += (17 - t) * 0.008 + (r - 0.5) * 0.3;
        } else if (ill[i] === 0) {
            if (r < 0.00012) ill[i] = 1;                  // it fails
            else if (r < 0.006) ill[i] = 2;              // it thaws its coils
            t += (set[i] - t) * 0.22 + (r - 0.5) * 0.35;
        } else if (ill[i] === 1) {
            t += (17 - t) * 0.012 + (r - 0.5) * 0.3;
            if (r < 0.018) ill[i] = 0;                   // someone mends it
        } else {
            t += 0.9 + r * 0.4;
            if (r < 0.4) ill[i] = 0;
        }
        now[i] = t;
        const d = off[i] = t - set[i], slack = SLACK[cargo[i]];
        if (d > slack && ill[i] !== 2) { if (++warm[i] > 110 && d > slack * 3) state[i] = LOST; else if (state[i] !== LOST) state[i] = WARMING; }
        else if (state[i] !== LOST) { warm[i] = 0; state[i] = ill[i] === 2 ? DEFROST : HOLDING; }
        if ((eta[i] -= 1 / 3) <= 0) { sail(i); now[i] = set[i]; off[i] = 0; }
        const k = at[i] = (at[i] + 1) % SAMPLES;
        day[i * SAMPLES + k] = now[i] - set[i];
    }
}
