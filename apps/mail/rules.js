// Rules for mail that arrives in the inbox: { from, to, subject, folder, read,
// star }. What is written in the first three has to be in the message; the last
// three are what is done with it. No rule sends, answers or deletes anything.

const people = (list) => (list || []).flatMap((a) => a.group || [a]).map((a) => `${a.name || ''} ${a.address || ''}`).join(' ').toLowerCase();

export function fits(rule, item) {
    const has = (text, word) => !word || text.includes(word.toLowerCase());
    if (!rule.from && !rule.to && !rule.subject) return false;
    return has(people(item.from ? [item.from] : []), rule.from) && has(people((item.to || []).concat(item.cc || [])), rule.to) &&
        has((item.subject || '').toLowerCase(), rule.subject);
}

/** What the rules want of an item: { read, star, folder }, the first folder named winning. */
export function wanted(rules, item) {
    const out = { read: false, star: false, folder: '' };
    for (const rule of rules) {
        if (!fits(rule, item)) continue;
        out.read = out.read || !!rule.read;
        out.star = out.star || !!rule.star;
        out.folder = out.folder || rule.folder || '';
    }
    return out;
}

/** A rule in words. */
export function told(rule) {
    const when = [rule.from && `from "${rule.from}"`, rule.to && `to "${rule.to}"`, rule.subject && `about "${rule.subject}"`].filter(Boolean).join(' and ');
    const what = [rule.folder && `move to ${rule.folder}`, rule.read && 'mark as read', rule.star && 'star'].filter(Boolean).join(', ');
    return `Mail ${when}: ${what}`;
}
