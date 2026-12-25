// apps/tailor/agent.js: the open page as `tailor`, for whoever drives it from outside (bro-ctl eval, a test). A person sees
// each thing done, and each change can be undone. README.md lists the calls.

import { BLOCKS } from '/lib/tailor/index.js';
import { writePng } from '/lib/tailor/picture.js';
import { same } from './pattern.js';
import { CLOTHS, COLOURS, PRINTS } from './prints.js';

export function agentOf({ desk, space, pattern, tell, told, pick, step, load, store, turnTo, el, EXAMPLES }) {
    /** Resolves when the figure wears the garment as it is now. */
    const worn = async () => { while (desk.busy) await new Promise((r) => setTimeout(r, 30)); if (desk.trouble) throw new Error(desk.trouble); return desk.hung && desk.hung.report; };
    const canvasPng = (c, path) => writePng(path, c.getContext('2d').getImageData(0, 0, c.width, c.height));
    return {
        examples: EXAMPLES, garments: Object.keys(BLOCKS), cloths: CLOTHS, prints: Object.keys(PRINTS), colours: COLOURS,
        get garment() { return desk.garment; }, get problems() { return desk.garment ? desk.garment.problems : []; }, get busy() { return desk.busy; },
        say: (sentence) => tell(sentence),
        ask: (question) => desk.ask(question),
        describe: () => desk.need().describe(),
        /** A garment of the list, as it is when nothing is said. */
        choose: (name) => pick(name),
        /** Measures in cm by name; null has one worked out again. */
        measure: (what) => told(desk.measure(what)),
        /** Options of the pattern: { length: 60, flare: 8, fit: 'loose' }. */
        set: (options) => told(desk.set(options)),
        /** { cloth, color: '#rrggbb', print }. */
        look: (what) => told(desk.look(what)),
        /** What can be dragged: [{ piece, edge } | { piece, corner } | { piece, dart } | { piece, pocket }]. */
        get grips() { return desk.need().grips.map(({ line, at, beside, ...g }) => g); },
        /** One of them by [x, y] cm, as by hand. */
        drag: (grip, by) => { if (!desk.need().grips.some((g) => same(g, grip))) throw new Error(`There is nothing to drag like ${JSON.stringify(grip)}; see tailor.grips`); return told(desk.pull(grip, by)); },
        worn,
        /** Shows 'pattern', 'cloth', 'sewing', or the figure from 'front', 'side', 'back' or degrees; with `path` writes it as a PNG. `strain` colours the cloth by how it pulls. */
        view: async (what = 'front', { path, strain, ...size } = {}) => {
            if (['pattern', 'cloth', 'sewing'].includes(what)) { turnTo(what); if (path) { if (what === 'sewing') throw new Error('The steps are text and drawings: tailor.save(\'steps.html\') writes them'); canvasPng(el[what].querySelector('canvas'), path); } return `The ${what}${path ? `, in ${path}` : ''}`; }
            const turn = typeof what === 'number' ? what : { front: 0, side: 90, back: 180 }[what];
            if (turn === undefined) throw new Error(`There is no view "${what}"; there are pattern, cloth, sewing, front, side, back, or degrees`);
            const report = await worn();
            if (strain !== undefined && el.strain.checked !== !!strain) { el.strain.checked = !!strain; el.strain.onchange(); }
            space.turning = el.turning.checked = false;
            space.face(-turn * Math.PI / 180);
            space.frame();
            if (path) writePng(path, space.picture(size));
            return `${typeof what === 'number' ? `${what} degrees` : `From the ${what}`}${path ? `, in ${path}` : ''}. ${report && report.words.length ? report.words.join('. ') : 'It neither pulls nor sags'}.`;
        },
        open: load, save: store, undo: () => step(-1), redo: () => step(1),
    };
}
