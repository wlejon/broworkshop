// loading.js — what covers the view till a place stands: its page's #cover, a
// still dark with a line of light across it that fills as the parts are made,
// and lifts off the finished scene.

/** Frames the finished view is drawn under the cover with nothing more to wait for, so that it has settled, and s after which it is shown whatever is wanting. */
const SETTLES = 24, WAITS = 40;

const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));

/** `parts`, in the order they are made: what is said of each, and how much of the work it is. */
export function createLoading(parts) {
    const $ = (id) => document.getElementById(id), all = Object.values(parts).reduce((sum, [, work]) => sum + work, 0);
    let done = 0, under = 0;
    const tell = (share) => { $('filled').style.width = `${(100 * share / all).toFixed(1)}%`; };
    return {
        /** The part `name` is begun: resolves once the page has been drawn saying so. */
        async step(name) {
            const [says, work] = parts[name];
            done += under;
            under = work;
            $('doing').textContent = says;
            tell(done + 0.5 * under);
            await frame();
            await frame();
        },
        /** The making failed: the cover says why, in place of what was being done, and stops there. */
        fail(error) {
            const doing = $('doing');
            doing.textContent = `${doing.textContent} failed: ${error?.message ?? error}`;
            doing.style.color = '#e08a7a';
            doing.style.whiteSpace = 'pre-wrap';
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
