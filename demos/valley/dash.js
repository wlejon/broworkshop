// dash.js — what one who drives an engine sees of it: how fast one goes, in
// which gear, how high if one flies, and its revs on a line that ends in red; or
// how high a crane's hook is, and what hangs on it.

const $ = (id) => document.getElementById(id);

/** The dash of `self` (self.js): { update() }. It is there while what one drives has an engine. */
export function createDash(self) {
    let shown = false, told = '', at = -1;
    return {
        update() {
            const it = self.engine;
            if (!!it !== shown) $('dash').classList.toggle('shown', shown = !!it);
            if (!it) return;
            const { going, run, works, over, hook } = it, { engine } = works;
            const gear = hook ? hook.holds || 'nothing on it' : works.flies ? `${Math.round(over)} m up` : (works.gears ?? 1) > 1 ? (run.gear === 0 ? 'reverse' : `gear ${run.gear ?? 1}`) : going < -0.1 ? 'reverse' : '';
            const now = hook ? `${hook.over.toFixed(1)}|m up|${gear}` : `${Math.round(Math.abs(going) * 3.6)}|km/h|${gear}`, share = Math.round(100 * Math.min(1, (run.rpm ?? 0) / engine.redline)) / 100;
            if (now !== told) { told = now; [$('speed').textContent, $('unit').textContent, $('gear').textContent] = now.split('|'); }
            if (share !== at) { at = share; $('revs').style.width = `${100 * share}%`; $('revs').classList.toggle('red', share > 0.9); }
        },
    };
}
