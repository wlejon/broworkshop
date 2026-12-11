// choir.js — every sound of a place, made of voices.js's voices by a few
// workers while the page builds the rest.

/**
 * `parts`, what is to be made: by what it is for, a list of [voice, ...what
 * it is made with]; `singer`, the URL of the worker that makes them, where the
 * place has voices of its own (sings.js). Resolves, at sample rate `sr`, to
 * { what it is for: [samples, ...] }.
 */
export function rehearse(sr, parts, { singer = new URL('./singer.js', import.meta.url), workers = 6 } = {}) {
    const made = {}, jobs = [];
    for (const [name, list] of Object.entries(parts)) {
        made[name] = [];
        for (const [i, [voice, ...args]] of list.entries()) jobs.push({ name, i, voice, args });
    }
    return new Promise((resolve, reject) => {
        let next = 0, left = jobs.length;
        for (let w = 0; w < workers; w++) {
            const worker = new Worker(singer, { type: 'module' });
            const go = () => {
                if (next === jobs.length) { worker.terminate(); return; }
                const { voice, args } = jobs[next];
                worker.postMessage({ id: next++, voice, sr, args });
            };
            worker.onmessage = ({ data: { id, samples } }) => {
                made[jobs[id].name][jobs[id].i] = samples;
                if (--left === 0) resolve(made);
                go();
            };
            worker.onerror = (e) => reject(new Error(`a voice could not be made: ${e.message}`));
            go();
        }
    });
}
