// dash.js — what one who drives an engine sees of it: how fast one goes, in
// which gear, how high if one flies, and its revs on a line that ends in red; or
// how high a crane's hook is, and what hangs on it; or how far off what a gun
// shoots comes down, and whether it is loaded.

const $ = (id) => document.getElementById(id);

/** The dash of `self` (self.js): { update() }. It is there while what one drives has an engine. */
export function createDash(self) {
    let shown = false, told = '', at = -1;
    /** `now`, how much, of what and one thing more, with bars between; and its line as long as `share` has it. */
    const show = (now, share, red) => {
        if (now !== told) { told = now; [$('speed').textContent, $('unit').textContent, $('gear').textContent] = now.split('|'); }
        if (share !== at) { at = share; $('revs').style.width = `${100 * share}%`; $('revs').classList.toggle('red', red); }
    };
    return {
        update() {
            const it = self.engine;
            if (!!it !== shown) $('dash').classList.toggle('shown', shown = !!it);
            if (!it) return;
            if (it.laid) { const { far, ready } = it.laid; show(`${Math.round(far)}|m off|${ready < 1 ? 'loading' : 'loaded'}`, Math.round(50 * ready) / 50, false); return; }
            const { going, run, works, over, hook, forks, aim } = it, { engine } = works;
            const gear = aim ? (aim.ready < 1 ? 'loading' : `gun ${Math.round(aim.far)} m off`) : forks ? `${forks.holds || 'forks'} ${forks.over.toFixed(1)} m up` : hook ? hook.holds || 'nothing on it' : works.flies ? `${Math.round(over)} m up` : (works.gears ?? 1) > 1 ? (run.gear === 0 ? 'reverse' : `gear ${run.gear ?? 1}`) : going < -0.1 ? 'reverse' : '';
            const share = Math.round(100 * Math.min(1, (run.rpm ?? 0) / engine.redline)) / 100;
            show(hook ? `${hook.over.toFixed(1)}|m up|${gear}` : `${Math.round(Math.abs(going) * 3.6)}|km/h|${gear}`, share, share > 0.9);
        },
    };
}
