// How people, times and errors are shown.

const mail = require('mail');

const same = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

export const clockOf = (d) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/** Short, for a list: the time today, the day this year, else the date. */
export function when(date, now = new Date()) {
    if (!date) return '';
    if (same(date, now)) return clockOf(date);
    const form = { day: 'numeric', month: 'short' };
    if (date.getFullYear() !== now.getFullYear()) form.year = 'numeric';
    return date.toLocaleDateString([], form);
}

export const whenFully = (date) => (date ? `${date.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}, ${clockOf(date)}` : '');

export const nameOf = (who) => (who ? who.name || who.address : 'Nobody named');

/** The same, but 'me' for `me`. */
export const calledBy = (who, me) => (who && who.address.toLowerCase() === me.address.toLowerCase() ? 'me' : nameOf(who));

/** How a mail begins, on one line: what it says itself, before what it answers. */
export const opening = (text) => mail.splitReply(text).reply.replace(/\s+/g, ' ').trim().slice(0, 160);

/** 'Ann <ann@example.com>, bob@example.com', as a field of addresses has it. */
export function addressLine(list) {
    return (list || []).flatMap((a) => a.group || [a]).map((a) => {
        if (!a.name) return a.address;
        const name = /^[\w .'-]+$/.test(a.name) ? a.name : `"${a.name.replace(/["\\]/g, '\\$&')}"`;
        return `${name} <${a.address}>`;
    }).join(', ');
}

/** Whether mail may have gone though sending it failed: the server can have taken it before the connection broke off. */
export const maybeGone = (e) => e.code === 'ECONNRESET' || e.code === 'ETIMEDOUT';

/** The person said no when they were asked whether Mail may use the network. */
export const barred = (e) => e.code === 'ERR_ACCESS_DENIED';

/** What went wrong, for the person at the screen. */
export function reason(e) {
    if (e.serverCode === 'AUTHENTICATIONFAILED' || e.status === 401 || e.responseCode === 535) return 'The server does not accept this password. Many providers want an app password here.';
    if (e.code === 'ETIMEDOUT') return 'The server does not answer.';
    if (e.code === 'ENOTFOUND') return `There is no server ${e.hostname || 'of that name'}.`;
    if (e.code === 'ECONNREFUSED') return 'The server takes no mail there.';
    if (barred(e)) return 'Mail is not allowed to use the network.';
    return e.message || String(e);
}
