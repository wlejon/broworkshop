// loading.js — what covers the view till the creek stands: index.html's
// #cover, a still dark with a line of light across it that fills as the parts
// are made, and lifts off the finished scene.

/** The parts in the order they are made: what is said of each, and how much of the work it is. */
const PARTS = {
    land: ['laying the bed', 1.4], stones: ['gathering stones', 2.3], trees: ['growing the trees', 2.1], birches: ['putting the birches in leaf', 0.7], grass: ['sowing the grass', 2.9], herbs: ['and the flowers', 0.2],
    log: ['bringing down a tree', 1.2], water: ['letting the water in', 0.6], sky: ['raising the clouds', 0.4], birds: ['waking the birds', 0.2], deer: ['calling the deer', 1.6],
    leaves: ['letting the leaves go', 0.2], sound: ['listening', 0.7], light: ['waiting for the light', 0.6],
};

/** Frames the finished view is drawn under the cover with nothing more to wait for, so that it has settled, and s after which it is shown whatever is wanting. */
const SETTLES = 24, WAITS = 40;

const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));

export function createLoading() {
    const $ = (id) => document.getElementById(id), all = Object.values(PARTS).reduce((sum, [, work]) => sum + work, 0);
    let done = 0, under = 0;
    const tell = (share) => { $('filled').style.width = `${(100 * share / all).toFixed(1)}%`; };
    return {
        /** The part `name` is begun: resolves once the page has been drawn saying so. */
        async step(name) {
            const [says, work] = PARTS[name];
            done += under;
            under = work;
            $('doing').textContent = says;
            tell(done + 0.5 * under);
            await frame();
            await frame();
        },
        /** Keep the view covered till all it is drawn with is built, then let it be seen. */
        async lift() {
            const from = Date.now();
            // (The scripts' own native code is for the next time, and is not waited for.)
            for (let still = 0; still < SETTLES && Date.now() - from < WAITS * 1000; still++) {
                if (bro.building().some((line) => !line.startsWith('building native code'))) still = 0;
                await frame();
            }
            tell(all);
            $('cover').classList.add('lifted');
            setTimeout(() => $('cover').remove(), 2600);
        },
    };
}
