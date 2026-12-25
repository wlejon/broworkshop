// What takes the place of the conversation for a while: the mail that waits to
// be sent, and an account's rules.

import { h, clear } from '/lib/kit/dom.js';
import { told } from '../rules.js';
import { whenFully } from '../format.js';

const STATES = {
    waiting: 'Goes by itself', going: 'Being sent', late: 'Mail was not open and signed in at the time, so it did not go',
    failed: 'Not sent', unsure: 'It may have gone: ask before you send it again', stopped: 'Stopped: it goes when you say so',
};

/** hooks: addressOf(id), now(id), edit(id), drop(id), close() */
export function showWaiting(root, items, hooks) {
    clear(root).append(h('div.row', null, h('h2.grow', null, 'Waiting to be sent'), h('button', { onclick: hooks.close }, 'Close')),
        h('p.soft', null, 'Mail goes at its time while Mail is open and its account signed in.'));
    if (!items.length) root.appendChild(h('p', null, 'Nothing waits.'));
    for (const item of items) {
        const drop = h('button.drop', { onclick: () => { if (drop.dataset.sure) return hooks.drop(item.id); drop.dataset.sure = 'yes'; drop.textContent = 'Delete it?'; } }, 'Delete');
        const calm = item.state === 'waiting' || item.state === 'going';
        root.appendChild(h('article.letter.wait', { dataset: { id: String(item.id), state: item.state } },
            h('header', null, h('b.grow', null, item.options.subject || 'No subject'), h('time', null, whenFully(new Date(item.due)))),
            h('div.to.soft', null, `${hooks.addressOf(item.account)} to ${[item.options.to, item.options.cc, item.options.bcc].filter(Boolean).join(', ')}`),
            h('div.to', { class: calm ? '' : 'wrong' }, STATES[item.state] + (item.why ? `. ${item.why}` : '')),
            item.state !== 'going' && h('div.files.row', null, h('button.now', { onclick: () => hooks.now(item.id) }, 'Send now'),
                h('button.edit', { onclick: () => hooks.edit(item.id) }, item.state === 'waiting' ? 'Stop and change' : 'Change'), drop)));
    }
}

/** hooks: rules(), keep(list), use(rule), close(). `like` fills in the sender of a message. */
export function showRules(root, account, hooks, like = '') {
    const rules = hooks.rules();
    const again = (list) => { hooks.keep(list); showRules(root, account, hooks); };
    const field = (id, label, value = '') => {
        const input = h('input#' + id, { type: 'text', autocomplete: 'off', value });
        return [h('div.field', null, h('label', { for: id }, label), input), input];
    };
    const tick = (id, label) => {
        const box = h('input#' + id, { type: 'checkbox' });
        return [h('label.tick', null, box, label), box];
    };
    const [fromRow, from] = field('r-from', 'From has', like), [toRow, to] = field('r-to', 'To has'), [subjectRow, subject] = field('r-subject', 'Subject has');
    const inbox = account.role('inbox');
    const folder = h('select#r-folder', { 'aria-label': 'Move to' }, h('option', { value: '' }, 'Leave in the inbox'),
        account.folders.filter((f) => f !== inbox).map((f) => h('option', { value: f.path }, `Move to ${f.path}`)));
    const [readRow, read] = tick('r-read', 'Mark as read'), [starRow, star] = tick('r-star', 'Star'), wrong = h('p.wrong', { role: 'alert' });
    const add = () => {
        const rule = { from: from.value.trim(), to: to.value.trim(), subject: subject.value.trim(), folder: folder.value, read: read.checked, star: star.checked };
        if (!rule.from && !rule.to && !rule.subject) wrong.textContent = 'Say which mail it is for.';
        else if (!rule.folder && !rule.read && !rule.star) wrong.textContent = 'Say what to do with it.';
        else again(rules.concat(rule));
    };
    clear(root).append(h('div.row', null, h('h2.grow', null, `Rules for ${account.options.address}`), h('button', { onclick: hooks.close }, 'Close')),
        h('p.soft', null, 'For new mail in the inbox, while Mail is open and signed in.'),
        ...rules.map((rule, i) => {
            const use = h('button.use', { title: 'For what is in the inbox now', onclick: async () => {
                use.disabled = true;
                use.textContent = await hooks.use(rule);
            } }, 'Use now');
            return h('div.rule.row', null, h('span.grow', null, told(rule)), use, h('button.drop', { onclick: () => again(rules.filter((_, k) => k !== i)) }, 'Remove'));
        }),
        h('div.newrule', null, h('h3', null, 'New rule'), fromRow, toRow, subjectRow, folder, h('div.row', null, readRow, starRow), wrong,
            h('div.row', null, h('button#r-add.main', { onclick: add }, 'Add rule'))));
}
