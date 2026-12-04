// The voice, fitted to each target, comes much closer to it than as written,
// and finds the stand-ins' own pitch.
import { check, test, done } from "/lib/kit/test.js";
import { TARGETS } from "/app/targets.js";
import { prepare, fit } from "/app/match.js";

for (const id of Object.keys(TARGETS)) {
    test('fitting the voice to the ' + TARGETS[id].label, () => {
        const t0 = Date.now();
        const p = fit(prepare(id));
        const r = p.result;
        console.log(`${id}: ${r.evaluations} renders in ${Date.now() - t0} ms; distance ${p.compareStart.score.toFixed(3)} as written -> ${p.compareFitted.score.toFixed(3)} fitted` +
            ` (envelope ${p.compareFitted.envelope.toFixed(3)}, spectrum ${p.compareFitted.spectrum.toFixed(3)}, tonality ${p.compareFitted.tonality.toFixed(3)}); pitch ${r.params['res.freq'].toFixed(1)} Hz`);
        check(p.compareFitted.score < p.compareStart.score * 0.5, 'fitting halves the distance at least');
        const fromGuess = bro.ear.compare(p.graph.render({ seed: 1, params: p.guess }), p.clip).score;
        console.log(`  the measured guess alone: ${fromGuess.toFixed(3)}`);
        check(p.compareFitted.score <= fromGuess, 'and improves on the guess it started from');
    });
}

test('the stand-ins pitch', () => {
    const knock = fit(prepare('knock'));
    check(Math.abs(Math.log(knock.result.params['res.freq'] / 310)) < 0.05, 'knock at 310 Hz: ' + knock.result.params['res.freq'].toFixed(1));
});

done('sound-match');
