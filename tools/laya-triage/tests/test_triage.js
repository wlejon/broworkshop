// Triage on the real model (GPU): files of messages are read, the samples land
// on the right piles, a pasted one is sorted, one is moved by hand, piles and
// marks are changed, another language is read, and the table is saved.
// Run: scripts/validate.sh --ml tools/laya-triage

import { check, eq, test, done, waitFor, clickOn, setValue, text, q, shot, skip } from "/lib/kit/test.js";
import { canRun, loaded, modelsHere } from "/app/lib/model.js";
import { csvRows, readMessages } from "/app/lib/messages.js";
import { SAMPLES } from "/app/lib/samples.js";
import { UNSURE, readerOf } from "/app/lib/sorting.js";
import { desk, openFile, prefs } from "/app/lib/app.js";

const fs = require('fs'), os = require('os');
const cards = (pile) => [...q(`[data-pile="${pile}"]`).querySelectorAll('.card')].map((c) => c.textContent);
const idle = () => !desk.busy;
const settle = (what) => { waitFor(idle, what, 120000); check(!desk.error, desk.error); flush(); };

test('a table: quotes, lines in a cell, its message column', () => {
    eq(csvRows('a;b\n"x;""y""\nz";2\n'), [['a', 'b'], ['x;"y"\nz', '2']]);
    eq(readMessages('id,Subject,Message\n1,Hi,"One, two"\n2,,Three\n', 'x.csv'), [{ subject: 'Hi', body: 'One, two' }, { subject: '', body: 'Three' }]);
    eq(readMessages('7,this is the long one\n8,and so is this\n', 'x.csv').map((m) => m.body), ['this is the long one', 'and so is this'], 'with no names');
});
test('a text: a message a line, or apart by empty lines', () => {
    eq(readMessages('one\r\ntwo\r\n', 'x.txt').map((m) => m.body), ['one', 'two']);
    eq(readMessages('one\nmore\n\n\ntwo', 'x.txt').map((m) => m.body), ['one\nmore', 'two']);
});
test('which model reads a message', () => {
    for (const t of ['我的 API 密钥昨晚被重新生成了', 'कृपया वापस करें', 'Können Sie uns ein Angebot schicken?', 'Nous avons été facturés deux fois', 'No puedo entrar en mi cuenta', 'Wij kunnen niet inloggen']) eq(readerOf(t), 'multilingual', t);
    for (const t of ['503!', 'Login broken', 'Can you send us a quote?', 'No invoice was sent to me.']) eq(readerOf(t), 'english', t);
    for (const s of SAMPLES) eq(readerOf(s.subject + ' ' + s.body), 'english', s.body);
});
test('it starts with a way in and no model loaded', () => {
    check(!q('#start').hidden && q('#save').disabled);
    check(!loaded.english && !loaded.multilingual);
});
shot('start');

if (!canRun() || !bro.gpu.available || !modelsHere('').english) skip('needs bro.lm, a GPU and the Laya model');
const saved = prefs.snapshot();
try {
    setValue('#sure', '0.5');
    clickOn('#samples');
    settle('samples');
    test('the samples land where they belong', () => {
        eq(desk.items.length, 15);
        check(cards('Billing').some((c) => /Charged twice/.test(c) && /refund/.test(c)), 'billing, marked refund: ' + cards('Billing').join(' | '));
        check(cards('Technical').some((c) => /API down/.test(c) && /urgent/.test(c)), 'the outage, urgent');
        check(cards(UNSURE).some((c) => /something looks off/.test(c)), 'the vague one is for a person');
        check(cards('Sales').some((c) => /120 seats/.test(c)), 'sales: ' + cards('Sales').join(' | '));
        check(cards('Security').some((c) => /two countries/.test(c)), 'security: ' + cards('Security').join(' | '));
        check(/15 sorted/.test(text('#status')), text('#status'));
        for (const p of [UNSURE, ...prefs.data.piles.map((x) => x.name)]) console.log('  ' + p + ': ' + cards(p).length);
    });
    shot('sorted');

    test('more sure, more for you', () => {
        const before = cards(UNSURE).length;
        setValue('#sure', '0.95');
        check(cards(UNSURE).length > before, 'more wait: ' + cards(UNSURE).length);
        check(/\?/.test(cards(UNSURE)[0]), 'with its guess');
        setValue('#sure', '0.5');
        eq(cards(UNSURE).length, before);
    });

    q('#text').value = 'My card was charged twice, I want one of them back.';
    clickOn('#sort');
    settle('pasted');
    test('a pasted one is sorted and shown', () => {
        eq(q('#text').value, '');
        check(!q('#detail').hidden && /charged twice/.test(text('#detail')));
        check(q('#detail').querySelectorAll('.bar').length === 9, 'five piles, four marks');
    });
    test('moved by hand, it stays there', () => {
        setValue('#move', 'Other');
        check(cards('Other').some((c) => /My card was charged/.test(c)));
        setValue('#sure', '0.95');
        check(cards('Other').some((c) => /My card was charged/.test(c)), 'whatever the model is sure of');
        setValue('#sure', '0.5');
    });
    shot('chosen');

    test('a card is dragged to another pile', () => {
        const mid = (el) => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
        const card = [...document.querySelectorAll('[data-pile="Technical"] .card')].find((c) => /CSV export/.test(c.textContent));
        const [x, y] = mid(card), [tx, ty] = mid(q('[data-pile="Sales"] .cards'));
        mouseDown(x, y);
        for (let i = 1; i <= 6; i++) { mouseMove(x + (tx - x) * i / 6, y + (ty - y) * i / 6); flush(); }
        mouseUp(tx, ty);
        flush();
        check(cards('Sales').some((c) => /CSV export/.test(c)), 'on Sales: ' + cards('Sales').join(' | '));
    });

    clickOn('[data-pile="Other"] header button');
    waitFor(() => document.querySelector('form'), 'dialog');
    const field = () => [...document.querySelectorAll('form input')].filter((i) => i.type !== 'checkbox');
    setValue(field()[0], 'Praise');
    setValue(field()[1], 'thanks, compliments, kind words');
    clickOn('form button.main, form button[type=submit]');
    waitFor(() => prefs.data.piles.some((p) => p.name === 'Praise'), 'renamed');
    settle('sorted again');
    test('a pile given another name and meaning sorts again', () => {
        check([...cards('Praise'), ...cards(UNSURE)].some((c) => /Nice work/.test(c)), cards('Praise').join(' | '));
        check(cards('Praise').some((c) => /My card was charged/.test(c)), 'what was put there went along');
    });

    const table = os.tmpdir() + '/bro-triage-' + Date.now() + '.csv';
    test('the table is saved', () => {
        setPickedFiles(table);
        clickOn('#save');
        const rows = csvRows(fs.readFileSync(table, 'utf8').slice(1));
        eq(rows[0], ['Pile', 'Subject', 'Message', 'urgent', 'refund', 'leaving', 'upset']);
        eq(rows.length, 17);
        check(rows.some((r) => r[0] === 'Praise' && /My card/.test(r[2])));
    });

    if (modelsHere('').multilingual) {
        const file = os.tmpdir() + '/bro-triage-' + Date.now() + '.txt';
        fs.writeFileSync(file, '能给我们 120 个席位的年度方案报价吗？\nNous avons été facturés deux fois en mars, merci de nous rembourser.\nJemand hat mein Passwort geändert und ich komme nicht mehr in mein Konto.\nThe login page shows an error 500 since this morning.\n');
        check(!loaded.multilingual, 'not needed until now');
        openFile(file);
        settle('other languages');
        fs.unlinkSync(file);
        test('other languages go to the model that reads them', () => {
            check(loaded.english && loaded.multilingual);
            check(cards('Sales').some((c) => /席位/.test(c)), 'the quote: ' + cards('Sales').join(' | '));
            check(cards('Billing').some((c) => /facturés/.test(c)), 'the French refund');
            check(cards('Security').some((c) => /Passwort/.test(c)), 'the German password');
            check(cards('Technical').some((c) => /error 500/.test(c)), 'the English one among them');
        });
        shot('languages');
    }
    fs.unlinkSync(table);
    test('Clear', () => {
        setDialogAnswer(true);
        clickOn('#empty');
        eq(desk.items.length, 0);
        check(!q('#start').hidden);
    });
} finally {
    prefs.restore(saved);
}
done();
