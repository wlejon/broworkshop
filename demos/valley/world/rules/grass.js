// The grass: how thick it stands in each cell of the meadow, 0 to 1. It comes
// up on bare soil, fills in to what the ground there bears, and is gone from
// where the stream has come.

const GROWS = 1.6;        // a day: how quickly it thickens
const SEEDS = 0.02;       // what blows in on bare soil, for it to begin from
const WITHERS = 0.7;      // a day: how quickly it thins where it stands too thick
const SEEN_TO = 30;       // s between one time it is seen to and the next

export default {
    begin(world, { meadow }) {
        world.grass ??= new Float32Array(meadow.can);
        world.grown ??= 0;       // how many times it has changed, for who draws it
        world.ungrown ??= 0;     // s since it was seen to
        // (The stream may have been moved since.)
        for (let q = 0; q < world.grass.length; q++) if (meadow.edge[q] < 0) world.grass[q] = 0;
    },
    step(world, dt, about) {
        if ((world.ungrown += dt) < SEEN_TO) return;
        this.pass(world, world.ungrown, about);
        world.ungrown = 0;
    },
    pass(world, seconds, { meadow: { can } }) {
        const days = seconds / 86400, { grass } = world;
        for (let q = 0; q < grass.length; q++) {
            const g = grass[q], most = can[q];
            if (most <= 0.001) grass[q] = 0;
            else if (g < most) {
                // Quick from a little, slow as it fills the ground: the same however long the time is cut up.
                const a = (g + SEEDS) / (most - g + 1e-6) * Math.exp(GROWS * days * (most + SEEDS));
                grass[q] = Math.min(most, Math.max(g, (a * most - SEEDS) / (1 + a)));
            } else grass[q] = most + (g - most) * Math.exp(-WITHERS * days);
        }
        world.grown++;
    },
};
