// Mail: the page. An account's servers are account.js, what is kept on this
// machine store.js, the parts of the page ui/; this ties them together.

import { ids, clear } from '/lib/kit/dom.js';
import { Account, conversations } from './account.js';
import { Outbox } from './outbox.js';
import { Store } from './store.js';
import { savedAccounts, keepAccount, forgetAccount, rulesOf, keepRules } from './settings.js';
import { reason } from './format.js';
import { AccountForm } from './ui/accounts.js';
import { boxName, showBoxes, showThreads } from './ui/list.js';
import { ThreadView, save } from './ui/thread.js';
import { Compose } from './ui/compose.js';
import { Preview } from './ui/preview.js';
import { showRules, showWaiting } from './ui/panels.js';
import { Week } from './ui/week.js';
import { agentOf } from './agent.js';

const ui = ids('write', 'boxes', 'add', 'find', 'words', 'filling', 'threads', 'account', 'panel', 'thread', 'preview', 'compose', 'week',
    'notice', 'notice-text', 'notice-undo', 'notice-close');

const open = new Map();     // the accounts signed in, by id
let here = null;            // { account, path, search, threads, chosen, many, more }; path '' is all that is kept
const STEP = 150;           // messages of a folder that the list has at first, and that "Older mail" adds

/** Says something over the mail. `undo` takes back what was done; such a line goes by itself after a while. */
function tell(text, undo = null) {
    ui.noticeText.textContent = text;
    ui.notice.hidden = !text;
    ui.notice.classList.toggle('done', !!undo);
    ui.noticeUndo.hidden = !undo;
    clearTimeout(tell.going);
    tell.undo = undo;
    if (undo) tell.going = setTimeout(() => tell(''), 15000);
}
function takeBack() {
    const { undo } = tell;
    tell('');
    if (undo) undo();
}

let store = null, outbox = null;
try {
    store = new Store(`${bro.app.dataDir}/mail.db`);
    outbox = new Outbox(store, {
        account: (id) => open.get(id),
        changed: waits,
        done(text) {
            if (text) tell(text);
            week.show();
            if (here) refresh();
        },
    });
} catch (e) { tell(`Nothing can be kept on this machine, so there is no search without the server and no sending later. ${reason(e)}`); }

// ---- accounts ----------------------------------------------------------------

const form = new AccountForm(ui.account, {
    signIn,
    forget(id) {
        const account = open.get(id);
        if (account) account.close();
        open.delete(id);
        forgetAccount(id);
        if (store) store.forget(id);
        if (here && here.account.id === id) {
            here = null;
            thread.clear();
            clear(ui.threads);
        }
    },
    first: () => !savedAccounts().length,
    closed() {
        ui.thread.hidden = false;
        boxes();
        if (!savedAccounts().length && !here) ask(null);
    },
});

function ask(known) {
    unpanel();
    ui.thread.hidden = true;
    document.body.classList.toggle('first', !savedAccounts().length);
    form.open(known);
}

async function signIn(options, pass) {
    const account = new Account(options, pass, { change: arrived, filling: filled }, store);
    try {
        await account.start();
    } catch (e) {
        account.close();
        throw e;
    }
    open.set(options.id, account);
    keepAccount(options);
    document.body.classList.remove('first');
    ui.write.disabled = false;
    const inbox = account.role('inbox') || account.folders[0];
    const listed = inbox && choose(account, inbox.path);
    week.show();
    // The list first; then all that is not kept yet.
    Promise.resolve(listed).then(() => account.fill()).then(() => { if (here && here.account === account) refresh(); });
    if (outbox) outbox.tick();
}

// Something came or changed in the folder an account shows.
function arrived(account) {
    if (here && here.account === account) refresh();
    if (account.shown) account.fill([account.shown]);
}

function boxes() {
    showBoxes(ui.boxes, { known: savedAccounts(), open, here, waiting: outbox ? outbox.items.length : 0 }, {
        choose, signIn: ask,
        keeps: (id) => !!store && store.has(id),
        kept: (options) => choose(new Account(options, null, {}, store), ''),
        rules,
        showWaiting: waiting,
    });
}

// How far the reading of old mail is. After it the list knows how each mail begins.
function filled(account) {
    progress();
    if (!account.filling && here && here.account === account && Array.isArray(here.threads)) list();
}

function progress() {
    const { filling } = here ? here.account : {};
    ui.filling.hidden = !filling || !filling.total;
    if (!ui.filling.hidden) ui.filling.textContent = `Older mail: ${filling.done.toLocaleString()} of ${filling.total.toLocaleString()}`;
}

// ---- in place of a conversation ------------------------------------------------

function panel(draw) {
    if (form.shown) form.close();
    preview.close();
    ui.thread.hidden = true;
    ui.panel.hidden = false;
    draw(ui.panel);
}

function unpanel() {
    preview.close();
    if (ui.panel.hidden) return;
    ui.panel.hidden = true;
    clear(ui.panel);
    ui.thread.hidden = false;
}

function waiting() {
    const addressOf = (id) => (savedAccounts().find((a) => a.id === id) || { address: '' }).address;
    panel((root) => showWaiting(root, outbox.items, { addressOf, edit: change, now: (id) => outbox.now(id), drop: (id) => outbox.drop(id), close: unpanel }));
}

// What waits has changed.
function waits() {
    boxes();
    if (ui.panel.querySelector('.wait')) waiting();
}

// Goes on writing a mail that waited: it does not go by itself any more.
function change(id) {
    if (compose.shown) return tell('Send, save or discard the mail you are writing first.');
    const item = outbox.items.find((i) => i.id === id), account = item && open.get(item.account);
    if (!account) return tell('Sign in to its account first.');
    const back = outbox.back(id);
    if (back) write(back.options, { ...back.about, account, waiting: id });
}

function rules(account, like = '') {
    panel((root) => showRules(root, account, {
        rules: () => rulesOf(account.id),
        keep: (list) => keepRules(account.id, list),
        async use(rule) {
            try {
                const n = await account.useRule(rule);
                if (here && here.account === account) refresh();
                return `Done: ${n}`;
            } catch (e) {
                tell(reason(e));
                return 'Not done';
            }
        },
        close: unpanel,
    }, like));
}

// ---- a folder ----------------------------------------------------------------

function choose(account, path, search = '') {
    document.body.classList.remove('first');
    here = { account, path, search, threads: 'Loading', chosen: '', many: STEP, more: false };
    ui.words.value = search;
    thread.clear();
    unpanel();
    if (form.shown) form.close();
    boxes();
    list();
    progress();
    return refresh();
}

function list() {
    showThreads(ui.threads, here.threads, {
        me: here.account.me, path: here.search ? '' : here.path, chosen: here.chosen, choose: read, glance: (m) => here.account.glance(m),
        older: here.more && (() => {
            here.many += STEP;
            keptFirst(here);
            refresh();
        }),
    });
}

// What is kept of a folder is shown at once; the server is asked after.
function keptFirst(at) {
    const { items, more } = at.account.kept(at.path, at.many);
    if (!items.length) return;
    at.threads = conversations(items, at.path);
    at.more = more;
    list();
}

async function refresh() {
    const at = here, { account, path, search, many } = at;
    if (!search && account.offline) {
        at.threads = 'Nothing here';
        keptFirst(at);
        return list();
    }
    if (!search && at.threads === 'Loading') keptFirst(at);
    try {
        const { items, more } = search ? { items: await account.search(search, path), more: false } : await account.list(path, many);
        if (here !== at || at.many !== many) return;
        at.more = more;
        at.threads = conversations(items, search ? '' : path);
        if (!at.threads.length) at.threads = search ? 'Nothing found' : 'Nothing here';
    } catch (e) {
        if (here !== at) return;
        tell(reason(e));
        if (at.threads === 'Loading') at.threads = 'This folder could not be read.';
    }
    list();
    boxes();
    const talk = !search && thread.shown && thread.shown.account === account && Array.isArray(at.threads) && at.threads.find((t) => t.key === at.chosen);
    if (talk) thread.grow(talk.messages);
}

function read(chosen) {
    here.chosen = chosen.key;
    if (form.shown) form.close();
    unpanel();
    list();
    // What was found is part of a conversation: the rest of it is shown too.
    const { account } = here, { messages } = chosen;
    const more = here.search && account.store ? account.store.related(account.id, messages) : [];
    const all = more.length ? messages.concat(more).sort((a, b) => (a.date || 0) - (b.date || 0)) : messages;
    thread.show(account, { ...chosen, messages: all }, here.search ? '' : here.path, here.search ? messages : null);
}

// ---- a conversation ------------------------------------------------------------

/** Moves what the conversation has in this folder, or of what was found all but the mail sent, to the one for `role`. */
async function put(role) {
    const at = here, { account, path, thread: { messages } } = thread.shown;
    const to = account.role(role) || (role === 'archive' ? account.role('all') : null);
    if (!to) return tell(role === 'trash' ? 'This account has no folder for deleted mail.' : 'This account has no archive.');
    const stay = ['sent', 'drafts'].map((r) => account.role(r)).filter(Boolean).map((f) => f.path).concat(to.path);
    const items = messages.filter((m) => (path ? m.folder === path : !stay.includes(m.folder)));
    if (to.path === path || !items.length) return tell('It is there already.');
    thread.clear();
    try {
        const back = await account.move(items, to.path), said = `"${messages[0].subject || 'No subject'}" is in ${boxName(to)} now.`;
        account.fill([to.path]);
        tell(said, back && (async () => {
            try {
                await back();
                if (path) account.fill([path]);
            } catch (e) { tell(reason(e)); }
            if (here && here.account === account) refresh();
        }));
    } catch (e) { tell(reason(e)); }
    if (here === at) refresh();
}

const thread = new ThreadView(ui.thread, {
    write,
    draft(account, item, message) {
        write({
            to: message.to, cc: message.cc, bcc: message.bcc, subject: message.subject, text: message.text, attachments: message.attachments,
            inReplyTo: message.inReplyTo, references: message.references,
        }, { account, draft: item });
    },
    put,
    look: (part) => preview.show(part),
    rule: (account, item) => rules(account, item.from.address),
    addEvent: (account, event) => week.add(account, event),
    async dropEvent(account, event) {
        try {
            tell(await account.settle({ text: String(event), status: 'declined' }) || 'It is not in your calendar any more.');
        } catch (e) { tell(reason(e)); }
        week.show();
    },
    changed: () => { if (here && typeof here.threads !== 'string') { list(); boxes(); } },
    tell,
});

const preview = new Preview(ui.preview, { save: (part) => save(part, tell), tell });

// ---- writing ---------------------------------------------------------------------

const compose = new Compose(ui.compose, {
    accounts: () => Array.from(open.values()),
    later: outbox && ((account, message, about) => outbox.add(account, message, about)),
    done(text, waited) {
        if (waited) outbox.drop(waited);
        tell(text);
        week.show();
        if (here) refresh();
    },
});

function write(options, about) {
    if (!about.account || !open.has(about.account.id)) return tell('Sign in to this account first.');
    if (form.shown) form.close();
    unpanel();
    if (!compose.open(options, about)) tell('Send, save or discard the mail you are writing first.');
}

// ---- the calendar ------------------------------------------------------------------

const week = new Week(ui.week, { accounts: () => Array.from(open.values()).filter((a) => a.dav), tell });

// ---- the page ------------------------------------------------------------------------

ui.write.addEventListener('click', () => write({}, { account: here && open.has(here.account.id) ? here.account : open.values().next().value }));
ui.add.addEventListener('click', () => ask(null));
ui.find.addEventListener('submit', (e) => {
    e.preventDefault();
    if (here) choose(here.account, here.path, ui.words.value.trim());
});
ui.noticeClose.addEventListener('click', () => tell(''));
ui.noticeUndo.addEventListener('click', takeBack);
document.addEventListener('keydown', (e) => {
    if (!tell.undo || e.key !== 'z' || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.target.closest?.('input, textarea')) return;
    e.preventDefault();
    takeBack();
});
window.addEventListener('beforeunload', () => { for (const account of open.values()) account.close(); });

if (bro.menu) bro.menu.hide();
const known = savedAccounts();
boxes();
ask(known[0] || null);

// For an agent on the running app (bro-ctl): mail.help().
globalThis.mail = agentOf({
    known: savedAccounts,
    signedIn: (id) => open.has(id),
    account: (options) => open.get(options.id) || (store && store.has(options.id) ? new Account(options, null, {}, store) : null),
    write(options, about) {
        if (!open.has(about.account.id)) throw new Error('The user has to sign in to this account first');
        if (form.shown) throw new Error('The user is at the form for an account: try again later');
        if (compose.shown) throw new Error('A mail is being written already: the user has to send, save or discard it first');
        write(options, about);
    },
});

/** For the page's test. */
export const app = { open, choose, compose, store, outbox, boxes, forget: (id) => { form.hooks.forget(id); boxes(); } };
