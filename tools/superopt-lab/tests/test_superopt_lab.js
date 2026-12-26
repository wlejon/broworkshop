// Code Proofs, used: each question asked of its examples and of code typed in,
// the answers held against running the code, and "cannot tell" said when it
// cannot.

import { check, clickOn, done, eq, frames, q, shot, test, text, typeInto } from '/lib/kit/test.js';
import { breaks, compare, simpler } from '/app/ask.js';
import { load, state } from '/app/main.js';

const answer = () => text('#reply h1');
const example = (name) => { clickOn('#examples'); frames(2); const b = [...q('#menu').querySelectorAll('*')].find((x) => x.textContent.trim() === name); check(b, `an example ${name}`); b.click(); frames(2); };
const ask = (name) => { [...q('#questions').children].find((b) => b.textContent === name).click(); frames(2); };

frames(3);
test('one number in four billion', () => {
    eq(answer(), 'Not the same: −2147483648 gives 2147483647 and −2147483648');
    eq(q('#reply tr.here').children[0].textContent, '−2147483648');
});
shot('same');
test('proven the same', () => { example('The same without an if'); eq(answer(), 'The same, for every number'); });
test('of two numbers', () => {
    example('The middle of two numbers');
    const [x, y] = state.result.at;
    check(((x & y) + ((x ^ y) >> 1)) !== ((x + y) >> 1), 'they differ there');
    check(/times in 100/.test(text('#reply p')), text('#reply p'));
});
shot('two');
test('typed in, and asked with a click', () => {
    load(['function f(x) { return x + 1 | 0; }', 'function g(x) { return x + 2 | 0; }']);
    check(/^Not the same/.test(answer()));
    typeInto('#second', ' ');
    check(q('#reply').classList.contains('old'), 'the answer is of the code before');
    q('#second').value = 'function g(x) { return 1 + x | 0; }';
    clickOn('#ask');
    eq(answer(), 'The same, for every number');
    check(!q('#reply').classList.contains('old'));
});
test('what cannot be told is said', () => {
    eq(compare('function a(x) { return Math.sin(x); }', 'function b(x) { return Math.sin(x) + 0; }').answer, 'unsure');
    eq(compare('function a(x) { return Math.sin(x); }', 'function b(x) { return Math.cos(x); }').answer, 'differ', 'found by trying');
});
test('zero and minus zero', () => {
    load(['function sum(x) { let s = 0; for (let i = 0; i < (x & 15); i++) s += i; return s; }', 'function quick(x) { const n = x & 15; return n * (n - 1) / 2; }']);
    check(/gives 0 and −0$/.test(answer()), answer());
});
test('mistakes in the code', () => {
    load(['function f(x) { return x +; }', 'function g(x) { return x; }']);
    check(/cannot be read/.test(answer()), answer());
    load(['function f() { return 1; }', 'function g(x) { return x; }']);
    check(/needs a number/.test(answer()), answer());
});

test('does it undo', () => {
    ask('Does it undo?');
    const [x] = state.result.at;
    check(((((x * 3) | 0) / 3) | 0) !== x && /^No: /.test(answer()), answer());
    example('Scramble and back');
    eq(answer(), 'Yes, for every number');
});

test('what goes wrong', () => {
    ask('Can it go wrong?');
    eq(answer(), 'Yes, in 2 ways');
    eq(state.result.troubles.map((t) => t.what).sort(), ['divides by zero', 'reads past the end of a list']);
    check(state.result.ways.some((v) => v.args[0] === 0x1337BEEF), 'the secret number is found');
    check(q('#second').hidden, 'one function');
});
shot('wrong');
test('nothing wrong', () => { example('Adding, with limits'); eq(answer(), 'Nothing found that goes wrong'); eq(breaks('function f(x) { return 1 / x; }').troubles[0].args, [0]); });

test('simpler', () => {
    ask('Can it be simpler?');
    check(/^Yes: \d+ steps become \d+$/.test(answer()) && state.result.differ === 0, answer());
    eq(document.querySelectorAll('.pair pre').length, 2);
});
shot('simple');
test('line by line, and used', () => {
    example('Which tile');
    check(state.result.changes.length >= 2 && state.result.differ === 0);
    clickOn('#use');
    check(!/Math\.pow/.test(q('#first').value), q('#first').value);
    eq(simpler('function f(x) { return x; }').source, null);
});
test('each question keeps its code', () => { ask('Are they the same?'); check(/function f\(\)/.test(q('#first').value)); });
done();
