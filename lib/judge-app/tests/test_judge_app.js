// The judge of apps: a small app is built in the page with one fault at a time, and each is found; without one, nothing is.
import { check, eq, test, done } from '/lib/kit/test.js';
import { judgeApp, textOf } from '/lib/judge-app/index.js';

const SMALL = [[1280, 720]], home = document.body.innerHTML;
const CSS = '* { box-sizing: border-box; } body { margin: 0; height: 100vh; overflow: hidden; background: #ffffff; color: #111111; font: 15px sans-serif; } button { min-height: 28px; padding: 4px 12px; border: 1px solid #555555; background: #eeeeee; color: #111111; font: inherit; } h1 { margin: 0; font-size: 28px; } input { height: 28px; border: 1px solid #555555; background: #ffffff; color: #111111; font: inherit; } button:focus-visible, input:focus-visible { outline: 3px solid #0044cc; } header { display: flex; gap: 12px; padding: 12px; } main { padding: 12px; }';
/** An app of a heading and a button, and what is given. */
function app(body, css = '') {
    document.body.innerHTML = `<style>${CSS} ${css}</style><header><h1>Lists</h1><button id="go">Go on</button></header><main>${body}</main>`;
    flush();
}
/** What is found, by fault; notes too where they are asked for. */
async function found(body, css, { auto = false, notes = false, states = { it: () => {} }, wire, ...options } = {}) {
    app(body, css);
    wire?.();
    const r = await judgeApp({ sizes: SMALL, auto, states, ...options });
    return r.faults.filter((f) => notes || f.severity !== 'note');
}
const only = async (fault, ...args) => (await found(...args)).filter((f) => f.fault === fault);
const said = (list) => JSON.stringify(list.map((f) => [f.severity, f.fault, f.what]));

await test('a sound app has nothing, looked at in every way', async () => {
    const f = await found('<p>Two lists, and nothing in them yet.</p><label>Name <input id="n"></label>', '', { auto: true });
    eq(f.length, 0, said(f));
});

await test('text cut off, in dots, hidden, and past the window', async () => {
    const cut = await only('cut', '<p class="a">One line that is longer than its box is</p>', '.a { width: 100px; overflow: hidden; white-space: nowrap; }');
    check(cut.length === 1 && cut[0].severity === 'error' && cut[0].selector === 'p.a', `cut off: ${said(cut)}`);
    const dots = (title) => found(`<p class="a"${title}>One line that is longer than its box is</p>`, '.a { width: 100px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }', { notes: true, only: ['cut'] });
    const f = await dots('');
    check(f.length === 1 && /ends in dots/.test(f[0].what) && f[0].severity === 'note', `in dots: ${said(f)}, ${['scrollWidth', 'clientWidth'].map((k) => `${k} ${document.querySelector('.a')[k]}`)}`);
    eq(await dots(' title="One line that is longer than its box is"'), []);
    const hidden = await only('cut', `<div class="a">${'<p>A line</p>'.repeat(12)}</div>`, '.a { height: 100px; overflow: hidden; }');
    check(hidden.some((x) => /does not scroll/.test(x.what)), `hidden: ${said(hidden)}`);
    eq(await only('cut', `<div class="a">${'<p>A line</p>'.repeat(12)}</div>`, '.a { height: 100px; overflow: auto; }'), []);
    const low = await only('cut', '<p class="a">Under the edge</p>', '.a { margin-top: 900px; }');
    check(low.length === 1 && /lower edge/.test(low[0].what), `under the edge: ${said(low)}`);
    eq(await only('cut', '<div class="a"><p>A drawer that is put away</p></div>', '.a { position: fixed; top: 0; right: -300px; width: 300px; }'), []);
});

await test('one thing over another, and what has a ground may lie over', async () => {
    const two = '<p class="a">The first words here</p><div class="b">Other words over them</div>';
    check((await only('over', two, '.a { margin: 0; } .b { margin-top: -16px; }')).length > 0, 'text on text');
    eq(await only('over', two, '.b { position: absolute; left: 0; top: 62px; width: 400px; height: 200px; background: #dddddd; } .a { margin: 0; }'), []);
    const f = await only('over', '<button id="x">Under</button><div class="b"></div>', '.b { position: absolute; left: 0; top: 62px; width: 400px; height: 200px; background: #dddddd; }');
    check(f.length === 1 && /cannot be pressed/.test(f[0].what), said(f));
});

await test('names, contrast, small things', async () => {
    const f = await found('<button id="a"></button><button id="b">\u25b6</button><button id="c" title="Play">\u25b6</button><input id="d"><input id="e" placeholder="Name"><p class="p">Pale</p>', '.p { color: #bbbbbb; }'), of = (k) => f.filter((x) => x.fault === k);
    check(of('label').some((x) => /#a/.test(x.what) && x.severity === 'error') && of('label').some((x) => /#d|placeholder/.test(x.what)), said(f));
    eq(of('contrast').length, 1, said(f));
    check((await only('target', '<button class="t" title="One">1</button><button class="t" title="Two">2</button>', '.t { width: 14px; height: 14px; min-height: 0; padding: 0; border: 0; font-size: 11px; }')).length === 1, 'small to press');
});

await test('the keyboard: what it misses, what does not show it, what keeps it', async () => {
    const f = await found('<div class="d">Press me</div><button id="z" tabindex="0">Plain</button>', '.d { cursor: pointer; width: 100px; } #z:focus, #z:focus-visible { outline: none; }', { auto: true });
    check(f.some((x) => x.fault === 'keys' && /not come to with the keyboard/.test(x.what)), said(f));
    check(f.some((x) => x.fault === 'focus' && /Plain/.test(x.what)), said(f));
    const trap = await only('keys', '<button id="k">Keeps it</button><button id="l">After</button>', '', { auto: true, wire: () => document.getElementById('k').addEventListener('keydown', (e) => { if (e.key === 'Tab') e.preventDefault(); }) });
    check(trap.some((x) => x.severity === 'error' && /does not let go/.test(x.what)), said(trap));
});

await test('dialogs: opened by themselves, looked at alone, closed', async () => {
    const wire = (escape) => () => {
        const o = document.getElementById('o');
        o.onclick = () => {
            const d = document.createElement('div');
            d.id = 'dialog'; d.setAttribute('role', 'dialog'); d.style.cssText = 'position:fixed;left:300px;top:200px;width:300px;height:160px;background:#ffffff;border:1px solid #333333;padding:12px;';
            d.innerHTML = '<p>What is it called?</p><label>Name <input></label><button class="no">Cancel</button><p style="color:#cccccc">Pale in here</p>';
            document.body.append(d); d.querySelector('input').focus();
            d.querySelector('.no').onclick = () => d.remove();
            if (escape) d.addEventListener('keydown', (e) => { if (e.key === 'Escape') d.remove(); });
        };
    };
    const good = await found('<button id="o">Rename...</button>', '', { auto: true, wire: wire(true) });
    eq(good.map((f) => [f.fault, f.states]), [['contrast', ['open Rename...']]], said(good));
    check(!document.getElementById('dialog'), 'it is closed again');
    check((await only('dialog', '<button id="o">Rename...</button>', '', { auto: true, wire: wire(false) })).some((f) => /not closed by Escape/.test(f.what)), 'without Escape');
});

await test('scrolling in scrolling, and a status nobody sees', async () => {
    const f = await only('scroll', `<div class="a"><div class="b">${'<p>A line</p>'.repeat(40)}</div><p>End</p></div>`, '.a { height: 300px; overflow: auto; } .b { height: 290px; overflow: auto; }');
    check(f.length === 1 && /wheel/.test(f[0].what), said(f));
    check((await only('status', '<div id="status" role="status">Could not be saved</div>', '#status { display: none; }')).length === 1, 'hidden');
    eq(await only('status', '<div id="status" role="status">Saved</div>'), []);
});

await test('states of one\u2019s own, what is meant to be so, and what cannot be reached', async () => {
    const go = { go: () => { document.querySelector('.a').style.color = '#cccccc'; }, back: () => { document.querySelector('.a').style.color = ''; } };
    const f = await found('<p class="a">Words</p>', '', { states: { before: () => {}, pale: go } });
    eq(f.map((x) => x.states), [['pale']], said(f));
    eq(await found('<p class="a">Words</p>', '', { states: { pale: go }, fine: [{ fault: 'contrast', selector: '.a' }] }), []);
    app('<p>x</p>');
    const r = await judgeApp({ sizes: SMALL, auto: false, states: { broken: () => { throw new Error('no such list'); }, slow: async () => { await null; } } });
    eq([r.left, r.looked], [[{ state: 'broken', why: 'no such list' }], ['slow']]);
    check(/not seen  broken: no such list/.test(textOf(r)), r.text);
    let wrong = '';
    try { await judgeApp({ only: ['ugly'] }); } catch (e) { wrong = e.message; }
    check(/no fault is called ugly/.test(wrong), wrong);
});

document.body.innerHTML = home;
done('judge-app');
