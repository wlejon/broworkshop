// The lab as it opens: fitted, a row thrown and called; then the aim at the
// first box, its three throws landing as the rule said.
import { check, test, done, text, clickOn, waitFor, simUntil, shot } from "/lib/kit/test.js";

test('the lab fits and throws a row on opening', () => {
    waitFor(() => text('#s-fit-usual') !== '—', 'the fit', 60000);
    console.log('as written ' + text('#s-hand-usual') + ' / ' + text('#s-hand-big') + ', fitted ' + text('#s-fit-usual') + ' / ' + text('#s-fit-big'));
    simUntil(() => false, 400);
    shot('row-flying');
    check(simUntil(() => text('#row-score').includes('/'), 6000), 'the row settled: ' + text('#row-score'));
    console.log('row: ' + text('#row-score'));
    shot('row-settled');
});

test('aiming at the first box', () => {
    clickOn('#aim');
    console.log(text('#status'));
    check(text('#status').includes('tipping speed'), 'the rule has a tipping speed for it');
    check(simUntil(() => text('#row-score').includes('/'), 6000), 'the aimed throws settled');
    console.log('aim: ' + text('#row-score'));
    shot('aimed');
});

done('hunch-lab view');
