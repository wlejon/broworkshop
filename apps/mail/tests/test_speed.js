// A folder of 50,000 messages opens from what is kept in under a second. The
// messages are made up in a database in memory: nothing of the user's is read
// or written. Run: scripts/validate.sh --tests apps/mail

import { check, eq, clickOn } from '/lib/kit/test.js';
import { app } from '/app/main.js';
import { Account } from '/app/account.js';
import { Store } from '/app/store.js';

const ALL = 50000, THREADS = 10000;        // five messages in a conversation, far apart
const store = new Store(':memory:');
const numbers = `WITH RECURSIVE n(i, t) AS (SELECT 1, 1 UNION ALL SELECT i + 1, i % ${THREADS} + 1 FROM n WHERE i < ${ALL})`;
store.db.exec(`BEGIN;
INSERT INTO message (account, folder, uid, validity, thread, date, flags, head, body) ${numbers}
    SELECT 'speed', 'INBOX', i, 7, t, 1700000000000 + i * 60000, '\\Seen',
        '{"from":{"name":"Person ' || (i % 500) || '","address":"p' || (i % 500) || '@example.com"},"to":[{"name":"","address":"ann@example.com"}],"cc":[],"subject":"Subject '
        || t || '","messageId":"<m' || i || '@example.com>","inReplyTo":"","references":"' || CASE WHEN i > ${THREADS} THEN '<m' || t || '@example.com>' ELSE '' END || '","files":[]}',
        replace(hex(zeroblob(400)), '00', 'word ')
    FROM n;
INSERT INTO known (account, msgid, thread) ${numbers} SELECT 'speed', 'm' || i || '@example.com', t FROM n;
COMMIT;`);
eq(store.count('speed'), ALL);

const rows = () => document.querySelectorAll('.talk');
function timed(what, run) {
    const start = Date.now();
    run();
    flush();
    const ms = Date.now() - start;
    console.log(`test_speed: ${what} in ${ms} ms`);
    check(ms < 1000, `${what} took ${ms} ms`);
}

const account = new Account({ id: 'speed', address: 'ann@example.com' }, null, {}, store);
timed('a folder of 50,000 opens', () => app.choose(account, 'INBOX'));
eq(rows().length, 150, 'its newest conversations');
check(rows()[0].textContent.includes('(5)'), 'each with its older messages');
timed('older mail comes', () => clickOn('#older'));
eq(rows().length, 300, 'the next ones below');
timed('a folder opens again', () => app.choose(account, 'INBOX'));
store.close();
console.log('test_speed: passed');
