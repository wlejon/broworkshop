// Long work in steps: all of it is done, what it makes is handed over as it comes, and what is asked for first comes first.
import { done, eq, test } from '/lib/kit/test.js';
import { steps, whole } from '/lib/kit/steps.js';

function* count(n, to = []) { for (let i = 0; i < n; i++) { to.push(i); yield i; } return n; }
let over = false; const got = [], seen = [], run = steps();
test('all at once, for where nobody waits', () => eq(whole(count(4)), 4));
Promise.all([run(count(5), (v) => got.push(v)), run(count(3, seen)), run([].values())]).then((r) => { over = r; });
assert(waitUntil(() => over, 5000), 'several at once come to their ends');
test('each comes to its end with its answer, and hands over what it makes', () => { eq(over, [5, 3, undefined]); eq(got, [0, 1, 2, 3, 4]); eq(seen, [0, 1, 2]); });
const order = []; let last = false; run((function* () { order.push('a'); yield; order.push('b'); yield; order.push('c'); })()).then(() => { last = true; }); run.first((function* () { order.push('now'); yield; order.push('now too'); })());
assert(waitUntil(() => last, 5000), 'done');
test('what somebody is looking at goes before the rest', () => eq(order, ['a', 'now', 'now too', 'b', 'c']));
let fell = null; run((function* () { yield; throw new Error('no'); })()).catch((e) => { fell = e.message; });
assert(waitUntil(() => fell, 5000), 'an error comes to whoever asked'); done();
