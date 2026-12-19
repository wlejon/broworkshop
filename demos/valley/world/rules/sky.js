// The sky: showers that come over, some that pour by spells, and how wet they
// leave the valley. All four of `grey`, `rain`, `pour` and `wet` go from 0 to 1.

const BETWEEN = [1500, 5400];   // s from one shower to the next
const LASTS = [150, 420];       // s a shower is over
const CLOSES = 25, OPENS = 60;  // s the sky takes to close before one, and to open after
const DRIES = 420;              // s the ground takes to dry

const toward = (v, to, step) => (v < to ? Math.min(to, v + step) : Math.max(to, v - step));
const within = ([a, b], chance) => a + (b - a) * chance();

export default {
    begin(world, { chance }) {
        world.sky ??= { grey: 0, rain: 0, pour: 0, wet: 0, coming: false, until: within(BETWEEN, chance), hard: 0, spell: 0 };
    },
    step({ sky }, dt, { chance, tell }) {
        if ((sky.until -= dt) < 0) {
            sky.coming = !sky.coming;
            sky.until = within(sky.coming ? LASTS : BETWEEN, chance);
            sky.hard = 0;
            sky.spell = 30 + 60 * chance();
            if (sky.coming) tell('A shower came over.');
        }
        if (sky.coming && (sky.spell -= dt) < 0) {
            sky.hard = sky.hard ? 0 : 0.4 + 0.6 * chance();
            sky.spell = sky.hard ? 10 + 25 * chance() : 30 + 60 * chance();
        }
        sky.grey = toward(sky.grey, sky.coming ? 1 : 0, dt / (sky.coming ? CLOSES : OPENS));
        sky.rain = toward(sky.rain, sky.coming && sky.grey > 0.75 ? 1 : 0, dt / (sky.coming ? 14 : 38));
        sky.pour = Math.min(sky.rain, toward(sky.pour, sky.coming ? sky.hard : 0, dt / 8));
        sky.wet = Math.min(1, Math.max(0, sky.wet + dt * (sky.rain > 0.1 ? sky.rain / 30 : -1 / DRIES)));
    },
    pass(world, seconds, { chance }) {
        const { sky } = world, mean = ([a, b]) => (a + b) / 2;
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
