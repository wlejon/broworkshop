// wood.js — pieces of wood as a fire finds them: round sticks and logs, each
// along its length in segments, each segment with its surface's heat and the
// heat of the wood under it. Heated, a segment's water boils off as steam;
// hotter, its wood breaks down into gas (pyrolysis), which leaves through the
// char that grows behind it; the char, hot and in air, burns itself away as
// an ember does, and the stick grows thinner, and is gone. What it gives off
// is a fire's fuel (gas.js's sources); what heats it is the gas about it, the
// light of the flames and of the embers near it, and a match.

const SIGMA = 5.67e-8, T0 = 290;
const RHO = 500, CP = 1700;          // dry wood, kg/m3 and J/kg K
const VOLATILE = 0.75;               // the share of its mass that leaves as gas; the rest stays char
const RHO_CHAR = RHO * (1 - VOLATILE);
const K_WOOD = 0.15, K_CHAR = 0.09;  // W/m K
const SKIN = 1100;                   // J/m2 K: what heats with the surface (its first mm or so)
const WARMS = 0.004;                 // m: how deep its wood warms with its surface before it breaks down
const BREAKS_AT = 620;               // K: the heat its wood breaks down into gas at
const GASIFIES = 1.6e6;              // J/kg: the heat a kg of its wood takes, from cold, to leave as gas
const BOILS = 2.6e6;                 // J/kg: its water's, boiled off with it
const EMITS = 0.9;
const ASH_KEEPS = 0.4;              // the share of its light a full coat of ash keeps in
const CHAR_BURNS = 30e6;            // J/kg: char, burnt to CO2 in the air at its surface
const SEGMENT = 0.08;                // m: how long its segments are, about
export const MAX_SEGMENTS = 8;

const smooth = (a, b, x) => { const span = b - a; const t = Math.min(1, Math.max(0, (x - a) / (span > 1e-9 ? span : 1e-9))); return t * t * (3 - 2 * t); };

/**
 * A piece of wood `length` m long and `radius` m round, `moisture` its
 * water's share of its dry mass. `bushy`: how many times its bare surface
 * burns, for a dead branch still bristling with the twigs it grew (not
 * drawn or stepped one by one, but burning with it).
 */
export class Piece {
    constructor({ length, radius, moisture = 0.12, bushy = 1 }) {
        this.length = length;
        this.radius = radius;
        this.bushy = bushy;
        this.n = Math.max(1, Math.min(MAX_SEGMENTS, Math.round(length / SEGMENT)));
        this.segs = Array.from({ length: this.n }, () => ({
            Ts: T0,            // K, its surface
            Tc: T0,            // K, the wood under it, before it breaks down
            char: 0,           // m, the char grown in from its surface
            ash: 0,            // how far its ash covers it, 0 to 1
            r: radius,         // m, how thick it still is there
            wetShare: moisture / VOLATILE,   // kg of water a kg of its gas brings
            fuel: 0,           // kg/s of gas it gives off now
            steam: 0,          // kg/s of steam
            gives: T0,         // K, the heat its gas leaves at
            torch: 0,          // W/m2 a match gives it, for `torchFor` s
            torchFor: 0,
            gas: null,         // what the gas about it was last found to be: [K, W/m3, oxygen share, m/s up]
            flaming: false,    // whether a flame stands on it, fed by what it gives off
        }));
    }

    /** A piece made of segments `segs` (another's, in order along it), each `each` m long. */
    static of(segs, each, bushy = 1) {
        const p = Object.create(Piece.prototype);
        p.length = segs.length * each;
        p.radius = Math.max(...segs.map((s) => s.r));
        p.n = segs.length;
        p.segs = segs;
        p.bushy = bushy;
        return p;
    }

    /** How thick it is on the mean, m, of what is left of it. */
    get thickness() {
        const left = this.segs.filter((s) => s.r > 0.002);
        return left.length ? left.reduce((a, s) => a + s.r, 0) / left.length : 0;
    }

    /**
     * Where it has burnt through it breaks: a segment burnt to under a third
     * of the piece's thickness, or charred to its heart (char is brittle),
     * holds nothing up, and falls away a coal of its own. The pieces it
     * breaks into, each a run of its segments, with where its middle lay
     * along it (m from its middle); what has burnt away altogether goes;
     * null while it holds.
     */
    breaks() {
        if (this.n < 2) return null;
        const weak = (s) => s.r < this.radius / 3 || s.char >= s.r - 0.0005;
        if (!this.segs.some(weak)) return null;
        const runs = [];
        this.segs.forEach((s, i) => {
            const last = runs.at(-1);
            if (last && !weak(s) && !last.weak) last.segs.push(s);
            else runs.push({ segs: [s], from: i, weak: weak(s) });
        });
        if (runs.length < 2) return null;
        const each = this.length / Math.max(1, this.n);
        const invN = 1 / Math.max(1, this.n);
        return runs.filter((r) => r.segs.some((s) => s.r > 0.002)).map((r) => ({
            piece: Piece.of(r.segs, each, this.bushy),
            at: ((r.from + r.segs.length / 2) * invN - 0.5) * this.length,
        }));
    }

    /** Segment i's area, m2 (with its twigs', if it is bushy). */
    area(i) { return 2 * Math.PI * this.segs[i].r * this.length / Math.max(1, this.n) * (this.bushy ?? 1); }

    /** Where segment i's middle is along the piece, m from its middle. */
    along(i) { return ((i + 0.5) / Math.max(1, this.n) - 0.5) * this.length; }

    /** Whether any of it is left. */
    get left() { return this.segs.some((s) => s.r > 0.002); }

    /** How much heat it gives off as burning gas and embers, W. */
    get power() {
        let w = 0;
        for (const s of this.segs) w += s.fuel * 15e6;
        return w;
    }

    /** A match held to segment i: `flux` W/m2 for `seconds`. */
    light(i, flux = 50e3, seconds = 12) {
        const s = this.segs[Math.max(0, Math.min(this.n - 1, i))];
        s.torch = flux;
        s.torchFor = seconds;
    }

    /**
     * dt s on. `outside(i)` gives what heats segment i from outside it but
     * for the gas about it (W/m2: other wood's embers, flames' light);
     * `piloted(i)` whether a flame is at hand to light what it gives off (a
     * match, a flame beside it); `moving` whether it is being carried
     * through the air.
     */
    step(dt, outside, piloted = () => false, moving = false) {
        const n = Math.max(1, Math.ceil(dt / 0.02)), h = dt / n;
        for (let i = 0; i < this.n; i++) {
            const s = this.segs[i];
            if (s.r <= 0.002) { s.fuel = s.steam = 0; s.Ts = T0; s.flaming = false; continue; }
            // (A flame on the segment beside it creeps along to it.)
            const beside = (this.segs[i - 1]?.flaming ? 1 : 0) + (this.segs[i + 1]?.flaming ? 1 : 0);
            // (What light falls on it, it takes as it gives its own: its ash,
            // keeping its light in, keeps others' out as much.)
            const ext = EMITS * (1 - ASH_KEEPS * s.ash) * outside(i) + 12e3 * beside;
            const [Tg, , o2 = 1, up = 0] = s.gas ?? [T0, 0, 1, 0];
            const flame = smooth(800, 1200, Tg);
            const A = Math.max(this.area(i), 1e-6);
            // Its own flame: lit, by a flame at hand or the heat of its own
            // surface, once it gives off enough gas to keep one; out once it
            // gives too little (wood's critical flux, about 2.5 g/m2 s), or
            // is swung through the air too fast to hold it.
            const flux = s.fuel / A;
            if (!s.flaming && flux > 2.5e-3 && (beside > 0 || piloted(i) || s.Ts > 870 || Tg > 1000)) s.flaming = true;
            if (s.flaming && (flux < 2.0e-3 || (moving && flux < 6e-3))) s.flaming = false;
            const own = s.flaming ? 28e3 : 0;
            let fuel = 0, steam = 0;
            for (let k = 0; k < n; k++) {
                const Ts = s.Ts;
                // The gas about it: by touch, and its flame's light.
                const qGas = (moving ? 40 : 15) * (Tg - Ts) * (Tg < Ts ? 1 - ASH_KEEPS * s.ash : 1) +0.35 * flame * EMITS * SIGMA * (Tg ** 4 - Ts ** 4);
                // (Its ash, grey and loose over its char, keeps its heat in:
                // what lies under ash glows on for hours.)
                const qLoss = EMITS * SIGMA * (Ts ** 4 - T0 ** 4) * (1 - ASH_KEEPS * s.ash);
                // Its char, burning in the air at its surface, as fast as the
                // air brings it oxygen: in still air, about 0.7 g/m2 s (a
                // centimetre's coal, by natural convection); the more air
                // moves past, the faster; through its ash, slower.
                const burns = s.char > 0.0005 ? 0.0007 * o2 * smooth(620, 950, Ts) * (1 + 2.5 * Math.abs(up) + (moving ? 4 : 0)) * (1 - 0.8 * s.ash) : 0;
                // (Under its own flame a quarter of its heat stays at the
                // surface, the rest leaving in the CO it gives, to burn in the
                // flame; glowing on its own, its CO burns in the skin of air
                // at it, and most of the heat comes back.)
                const qChar = (s.flaming ? 0.25 : 0.6) * burns * CHAR_BURNS;
                const torch = s.torchFor > 0 ? s.torch : 0;
                // What goes in from its surface. Once its surface is past the
                // heat its wood breaks down at, the wood breaks down where the
                // char meets it, as fast as the heat through the char brings
                // it what that takes (and its water's boiling); before, the
                // heat warms the wood under it, down to its heart.
                const solid = s.char < s.r - 0.0005;
                let qIn, broke = 0;
                if (solid && Ts > BREAKS_AT) {
                    qIn = K_CHAR * (Ts - BREAKS_AT) / Math.max(s.char + 0.0006, 1e-6);
                    broke = qIn / Math.max(GASIFIES + BOILS * s.wetShare, 1);
                } else {
                    // (The wood's warmth reaches about as far in as the heat has had time to.)
                    qIn = solid ? K_WOOD * (Ts - s.Tc) / WARMS : 0;
                    s.Tc += h * qIn / (RHO * CP * Math.max(Math.min(s.r / 2, WARMS), 1e-4));
                }
                // (Its own flame is the gas at it: what the cells about it
                // give it, if they are hotter than its flame brings it, not
                // both.)
                s.Ts += h * ((s.flaming ? Math.max(qGas, own) : qGas) + ext + qChar + torch - qLoss - qIn) / SKIN;
                s.char = Math.min(s.r, s.char + broke * h / (RHO * VOLATILE));
                // The char burnt leaves it thinner.
                s.r = Math.max(0, s.r - burns * h / RHO_CHAR);
                // (And leaves its ash on it, white over the embers in a few minutes.)
                s.ash = Math.min(1, s.ash + burns * h * 1.4);
                s.char = Math.min(s.char, s.r);
                fuel += broke * A / n;
                steam += broke * s.wetShare * A / n;
                s.torchFor -= h;
            }
            s.fuel = fuel;
            s.steam = steam;
            s.gives = 0.5 * (s.Ts + BREAKS_AT);
        }
    }
}

/**
 * The light the hot wood in `pieces` gives each segment of the others,
 * W/m2 above what the night gives back. `places[p][i]` is segment i of piece
 * p's place (world m). Returns out[p][i].
 */
export function embersLight(pieces, places) {
    const out = pieces.map((p) => new Float64Array(p.n)), seen = pieces.map((p) => new Float64Array(p.n));
    const hot = [];
    pieces.forEach((p, a) => p.segs.forEach((s, i) => { if (s.Ts > 500 && s.r > 0.002) hot.push([a, i, EMITS * SIGMA * (s.Ts ** 4 - T0 ** 4) * (1 - ASH_KEEPS * s.ash), p.area(i)]); }));
    for (const [a, i, e, area] of hot) {
        const [x, y, z] = places[a][i];
        pieces.forEach((p, b) => {
            for (let j = 0; j < p.n; j++) {
                if (b === a && Math.abs(j - i) <= 1) continue;
                const q = places[b][j], d2 = (q[0] - x) ** 2 + (q[1] - y) ** 2 + (q[2] - z) ** 2;
                // (The share of its sky the other fills: its side, seen
                // from the distance between them.)
                const f = Math.min(area / (2 * Math.PI * Math.max(d2, 1e-4)), 0.3);
                out[b][j] += f * e;
                seen[b][j] += f;
            }
        });
    }
    // (What fills a segment's sky fills no more than most of it.)
    out.forEach((o, b) => o.forEach((v, j) => { const sj = seen[b][j]; if (sj > 0.7) o[j] = v * 0.7 / sj; }));
    return out;
}
