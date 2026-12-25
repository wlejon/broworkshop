// The accounts with their folders, and the conversations of the folder chosen.

import { h, clear } from '/lib/kit/dom.js';
import { isSeen, isFlagged } from '../account.js';
import { calledBy, nameOf, opening, when } from '../format.js';

const ORDER = ['inbox', 'flagged', 'drafts', 'sent', 'archive', 'all', 'junk', 'trash'];
const NAMES = { inbox: 'Inbox', drafts: 'Drafts', sent: 'Sent', archive: 'Archive', junk: 'Junk', trash: 'Trash' };
/** What a folder is called here. */
export const boxName = (f) => NAMES[f.role] || f.name;

/**
 * `known`: accounts as saved; `open`: those signed in, by id; `waiting`: how
 * many mails wait to be sent. keeps(id) says whether mail of an account is kept.
 */
export function showBoxes(root, { known, open, here, waiting }, { choose, signIn, kept, keeps, rules, showWaiting }) {
    clear(root);
    if (waiting) root.appendChild(h('button#waiting', { onclick: showWaiting }, `Waiting to be sent (${waiting})`));
    for (const options of known) {
        root.appendChild(h('h3', { title: options.address }, options.address));
        const account = open.get(options.id);
        if (!account) {
            root.appendChild(h('button.sign-in', { onclick: () => signIn(options) }, 'Sign in'));
            const chosen = here && here.account.id === options.id;
            if (keeps(options.id)) root.appendChild(h('button.kept-mail', { class: chosen ? 'chosen' : '', onclick: () => kept(options) }, 'Mail kept here'));
            continue;
        }
        const place = (f) => (f.role && ORDER.includes(f.role) ? ORDER.indexOf(f.role) : ORDER.length);
        const folders = account.folders.slice().sort((a, b) => place(a) - place(b) || a.path.localeCompare(b.path));
        for (const f of folders) {
            const chosen = here && here.account === account && here.path === f.path;
            const unread = f.role === 'drafts' || f.role === 'sent' ? 0 : account.unread.get(f.path) || 0;
            root.appendChild(h('button', { class: chosen ? 'chosen' : '', title: f.path, onclick: () => choose(account, f.path) },
                h('span', null, boxName(f)), unread > 0 && h('b.unread', { title: 'Not read yet' }, unread.toLocaleString())));
        }
        root.appendChild(h('button.rules.soft', { onclick: () => rules(account) }, 'Rules'));
    }
}

function people(thread, me) {
    const names = [];
    for (const m of thread.messages) {
        const name = calledBy(m.from, me);
        if (!names.includes(name)) names.push(name);
    }
    // Of mail only sent, whom it went to says more.
    if (names.length === 1 && names[0] === 'me' && thread.messages[0].to.length) return 'To ' + thread.messages[0].to.map(nameOf).join(', ');
    return names.join(', ');
}

/** The sign for files that came with a mail. */
export function clip(files) {
    const sign = h('i.clip', { title: files.join('\n') });
    sign.innerHTML = '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><path d="M12.8 7.2 7.6 12.4a3 3 0 0 1-4.3-4.3l5.4-5.4a2 2 0 0 1 2.9 2.9L6.4 10.8a1 1 0 0 1-1.4-1.4l4.6-4.6"/></svg>';
    return sign;
}

const rows = new WeakMap();       // a row's node: the conversation it shows, and all that it says of it
const openings = new WeakMap();   // of glances

function openingOf(glance) {
    if (!openings.has(glance)) openings.set(glance, opening(glance.start));
    return openings.get(glance);
}

/**
 * Says `threads`, or the words given in place of them; `older`, when there are
 * more, is called to have them. A row that says what it said stays as it is.
 */
export function showThreads(root, threads, { me, path, chosen, choose, older, glance }) {
    const top = root.scrollTop;
    if (typeof threads === 'string') {
        clear(root);
        root.appendChild(h('p.soft', null, threads));
        return;
    }
    const had = new Map();
    for (const node of Array.from(root.children)) {
        if (rows.has(node)) had.set(node.dataset.key, node);
        else node.remove();
    }
    let next = root.firstChild;
    for (const thread of threads) {
        const fresh = thread.messages.some((m) => (!path || m.folder === path) && !isSeen(m));
        const count = thread.messages.length, last = thread.messages[count - 1], files = thread.messages.flatMap((m) => glance(m).files);
        const who = people(thread, me) + (count > 1 ? ` (${count})` : ''), time = when(last.date), start = openingOf(glance(last));
        const what = (thread.messages.some(isFlagged) ? '\u2605 ' : '') + (thread.messages[0].subject || 'No subject');
        const says = [who, time, what, start, ...files].join('\n');
        let node = had.get(String(thread.key));
        if (node && rows.get(node).says === says) had.delete(node.dataset.key);
        else {
            node = h('button.talk', { dataset: { key: thread.key }, onclick: () => rows.get(node).choose() },
                h('div.top', null, h('span.who', null, who), files.length > 0 && clip(files), h('time', null, time)),
                h('div.what', null, what),
                h('div.start', null, start));
        }
        rows.set(node, { says, choose: () => choose(thread) });
        node.classList.toggle('new', fresh);
        node.classList.toggle('chosen', thread.key === chosen);
        if (node === next) next = node.nextSibling;
        else root.insertBefore(node, next);
    }
    for (const node of had.values()) node.remove();
    if (older) root.appendChild(h('button#older', { onclick: older }, 'Older mail'));
    root.scrollTop = top;
}
