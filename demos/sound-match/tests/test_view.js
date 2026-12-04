// The page: the knock as loaded, then the chime recording matched (the
// search running on its own thread while the page pumps).
import { check, test, done, setValue, pumpUntil, shot } from "/lib/kit/test.js";
import { app, load, match } from "/app/main.js";

test('knock, as measured', () => {
    check(app.p.compareGuess.score < app.p.compareStart.score, 'the measurement alone comes closer');
    shot('knock-loaded');
});

test('the chime, searched', () => {
    setValue('#target', 'chime');
    load('chime');
    match();
    check(pumpUntil(() => !app.job && app.p.result, 120000), 'the search finished');
    console.log(document.getElementById('status').textContent);
    check(app.generations > 5, 'progress reported per generation');
    check(app.p.compareFitted.score < app.p.compareGuess.score, 'the search improved on the measured guess');
    shot('chime-searched');
});

done('sound-match view');
