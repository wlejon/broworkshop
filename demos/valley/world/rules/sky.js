// The sky: showers that come over, some that pour by spells, and how wet they
// leave the valley; and the weather that is asked for, snow too. `grey`,
// `rain`, `snow` (falling), `pour`, `wet`, `cold` and `lying` (how deep snow
// lies) all go from 0 to 1. `asked` is { fall: 'snow', 'rain' or 'clear',
// until: the world's time it lasts to }, or null when the sky does as it likes.

const BETWEEN = [1500, 5400];   // s from one shower to the next
const LASTS = [150, 420];       // s a shower is over
const CLOSES = 25, OPENS = 60;  // s the sky takes to close before one, and to open after
const DRIES = 420;              // s the ground takes to dry
const FREEZES = 12;             // s it takes to turn cold enough for snow
const WARMS = 900;              // s it takes to turn mild again after
const COVERS = 150;             // s of snow till it lies deep
const MELTS = 2400;             // s deep snow takes to go, once it is mild

const toward = (v, to, step) => (v < to ? Math.min(to, v + step) : Math.max(to, v - step));
const within = ([a, b], chance) => a + (b - a) * chance();

export default {
    begin(world, { chance }) {
        world.sky ??= { grey: 0, rain: 0, pour: 0, wet: 0, coming: false, until: within(BETWEEN, chance), hard: 0, spell: 0 };
        Object.assign(world.sky, { snow: world.sky.snow ?? 0, cold: world.sky.cold ?? 0, lying: world.sky.lying ?? 0, asked: world.sky.asked ?? null });
    },
    step(world, dt, { chance, tell }) {
        const { sky } = world;
        if (sky.asked && world.time > sky.asked.until) { sky.asked = null; sky.coming = false; sky.until = within(BETWEEN, chance); }
        if (sky.asked) {
            const falls = sky.asked.fall !== 'clear';
            if (falls && !sky.coming) { sky.hard = 0; sky.spell = 20 + 40 * chance(); tell(sky.asked.fall === 'snow' ? 'It came on to snow.' : 'It came on to rain.'); }
            sky.coming = falls;
        } else if ((sky.until -= dt) < 0) {
            sky.coming = !sky.coming;
            sky.until = within(sky.coming ? LASTS : BETWEEN, chance);
            sky.hard = 0;
            sky.spell = 30 + 60 * chance();
            if (sky.coming) tell(sky.cold > 0.5 ? 'A snow shower came over.' : 'A shower came over.');
        }
        if (sky.coming && (sky.spell -= dt) < 0) {
            sky.hard = sky.hard ? 0 : 0.4 + 0.6 * chance();
            sky.spell = sky.hard ? 10 + 25 * chance() : 30 + 60 * chance();
        }
        sky.cold = toward(sky.cold, sky.asked?.fall === 'snow' ? 1 : 0, dt / (sky.asked?.fall === 'snow' ? FREEZES : WARMS));
        sky.grey = toward(sky.grey, sky.coming ? 1 : 0, dt / (sky.coming ? CLOSES : OPENS));
        const falling = toward(sky.rain + sky.snow, sky.coming && sky.grey > 0.75 ? 1 : 0, dt / (sky.coming ? 14 : 38)), freezes = sky.cold > 0.5;
        sky.rain = freezes ? 0 : falling;
        sky.snow = freezes ? falling : 0;
        sky.pour = Math.min(falling, toward(sky.pour, sky.coming ? sky.hard : 0, dt / 8));
        sky.wet = Math.min(1, Math.max(0, sky.wet + dt * (sky.rain > 0.1 ? sky.rain / 30 : -1 / DRIES)));
        sky.lying = Math.min(1, Math.max(0, sky.lying + dt * (sky.snow > 0.1 ? sky.snow / COVERS : -(1 - sky.cold) / MELTS)));
    },
    pass(world, seconds, { chance }) {
        const { sky } = world, mean = ([a, b]) => (a + b) / 2;
        if (sky.asked && world.time <= sky.asked.until) {
            const falls = sky.asked.fall !== 'clear' ? 1 : 0, snows = sky.asked.fall === 'snow' ? 1 : 0;
            Object.assign(sky, { coming: !!falls, grey: falls, rain: falls * (1 - snows), snow: snows, cold: snows, pour: 0, hard: 0, spell: 30, wet: falls * (1 - snows) });
            sky.lying = snows ? Math.min(1, sky.lying + seconds / COVERS) : Math.max(0, sky.lying - seconds / MELTS);
            return;
        }
        if (sky.asked) Object.assign(sky, { asked: null, until: 0 });
        const mild = Math.max(0, seconds - sky.cold * WARMS);
        Object.assign(sky, { cold: Math.max(0, sky.cold - seconds / WARMS), lying: Math.max(0, sky.lying - mild / MELTS), snow: 0 });
        if (seconds < sky.until) {
            const on = sky.coming ? 1 : 0;
            Object.assign(sky, { until: sky.until - seconds, grey: on, rain: on, pour: 0, wet: on || Math.max(0, sky.wet - seconds / DRIES) });
            return;
        }
        // (What is left of the showers gone by in it is the one over now, if one is.)
        sky.coming = chance() < mean(LASTS) / (mean(LASTS) + mean(BETWEEN));
        sky.until = within(sky.coming ? LASTS : BETWEEN, chance) * chance();
        Object.assign(sky, { grey: sky.coming ? 1 : 0, rain: sky.coming ? 1 : 0, pour: 0, hard: 0, spell: 30, wet: sky.coming ? 1 : 0.6 * chance() ** 3 });
    },
};
