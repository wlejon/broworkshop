// The accounts Mail remembers, on this machine only (bro's settings of this
// app): names, addresses and servers. Never a password.

const KEY = 'mail.accounts';
const FIELDS = ['id', 'name', 'address', 'user', 'imap', 'smtp', 'dav'];

// (bro.settings answers a list or object that was stored as JSON as itself.)
export function savedAccounts() {
    const list = bro.settings.get(KEY);
    return Array.isArray(list) ? list.filter((a) => a && a.id && a.address) : [];
}

function keep(list) {
    bro.settings.set(KEY, JSON.stringify(list.map((a) => Object.fromEntries(FIELDS.map((f) => [f, a[f]])))));
}

export function keepAccount(account) { keep(savedAccounts().filter((a) => a.id !== account.id).concat(account)); }
export function forgetAccount(id) {
    keep(savedAccounts().filter((a) => a.id !== id));
    keepRules(id, []);
}

// Each account's rules (rules.js), by its id.
const RULES = 'mail.rules';

function allRules() {
    const all = bro.settings.get(RULES);
    return all && typeof all === 'object' && !Array.isArray(all) ? { ...all } : {};
}

export function rulesOf(id) {
    const list = allRules()[id];
    return Array.isArray(list) ? list : [];
}

export function keepRules(id, list) {
    const all = allRules();
    if (list.length) all[id] = list;
    else delete all[id];
    bro.settings.set(RULES, JSON.stringify(all));
}

// Where a provider's servers are not at imap. and smtp. of the address.
const KNOWN = {
    'gmail.com': ['imap.gmail.com', 'smtp.gmail.com'],
    'icloud.com': ['imap.mail.me.com', 'smtp.mail.me.com:587', 'https://caldav.icloud.com'],
    'me.com': ['imap.mail.me.com', 'smtp.mail.me.com:587', 'https://caldav.icloud.com'],
    'fastmail.com': ['imap.fastmail.com', 'smtp.fastmail.com', 'https://caldav.fastmail.com'],
    'yahoo.com': ['imap.mail.yahoo.com', 'smtp.mail.yahoo.com'],
};

// Who takes the mail of a domain of one's own, by the servers it names for it.
const TAKES = [[/\.google(mail)?\.com$/, 'gmail.com'], [/\.messagingengine\.com$/, 'fastmail.com'], [/\.icloud\.com$/, 'icloud.com'], [/\.yahoodns\.net$/, 'yahoo.com']];

const domainOf = (address) => address.slice(address.lastIndexOf('@') + 1).trim().toLowerCase();
const known = (domain) => { const [imap, smtp, dav = ''] = KNOWN[domain]; return { imap, smtp, dav }; };

/** The likely servers of an address: { imap, smtp, dav }. */
export function guess(address) {
    const domain = domainOf(address);
    return KNOWN[domain] ? known(domain) : { imap: 'imap.' + domain, smtp: 'smtp.' + domain, dav: '' };
}

/** The servers its domain names (RFC 6186, RFC 6764), or those of who takes its mail; what neither says is guessed. */
export async function look(address) {
    const domain = domainOf(address), likely = guess(address);
    if (KNOWN[domain]) return likely;
    const dns = require('dns').promises, none = () => [];
    // A target of "." says that there is no such service.
    const named = async (service) => (await dns.resolveSrv(`${service}._tcp.${domain}`).catch(none)).filter((r) => r.name && r.name !== '.').sort((a, b) => a.priority - b.priority)[0];
    const [mx, imap, smtps, smtp, dav] = await Promise.all([dns.resolveMx(domain).catch(none), named('_imaps'), named('_submissions'), named('_submission'), named('_caldavs')]);
    const taker = mx.length ? TAKES.find(([name]) => name.test(mx.slice().sort((a, b) => a.priority - b.priority)[0].exchange.toLowerCase())) : null;
    const base = taker ? known(taker[1]) : likely, out = smtps || smtp;
    return {
        imap: imap ? `${imap.name}:${imap.port}` : base.imap, smtp: out ? `${out.name}:${out.port}` : base.smtp,
        dav: dav ? `https://${dav.name}${dav.port === 443 ? '' : ':' + dav.port}` : base.dav,
    };
}

/**
 * 'host' or 'host:port' as a client takes it. TLS always, begun by STARTTLS on
 * the ports that do; only a server on this machine is spoken to without.
 */
export function server(text, usual) {
    const m = /^([^\s:\/]+)(?::(\d+))?$/.exec(text.trim());
    if (!m) throw new Error(`Not a server's name: ${text}`);
    const port = Number(m[2]) || usual;
    const here = /^(localhost|127\.0\.0\.1)$/.test(m[1]);
    return { host: m[1], port, security: here ? 'none' : [143, 587, 25].includes(port) ? 'starttls' : 'tls' };
}
