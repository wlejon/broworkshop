// Apprentice: Verified Reflex LM + GPU .bk rollout fusion + zero-disk DAgger
// online training (initReflexCheckpoint / loadReflex / loadReflexTrainer /
// syncToModel / createVerifiedValidator / scoreCandidates).
//
//   scripts/validate.sh demos/apprentice
import { check, test, done, setValue, frames, skip } from "/lib/kit/test.js";
import { play } from "/app/arena.js";
import { STYLES } from "/app/styles.js";
import { pack } from "/app/learn.js";
import {
    reflexAvailable, createReflexApprentice, fitReflexDagger, reflexPolicy,
} from "/app/reflex_learn.js";
import { app, teach, learn, watch } from "/app/main.js";

if (!reflexAvailable()) skip('bro.lm Reflex / SMT / SharedBuffer unavailable');

let reflex = null;
let fitRes = null;

test('online GPU DAgger trains Reflex LM from teacher play and syncs zero-disk D2D', () => {
    const lesson = play(1, STYLES.kiter.make(), 45).rows;
    const packed = pack(lesson);
    check(packed.n >= 100, 'recorded teacher moments: ' + packed.n);

    reflex = createReflexApprentice();
    fitRes = fitReflexDagger(reflex, packed, { steps: 28 });
    check(fitRes.synced === true, 'trainer.syncToModel(model) synced live on GPU');
    check(fitRes.finalLoss < fitRes.initialLoss * 0.65,
        `DAgger loss dropped: ${fitRes.initialLoss.toFixed(4)} -> ${fitRes.finalLoss.toFixed(4)}`);
});

test('SMT-verified + GPU-rollout-fused Reflex policy plays skirmish with 0 safety violations', () => {
    const res = play(7, reflexPolicy(reflex, fitRes)(), 30);
    check(reflex.stats.ticks > 100, 'reflex ticks executed: ' + reflex.stats.ticks);
    check(reflex.stats.violations === 0, 'formal SMT violations: ' + reflex.stats.violations);
    check(res.t > 10, 'reflex survived skirmish time=' + res.t + 's (smtBlocked=' + reflex.stats.smtBlocked + ')');
});

test('UI learner=reflex flow runs teach -> learn -> watch cleanly', () => {
    setValue('#teacher', 'kiter');
    setValue('#learner', 'reflex');
    teach(true);
    learn();
    check(app.reflexFit && app.reflexFit.synced === true, 'UI Reflex DAgger fit synced');
    watch();
    frames(16);
    check(app.left && app.right && app.right.t > 0.2, 'side-by-side verified reflex watch running');
});

done('apprentice reflex dagger');
