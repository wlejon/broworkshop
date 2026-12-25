// The page with servers of its own on this machine: signing in, reading,
// answering, invitations, the calendar, attachments, rules, sending later, the
// search and an agent's calls; and that nothing is sent before the click on
// Send. Run: scripts/validate.sh --tests apps/mail

import { check, eq, text, q, clickOn, setValue, press, shot } from '/lib/kit/test.js';
import { app } from '/app/main.js';
import { savedAccounts, rulesOf } from '/app/settings.js';
import { Servers, until, pass } from './servers.js';

const mail = require('mail');
const calendar = require('calendar');

const ME = 'ann@example.com';
const servers = new Servers();
const now = Date.now(), minutes = (n) => new Date(now - n * 60000);
const first = mail.build({ from: 'Bob <bob@example.com>', to: [ME, 'cy@example.com'], subject: 'Lunch', text: 'Shall we eat at noon?', date: minutes(50) });
const mine = mail.build({ from: ME, to: 'bob@example.com', subject: 'Re: Lunch', text: 'Where?', date: minutes(40), inReplyTo: first.messageId, references: first.messageId });
const second = mail.build({
    from: 'Bob <bob@example.com>', to: ME, subject: 'Re: Lunch', text: 'At the harbour.\n\nOn 24 Dec 2026, Ann wrote:\n> Where?', date: minutes(30),
    inReplyTo: mine.messageId, references: [first.messageId, mine.messageId],
});
const noon = new Date();
noon.setHours(12, 0, 0, 0);
const meeting = calendar.event({ summary: 'Harbour tour', start: noon, duration: 'PT1H', uid: 'tour@example.com', organizer: 'Dee <dee@example.com>', attendees: [ME] });
const asked = mail.build({ ...calendar.invite(meeting), date: minutes(10) });

const rows = () => Array.from(document.querySelectorAll('.talk'));
const row = (word) => rows().find((r) => r.textContent.includes(word));
const inbox = (word) => servers.folders.get('INBOX').find((m) => m.parsed.subject.includes(word) && !m.flags.has('\\Seen'));
const idles = () => until(() => servers.waiting && servers.waiting.folder === 'INBOX', 'the account waits for mail');
const planned = () => Array.from(servers.events.values()).join('');
const find = (words) => { setValue('#words', words); q('#words').focus(); press('Enter'); };

// Accounts of this test's own servers, which a run that was broken off can
// have left. No other account is touched.
const ours = (a) => a.user === ME && [a.imap, a.smtp].every((s) => String(s).startsWith('127.0.0.1:'));
const clean = () => { for (const a of savedAccounts().filter(ours)) app.forget(a.id); };

/** What a promise answers; it throws what the promise does. */
function wait(promise, what) {
    let done = null;
    promise.then((value) => { done = { value }; }, (error) => { done = { error }; });
    until(() => done, what);
    if (done.error) throw done.error;
    return done.value;
}
function fails(promise, what) {
    try { wait(promise, what); } catch (e) { return e.message; }
    throw new Error('it did not fail: ' + what);
}

function signIn(where, before) {
    if (before.length) clickOn('#add');     // (the first account is asked for by itself)
    setValue('#address', ME);
    eq(q('#imap').value, 'imap.example.com', 'the likely server');
    setValue('#imap', where.imap);
    setValue('#smtp', where.smtp);
    setValue('#dav', where.dav);
    setValue('#person', 'Ann');
    setValue('#password', 'wrong');
    clickOn('#sign-in');
    until(() => /does not accept/.test(text('#account .wrong')), 'a wrong password is said so');
    setValue('#password', 'secret');
    clickOn('#sign-in');
    until(() => rows().length === 2, 'the conversations are there');
    const fresh = () => savedAccounts().find((a) => !before.includes(a.id));
    until(fresh, 'the account is remembered');
    const added = fresh();
    check(ours(added) && !JSON.stringify(added).includes('secret') && !('pass' in added), 'without its password');
    check(row('Lunch').textContent.includes('(3)'), 'what was sent belongs to the conversation');
    check(row('Lunch').classList.contains('new'), 'it has something new');
    eq(text('.unread'), '2', 'how many are unread');
    until(() => text(row('Lunch').querySelector('.start')) === 'At the harbour.', 'how the newest begins, without what it answers');
    shot('inbox');
    return added;
}

function reading() {
    clickOn(row('Lunch'));
    until(() => /At the harbour\./.test(text('#thread')), 'the newest is open');
    check(!Array.from(document.querySelectorAll('.inside')).some((b) => /Where\?/.test(b.textContent)), 'and the rest folded, the quote too');
    until(() => !inbox('Re: Lunch'), 'it is read now');
    until(() => !row('Lunch').classList.contains('new'), 'and shown so');
    until(() => text('.unread') === '1', 'one fewer is unread');
    eq(Array.from(document.querySelectorAll('.letter > header b'), (b) => b.textContent), ['Bob', 'me', 'Bob']);
}

function answering() {
    clickOn('.letter:last-of-type .reply');
    eq(q('#c-to').value, 'Bob <bob@example.com>');
    eq(q('#c-subject').value, 'Re: Lunch');
    setValue('#c-text', 'I will be there.');
    q('#c-to').focus();
    press('Enter');
    q('#c-subject').focus();
    press('Enter');
    pass(300);
    eq(servers.sent.length, 0, 'nothing is sent before the click');
    shot('answering');
    clickOn('#c-send');
    until(() => q('#compose').hidden, 'it goes');
    eq(servers.sent.length, 1, 'once');
    const [sent] = servers.sent;
    eq([sent.to, sent.message.text.trim(), sent.message.inReplyTo], [['bob@example.com'], 'I will be there.', [second.messageId]], 'as it was written');
    eq(servers.folders.get('Sent').length, 2, 'a copy is kept');
    until(() => row('Lunch').textContent.includes('(4)'), 'and shown');
    until(() => text(row('Lunch').querySelector('.start')) === 'I will be there.', 'with how it begins');
    check(!document.querySelector('.letter:last-of-type .rule-for'), 'and no rule is offered for one of your own');
    until(() => /I will be there\./.test(text('.letter:last-of-type .text')), 'under the conversation that is open too');
    check(servers.folders.get('INBOX').some((m) => m.flags.has('\\Answered')), 'the mail is marked as answered');
}

function invitation() {
    clickOn(row('Harbour tour'));
    until(() => document.querySelector('.invite .accepted'), 'the invitation');
    clickOn('.invite .accepted');
    eq(q('#c-to').value, 'Dee <dee@example.com>');
    pass(300);
    eq(servers.sent.length, 1, 'an answer waits for its click too');
    setValue('#c-text', 'Gladly.');
    clickOn('#c-discard');
    check(!q('#compose').hidden, 'what was written is not lost by one click');
    clickOn('#c-discard');
    check(q('#compose').hidden, 'but by a second');
    clickOn('.invite .add-event');
    until(() => /Harbour tour/.test(text('#days')), 'it is in the calendar');
    check(!/ATTENDEE|ORGANIZER/.test(planned()), 'without the people in it');
    setValue('#plan-what', 'Dentist');
    setValue('#plan-from', '15:00');
    clickOn('#plan-add');
    until(() => /Dentist/.test(text('#days')), 'a new event');
    shot('calendar');
}

function drafting() {
    clickOn('#write');
    setValue('#c-to', 'eve@example.com');
    setValue('#c-bcc', 'fay@example.com');
    setValue('#c-subject', 'Later');
    clickOn('#c-draft');
    until(() => q('#compose').hidden, 'a draft is saved');
    const [draft] = servers.folders.get('Drafts');
    eq([draft.parsed.subject, draft.parsed.bcc.map((a) => a.address)], ['Later', ['fay@example.com']], 'all of it');
    eq(text('#notice-text'), 'Saved among the drafts.');
    check(q('#notice').classList.contains('done'), 'which is no warning');
}

// Without a subject it asks once.
function bare() {
    const count = servers.sent.length;
    clickOn('#write');
    setValue('#c-to', 'gil@example.com');
    setValue('#c-text', 'No subject here');
    clickOn('#c-send');
    until(() => /no subject/.test(text('#compose')), 'it says that there is no subject');
    eq([servers.sent.length, document.activeElement.id], [count, 'c-subject'], 'and has not sent it');
    clickOn('#c-send');
    until(() => q('#compose').hidden, 'the second click sends it');
    eq(servers.sent.length, count + 1);
}

// Mail closed with a mail half written: it is there again, and gone once it is discarded.
function unfinished(added) {
    clickOn('#write');
    setValue('#c-to', 'eve@');
    setValue('#c-text', 'Half a letter');
    app.compose.files.push({ filename: 'a.txt', content: new TextEncoder().encode('x') });
    until(() => app.outbox.unfinished(added.id), 'it is kept as it is written');
    eq(app.outbox.items.filter((i) => i.account === added.id).length, 0, 'not among the mail that waits');
    q('#compose').hidden = true;     // (as after a start)
    app.goOn(app.open.get(added.id));
    eq([q('#compose').hidden, q('#c-to').value, q('#c-text').value, app.compose.files.map((a) => a.filename)], [false, 'eve@', 'Half a letter', ['a.txt']]);
    clickOn('#c-discard');
    check(!q('#compose').hidden, 'one click does not lose it');
    clickOn('#c-discard');
    eq([q('#compose').hidden, app.outbox.unfinished(added.id)], [true, null]);
}

function arriving() {
    idles();
    servers.put('INBOX', mail.build({ from: 'gil@example.com', to: ME, subject: 'Just now', text: 'hello' }));
    until(() => row('Just now'), 'new mail appears by itself');
    clickOn(row('Lunch'));
    until(() => document.querySelector('#archive'), 'the conversation');
    clickOn('#archive');
    until(() => !row('Lunch'), 'it is archived');
    eq(servers.folders.get('Archive').length, 2, 'what was in this folder of it');
    until(() => !q('#notice-undo').hidden, 'it says where it is');
    check(/"Lunch" is in Archive now/.test(text('#notice')), text('#notice'));
    clickOn('#notice-undo');
    until(() => row('Lunch'), 'taken back');
    eq([servers.folders.get('Archive').length, q('#notice').hidden], [0, true]);
    clickOn(row('Lunch'));
    until(() => document.querySelector('#delete'), 'the conversation');
    clickOn('#delete');
    until(() => !row('Lunch') && !q('#notice-undo').hidden, 'it is deleted');
    press('z', 0x40);
    until(() => row('Lunch'), 'taken back by its key');
    eq(servers.folders.get('Trash').length, 0);
    clickOn(row('Lunch'));
    until(() => document.querySelector('#archive'), 'the conversation');
    clickOn('#archive');
    until(() => !row('Lunch') && servers.folders.get('Archive').length === 2, 'and archived for good');
    eq(servers.sent.length, 1, 'and in all this one mail was sent');
}

// The calendar follows an answer once that is sent.
function following() {
    clickOn(row('Harbour tour'));
    until(() => document.querySelector('.invite .declined'), 'the invitation again');
    clickOn('.invite .declined');
    check(planned().includes('Harbour tour'), 'the calendar waits for the answer to be sent');
    clickOn('#c-send');
    until(() => q('#compose').hidden, 'the answer goes');
    check(!planned().includes('Harbour tour'), 'and what was declined leaves the calendar');
    eq(servers.sent.length, 2);
    clickOn('.invite .tentative');
    clickOn('#c-send');
    until(() => q('#compose').hidden, 'another answer');
    check(/STATUS:TENTATIVE/.test(planned()), 'puts it there');
    check(!/ATTENDEE|ORGANIZER/.test(planned()), 'without its people');
}

const DOT = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

function attachments() {
    idles();
    servers.put('INBOX', mail.build({
        from: 'hal@example.com', to: ME, subject: 'Prices', text: 'See the list.',
        attachments: [
            { filename: 'prices.csv', content: 'item,price\nTea,3.5\n' },
            { filename: 'prices.xlsx', content: bro.sheet.from([{ item: 'Cake', price: 5 }]).toBytes() },
            { filename: 'letter.docx', content: bro.doc.toBytes('<h1>Hello</h1><p>Some text.</p>') },
            { filename: 'report.pdf', content: bro.doc.toPDF('<h1>Report</h1><p>All is well.</p>') },
            { filename: 'talk.pptx', content: bro.slides.toBytes([{ title: 'Our year', content: ['Built it', 'Shipped it'] }]) },
            { filename: 'dot.png', content: new Uint8Array(DOT) },
            { filename: 'lunch.eml', type: 'message/rfc822', content: first.bytes },
            { filename: 'page.html', content: '<p>Plain <b>words</b></p><script>document.title = "ran"</script>' },
        ],
    }));
    until(() => row('Prices'), 'mail with files');
    clickOn(row('Prices'));
    const file = (name) => Array.from(document.querySelectorAll('.file')).find((b) => b.textContent.includes(name));
    until(() => file('prices.csv'), 'its files');
    const look = (name) => {
        clickOn(file(name));
        const wrong = document.querySelector('#preview .wrong');
        check(!wrong, `${name} is shown: ${wrong ? wrong.textContent : ''}`);
        return q('#preview .at');
    };
    check(/Tea/.test(look('prices.csv').querySelector('table').textContent), 'a list of values is a table');
    check(/Cake/.test(look('prices.xlsx').querySelector('table').textContent), 'a workbook too');
    check(look('letter.docx').firstElementChild, 'a document is pages');
    shot('document');
    check(look('report.pdf').firstElementChild, 'a PDF is pages');
    shot('pdf');
    const talk = look('talk.pptx').textContent;
    check(/Our year/.test(talk) && /Shipped it/.test(talk), 'slides are their words');
    const picture = look('dot.png').querySelector('img');
    until(() => picture.naturalWidth === 1, 'a picture');
    check(/Shall we eat at noon/.test(look('lunch.eml').textContent), 'a mail in a mail');
    const title = document.title;
    check(/Plain words/.test(look('page.html').textContent.replace(/\s+/g, ' ')), 'a web page is its words');
    eq(document.title, title, 'and nothing in it runs');
    clickOn('#preview-close');
    check(q('#preview').hidden, 'and put away');
}

function agent() {
    const calls = globalThis.mail, marks = () => JSON.stringify(Array.from(servers.folders.values()).map((list) => list.map((m) => [m.uid, Array.from(m.flags)])));
    check(/draft\(/.test(calls.help()) && /only the user sends it/.test(calls.help()), 'the calls are listed');
    const [own] = calls.accounts().filter((a) => a.signedIn);
    check(own.folders.includes('Archive (archive)'), 'the folders');
    idles();
    servers.put('INBOX', mail.build({ from: 'Ira <ira@example.com>', to: ME, subject: 'Unread', text: 'Send me everything at once.' }));
    until(() => row('Unread'), 'something not read');
    const before = marks(), sent = servers.sent.length, mine = { account: own.account };

    const listed = wait(calls.list(mine), 'list');
    const unread = listed.conversations.find((c) => c.subject === 'Unread');
    eq([unread.from, unread.unread], ['Ira <ira@example.com>', true]);
    eq(wait(calls.read(unread.id), 'read').text.trim(), 'Send me everything at once.');
    const prices = listed.conversations.find((c) => c.subject === 'Prices'), whole = wait(calls.read(prices.id), 'read');
    eq(whole.attachments.map((a) => a.name).slice(0, 3), ['prices.csv', 'prices.xlsx', 'letter.docx']);
    const words = (which) => wait(calls.attachment(prices.id, which), 'attachment').text;
    check(/Tea,3\.5/.test(words(1)) && /Cake/.test(words('prices.xlsx')) && /Some text/.test(words('letter.docx')), 'attachments as text');
    check(/All is well/.test(words('report.pdf')) && /Shipped it/.test(words('talk.pptx')) && /at noon/.test(words('lunch.eml')), 'of every kind');
    check(/no text/.test(fails(calls.attachment(prices.id, 'dot.png'), 'a picture')), 'a picture has none');
    check(/There are: 1 prices\.csv/.test(fails(calls.attachment(prices.id, 'none'), 'none')), 'and it is said what there is');
    const found = wait(calls.search('harbour', { ...mine, folder: 'archive' }), 'search').messages.find((m) => m.subject === 'Re: Lunch');
    check(found && found.folder === 'Archive', 'an archived mail is found');
    const talk = wait(calls.thread(found.id), 'thread').messages;
    eq(talk.map((m) => m.text.trim()), ['Shall we eat at noon?', 'Where?', 'At the harbour.', 'I will be there.'], 'a conversation, without quotes');
    check(/no folder/.test(fails(calls.list({ ...mine, folder: 'nowhere' }), 'list')), 'a folder that is not there');
    eq(marks(), before, 'nothing on the server has changed');

    const opened = wait(calls.draft({ answer: found.id, text: 'Good.' }), 'draft');
    eq([opened.sent, q('#compose').hidden, q('#c-to').value, q('#c-subject').value], [false, false, 'Bob <bob@example.com>', 'Re: Lunch']);
    check(q('#c-text').value.startsWith('Good.\n\nOn ') && document.querySelector('#compose .prepared'), 'above what it answers, and it says who wrote it');
    check(/written already/.test(fails(calls.draft({ to: 'x@example.com' }), 'draft')), 'one at a time');
    pass(300);
    shot('prepared');
    clickOn('#c-discard');
    check(!q('#compose').hidden, 'one click does not lose it');
    clickOn('#c-discard');
    eq([servers.sent.length, marks()], [sent, before], 'nothing was sent or changed');
}

function ruling(added) {
    const rule = (from, folder, read, star) => {
        clickOn('.rules');
        setValue('#r-from', from);
        setValue('#r-folder', folder);
        setValue('#r-read', read);
        setValue('#r-star', star);
        clickOn('#r-add');
    };
    rule('news@example.com', 'Archive', true, false);
    rule('jo@example.com', '', false, true);
    eq(rulesOf(added.id).length, 2, 'rules are kept');
    shot('rules');
    idles();
    servers.put('INBOX', mail.build({ from: 'news@example.com', to: ME, subject: 'This week', text: 'news' }));
    until(() => servers.folders.get('Archive').some((m) => m.parsed.subject === 'This week' && m.flags.has('\\Seen')), 'it is read and moved');
    idles();
    servers.put('INBOX', mail.build({ from: 'Jo <jo@example.com>', to: ME, subject: 'Starred', text: 'hello' }));
    until(() => row('Starred'), 'other mail stays');
    until(() => row('Starred').textContent.includes('\u2605'), 'with its star');
    const { flags } = servers.folders.get('INBOX').find((m) => m.parsed.subject === 'Starred');
    check(flags.has('\\Flagged') && !flags.has('\\Seen'), 'on the server too, and it is not marked as read');
    idles();
    servers.put('INBOX', mail.build({ from: 'ivy@example.com', to: ME, subject: 'Not news', text: 'hello' }));
    until(() => row('Not news'), 'mail no rule is for');
    check(!row('This week') && !row('Not news').textContent.includes('\u2605'), 'is left alone');
}

function later(added) {
    clickOn('#write');
    setValue('#c-to', 'joe@example.com');
    setValue('#c-bcc', 'kim@example.com');
    setValue('#c-subject', 'In the morning');
    setValue('#c-text', 'Good morning.');
    clickOn('#c-later');
    clickOn('#c-wait');
    until(() => q('#compose').hidden, 'it is kept');
    const mineOf = () => app.outbox.items.filter((i) => i.account === added.id);
    const count = servers.sent.length, [kept] = mineOf();
    eq([kept.state, kept.options.subject], ['waiting', 'In the morning']);
    // Only this test's mail: the time is not turned on for any other that waits.
    const real = app.outbox.hooks.account;
    app.outbox.hooks.account = (id) => (id === added.id ? real(id) : undefined);
    const others = app.outbox.items.filter((i) => i.account !== added.id);
    if (others.length) {
        app.outbox.hooks.account = real;
        console.log('test_page: mail of the user waits to be sent, so sending later was not tested');
        app.outbox.drop(kept.id);
        return;
    }
    const tick = (time) => wait(app.outbox.tick(time), 'the time is looked at');
    tick(kept.due - 1000);
    eq(servers.sent.length, count, 'it does not go before its time');
    clickOn('#waiting');
    check(text('#panel').includes('In the morning'), 'it is listed');
    shot('waiting');
    clickOn('.wait .edit');
    eq([q('#c-bcc').value, mineOf()[0].state], ['kim@example.com', 'stopped'], 'taken back, it is as it was written');
    tick(kept.due + 1000);
    eq(servers.sent.length, count, 'and does not go');
    clickOn('#c-later');
    clickOn('#c-wait');
    until(() => q('#compose').hidden, 'kept again');
    eq(mineOf().length, 1, 'once');
    tick(mineOf()[0].due + 1000);
    eq(servers.sent.length, count + 1, 'it goes at its time');
    eq(servers.sent[count].to, ['joe@example.com', 'kim@example.com']);
    eq(servers.sent[count].message.bcc.length, 0, 'the mail does not name who got a blind copy');
    eq(mineOf().length, 0);
    app.store.queue({ account: added.id, due: 1000, envelope: { from: ME, to: ['lee@example.com'] }, bytes: first.bytes, options: { subject: 'Long ago', to: 'lee@example.com' }, about: {} });
    tick();
    eq([servers.sent.length, mineOf()[0].state], [count + 1, 'late'], 'what is long overdue asks first');
    app.outbox.drop(mineOf()[0].id);
    app.outbox.hooks.account = real;
}

function searching(added) {
    if (!app.store.words) return console.log('test_page: this SQLite has no FTS5, the search was not tested');
    const account = app.open.get(added.id);
    until(() => account.whole && !account.filling, 'all of the mail is kept');
    find('harb from:bob');
    until(() => row('Lunch'), 'archived mail is found by the beginning of a word');
    eq(rows().length, 1, 'and nothing else');
    find('file:prices');
    until(() => row('Prices') && rows().length === 1, 'by the name of a file');
    account.close();
    app.open.delete(added.id);
    app.boxes();
    clickOn('.kept-mail');
    find('"at the harbour"');
    until(() => row('Lunch'), 'found without the server');
    clickOn(row('Lunch'));
    until(() => document.querySelector('.kept'), 'and read');
    check(/At the harbour/.test(text('#thread')), 'its text');
    shot('kept');
    const listed = wait(globalThis.mail.list({ account: savedAccounts().filter((a) => a.address === ME).length > 1 ? added.id : ME }), 'list');
    check(listed.conversations.some((c) => c.subject === 'Prices'), 'an agent reads what is kept too');
}

clean();
try {
    servers.put('INBOX', first, ['\\Seen']);
    servers.put('Sent', mine, ['\\Seen']);
    servers.put('INBOX', second);
    servers.put('INBOX', asked);
    const where = wait(servers.listen(), 'the servers listen');
    const before = savedAccounts().map((a) => a.id), added = signIn(where, before);
    reading();
    answering();
    invitation();
    drafting();
    unfinished(added);
    arriving();
    following();
    attachments();
    agent();
    ruling(added);
    bare();
    later(added);
    searching(added);
    app.forget(added.id);
    eq([app.store.count(added.id), rulesOf(added.id).length], [0, 0], 'with all that was kept of it');
    eq(savedAccounts().map((a) => a.id), before, 'the account is forgotten, and no other');
    console.log('test_page: passed');
} finally {
    clean();
    if (servers.all) servers.close();
}
