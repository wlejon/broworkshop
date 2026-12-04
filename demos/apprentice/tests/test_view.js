// The page: a lesson from the skirmisher, the apprentice learning it, and the
// two playing the same waves side by side.
import { check, test, done, text, setValue, simUntil, shot } from "/lib/kit/test.js";
import { app, teach, learn, watch } from "/app/main.js";

test('teach, learn, watch', () => {
    setValue('#teacher', 'skirmisher');
    teach(false);
    simUntil(() => false, 12000);
    shot('lesson');
    while (app.mode === 'teach') simUntil(() => app.mode !== 'teach', 4000);
    console.log(text('#status'));
    learn();
    console.log(text('#learn-note'));
    check(app.learned && app.learned.STRAFE > 0.6, 'it learned to circle wide: ' + (app.learned && app.learned.STRAFE.toFixed(2)));
    watch();
    simUntil(() => false, 16000);
    shot('side-by-side');
    check(app.left.t > 10 && app.right.t > 10, 'both played');
});

done('apprentice view');
