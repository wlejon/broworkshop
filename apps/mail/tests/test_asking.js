// Signing in where the network was refused: Mail says so, asks again from the
// message, and once allowed goes on by itself. Run: scripts/validate.sh --tests apps/mail

import { check, eq, text, q, clickOn, setValue, shot } from '/lib/kit/test.js';
import { app } from '/app/main.js';
import { savedAccounts } from '/app/settings.js';
import { until } from './servers.js';

const before = savedAccounts().length;
if (!before) check(q('#address'), 'the form is there');
else clickOn('#add');
setValue('#address', 'ann@example.com');
for (const [field, port] of [['#imap', 1], ['#smtp', 1]]) setValue(field, '127.0.0.1:' + port);     // nobody is there
setValue('#dav', '');
setValue('#password', 'secret');
setDialogAnswer(false);
clickOn('#sign-in');
until(() => /not allowed to use the network/.test(text('#notice')) && !q('#notice').hidden, 'not allowed: it says so');
check(bro.app.permissions.undecided.includes('net') &&!q('#notice-allow').hidden, 'with a way to allow it');
eq([text('#account .wrong'), q('#password').value], ['', 'secret'], 'once, and what was written stays');
for (let t = 0; t < 16000; t += 100) advanceTime(100);
check(!q('#notice').hidden, 'it stays');
flush();
shot('refused');
setDialogAnswer(true);
clickOn('#notice-allow');
until(() => bro.app.permissions.granted.includes('net'), 'asked again and allowed');
until(() => q('#notice').hidden, 'the message is gone');
until(() => /takes no mail there/.test(text('#account .wrong')), 'and it went on by itself: now it is the server that is not there');
eq([savedAccounts().length, app.open.size], [before, 0], 'nobody is signed in');
console.log('PASS');
