// lib/place/noise.js: how loud the roads are, by the German rules for road noise of 1990
// (RLS-90): a source for each short stretch of road, less for distance, ground and what
// stands between. Echoes between houses are not reckoned.

import { baseOf } from './ways.js';
import { Answer, capital, counted, listed, share } from './words.js';

const lg = Math.log10, REACH = 600, EAR = 1.7, SOURCE = 0.5, AIR = -Math.LN10 / 2000;      // the air takes 1 dB in 200 m
const BUMPY = /^(sett|cobblestone|unhewn_cobblestone)$/;

/**
 * The level in dB(A) 25 m beside a long straight road: `traffic` in vehicles a day,
 * `speed` in km/h, `lorries` in percent. `night` is from 22 to 6 o'clock.
 */
export function emission({ traffic, speed, lorries = 3, surface, slope = 0, night = false, base = '' }) {
    if (!(traffic > 0)) return 0;
    const by = traffic * (night ? (base === 'motorway' ? 0.014 : base === 'trunk' || base === 'primary' ? 0.011 : 0.008) : 0.06), v = Math.min(130, Math.max(30, speed)), heavy = Math.min(80, v), p = lorries;
    const cars = 27.7 + 10 * lg(1 + (0.02 * v) ** 3), trucks = 23.1 + 12.5 * lg(heavy);
    const bySpeed = cars - 37.3 + 10 * lg((100 + (10 ** (0.1 * (trucks - cars)) - 1) * p) / (100 + 8.23 * p));
    return 37.3 + 10 * lg(by * (1 + 0.082 * p)) + bySpeed + (BUMPY.test(surface) ? (v < 45 ? 3 : 6) : 0) + Math.max(0, 0.6 * Math.abs(slope) * 100 - 3);
}
const ofPiece = (s, night) => emission({ ...s, surface: s.p.surface, night });

/** A piece of road with its `level`, and what a metre of it sends out as energy, 10 ^ (dB / 10). */
const loudOf = (s, night) => { const level = ofPiece(s, night); return { s, level, power: 10 ** ((level + 11.2) / 10), x: s.x, y: s.y, dx: s.dx, dy: s.dy, metres: s.metres }; };

/** The level at a point in metres, `up` above the ground. `loud` are pieces by `loudOf`. Summed as energies: a town asks this 100,000 times. */
function levelAt(here, loud, x, y, up = EAR) {
    const { surface } = here, z = surface.height(x, y) + up;
    let sum = 0;
    for (let i = 0; i < loud.length; i++) {
        const { power, metres, x: mx, y: my, dx, dy } = loud[i], d = Math.sqrt((mx - x) * (mx - x) + (my - y) * (my - y)), close = d - metres / 2 > 3 ? d - metres / 2 : 3;
        // What adds next to nothing is not followed up: less than 20 dB, or a 500th of the rest.
        let least = sum * 0.002 > 100 ? sum * 0.002 : 100;
        if (d > REACH + metres || power * metres < least * close * close) continue;
        // Stretches no longer than half their distance.
        const n = Math.min(14, Math.max(1, Math.ceil(2 * metres / (close > 9 ? close : 9)))), long = metres / n;
        for (let k = 0; k < n; k++) {
            const t = ((k + 0.5) / n - 0.5) * metres, sx = mx + dx * t, sy = my + dy * t, far = Math.sqrt((sx - x) * (sx - x) + (sy - y) * (sy - y)), flat = far > 3 ? far : 3;
            const free = power * long / (flat * flat) * Math.exp(flat * AIR);
            least = sum * 0.002 > 100 ? sum * 0.002 : 100;
            if (free < least) continue;
            const sz = surface.height(sx, sy) + SOURCE, over = flat > 6 ? surface.screen(sx, sy, sz, x, y, z, Math.max(surface.cell, flat / 60)) : -1;
            if (over > 0) {
                // The way over the top is longer by so much.
                const { along } = surface, top = sz + (z - sz) * along / flat + over, rest = flat - along;
                const longer = Math.sqrt(along * along + (top - sz) * (top - sz)) + Math.sqrt(rest * rest + (top - z) * (top - z)) - Math.sqrt(flat * flat + (z - sz) * (z - sz));
                sum += free / (3 + 80 * (longer > 0 ? longer : 0));
            } else {
                // The ground takes up to 4.8 dB of a sound that goes low over it.
                const less = 4.8 - (up + SOURCE) / 2 / flat * (34 + 600 / flat);
                sum += less > 0 ? free * Math.exp(-less * Math.LN10 / 10) : free;
            }
        }
    }
    return sum > 0 ? 10 * lg(sum) : 0;
}

/** Results: `raster` in dB(A), `at(place)`, `homes` with their `level` at the loudest side, `loudest` streets. */
export function noise(here, { night = false, cell } = {}) {
    const { surface, ways } = here, step = cell || Math.max(8, Math.sqrt(surface.wide * surface.high / 25000)), width = Math.max(2, Math.round(surface.wide / step)), height = Math.max(2, Math.round(surface.high / step));
    const loud = ways.pieces.filter((s) => s.traffic > 0 && !s.covered).map((s) => loudOf(s, night)).sort((a, b) => b.level - a.level), values = new Float32Array(width * height), w = surface.wide / width, h = surface.high / height;
    // Only the roads near a square of the grid are asked about its points.
    const BLOCK = 8;
    for (let r = 0; r < height; r += BLOCK) for (let c = 0; c < width; c += BLOCK) {
        const x0 = c * w, y1 = surface.high - r * h, x1 = x0 + BLOCK * w, y0 = y1 - BLOCK * h, some = loud.filter(({ s }) => s.x > x0 - REACH && s.x < x1 + REACH && s.y > y0 - REACH && s.y < y1 + REACH);
        for (let j = r; j < Math.min(height, r + BLOCK); j++) for (let i = c; i < Math.min(width, c + BLOCK); i++) {
            const x = (i + 0.5) * w, y = surface.high - (j + 0.5) * h;
            values[j * width + i] = surface.building[surface.at(x, y)] >= 0 ? NaN : levelAt(here, some, x, y);
        }
    }
    const raster = bro.geo.raster({ width, height, bounds: surface.box, crs: 4326, values });
    const near = (x, y) => loud.filter(({ s }) => Math.abs(s.x - x) < REACH && Math.abs(s.y - y) < REACH), point = (x, y, up) => levelAt(here, near(x, y), x, y, up);

    // Each home at its four sides, half a metre before the wall, on the first floor.
    const homes = here.homes.map((home) => {
        const some = near(home.x, home.y);
        let level = 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            let d = 0;
            while (d < 60 && surface.building[surface.at(home.x + dx * d, home.y + dy * d)] === home.i) d += surface.cell / 2;
            const x = home.x + dx * (d + 0.5), y = home.y + dy * (d + 0.5);
            if (surface.within(x, y) && surface.building[surface.at(x, y)] < 0) level = Math.max(level, levelAt(here, some, x, y, 4));
        }
        return { ...home, level };
    });
    const [much, some] = night ? [55, 45] : [65, 55], over = (l) => homes.reduce((n, home) => n + (home.level > l ? home.homes : 0), 0), sentences = [], when = night ? 'at night' : 'by day';
    if (here.homeCount) {
        sentences.push(`${capital(counted(over(much), 'home'))} of ${here.homeCount.toLocaleString('en-US')} ${over(much) === 1 ? 'has' : 'have'} more than ${much} dB(A) from roads ${when} at the loudest side, and ${share(over(some) / here.homeCount)} more than ${some}.`);
        sentences.push(night ? 'Above 45 dB(A) at night the World Health Organization finds sleep disturbed.' : 'Over about 65 dB(A) talk outside is a strain, and in the long run it is bad for the heart; about 53 dB(A) over the whole day is what the World Health Organization advises at most.');
    }
    const streets = here.byStreet(loud.map((e) => e.s)).map((e) => ({ name: e.name, metres: e.metres, piece: e.pieces.reduce((a, b) => (ofPiece(b, night) > ofPiece(a, night) ? b : a)) })).map((e) => ({ ...e, level: ofPiece(e.piece, night) })).sort((a, b) => b.level - a.level);
    if (streets.length) {
        const [a] = streets, slower = a.piece.speed >= 45 && !['motorway', 'trunk'].includes(baseOf(a.piece.highway)) ? a.level - emission({ ...a.piece, surface: a.piece.p.surface, night, speed: 30 }) : 0;
        sentences.push(`${a.name} is the loudest: ${Math.round(a.level)} dB(A) 25 m beside it, from ${a.piece.counted ? '' : 'about '}${a.piece.traffic.toLocaleString('en-US')} vehicles a day at ${Math.round(a.piece.speed)} km/h${streets.length > 1 ? `; then ${listed(streets.slice(1, 3).map((e) => `${e.name} (${Math.round(e.level)})`))}` : ''}.`);
        if (slower > 0.5) sentences.push(`At 30 km/h it would be ${slower.toFixed(1)} dB less there${BUMPY.test(a.piece.p.surface) ? ', and asphalt in place of its stones would take away more' : ''}; half the traffic would take off 3 dB.`);
    }
    // Where one can sit in quiet.
    const parks = [...here.of('park'), ...here.of('playground')].filter((t) => t.name).map((t) => ({ t, level: point(t.x, t.y) })).sort((a, b) => a.level - b.level);
    if (parks.length) sentences.push(`${capital(parks[0].t.name)} has ${Math.round(parks[0].level)} dB(A) in its middle${parks.length > 1 ? `, and ${parks[parks.length - 1].t.name} ${Math.round(parks[parks.length - 1].level)}` : ''}.`);

    const bands = [[45, '#ffffff00'], [50, '#f7e7a988'], [55, '#f3c46aa8'], [60, '#ea9a4cb8'], [65, '#d8653cc8'], [70, '#a8345ad0'], [75, '#6b2a78d8']], guessed = loud.filter(({ s }) => !s.counted).reduce((m, { s }) => m + s.metres, 0) / Math.max(1, loud.reduce((m, { s }) => m + s.metres, 0));
    return new Answer(here, {
        sentences, raster, homes, night, loudest: streets, over,
        /** The level at [lon, lat]. */
        at: (place, up) => point(...surface.xy(place), up),
        assumed: ['Noise is of road traffic only, reckoned by RLS-90 with one screen between, without echoes; it is not measured.', guessed > 0.01 ? `For ${share(guessed)} of the streets the traffic is a usual number for their class, not a count.` : ''],
        draw: () => ({
            title: `Road noise ${when}`, names: true, under: [{ raster, ramp: bands, steps: true, range: [45, 80], title: 'dB(A)', opacity: 0.85 }],
            layers: homes.some((home) => home.level > much) ? [{ data: here.points(homes.filter((home) => home.level > much), (home) => ({ level: home.level })), as: 'place', fill: '#6b2a78', radius: 2.4, width: 0.7, title: `Home with more than ${much} dB(A)` }] : [],
        }),
    });
}
