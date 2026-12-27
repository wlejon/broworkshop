// Which addresses belong to a home network, and which this machine has on it.
// Everything Talk sends or answers passes through isHomeAddress, so nothing
// goes to, or is taken from, the internet.

const os = require('os');

/** Private, link-local and loopback addresses, IPv4 and IPv6. */
export function isHomeAddress(address) {
    const a = String(address || '').replace(/^::ffff:/i, '');
    const p = a.split('.');
    if (p.length === 4) {
        if (!p.every((x) => /^\d{1,3}$/.test(x) && Number(x) <= 255)) return false;
        const [x, y] = p.map(Number);
        return x === 10 || x === 127 || (x === 172 && y >= 16 && y <= 31) ||
            (x === 192 && y === 168) || (x === 169 && y === 254);
    }
    return a === '::1' || /^f[cd][0-9a-f]{2}:/i.test(a) || /^fe[89ab][0-9a-f]:/i.test(a);
}

/** "192.168.1.7" for "::ffff:192.168.1.7", which is how some servers name a guest. */
export const plainAddress = (address) => String(address || '').replace(/^::ffff:/i, '');

const toNumber = (a) => a.split('.').reduce((n, x) => ((n << 8) | Number(x)) >>> 0, 0);
const toAddress = (n) => [24, 16, 8, 0].map((s) => (n >>> s) & 255).join('.');

/** The IPv4 addresses this machine has at home: [{ address, broadcast }]. */
export function homeInterfaces(all = os.networkInterfaces()) {
    const out = [];
    for (const list of Object.values(all || {})) {
        for (const one of list || []) {
            if (one.internal || (one.family !== 'IPv4' && one.family !== 4) || !isHomeAddress(one.address)) continue;
            const mask = one.netmask ? toNumber(one.netmask) : 0xffffff00;
            out.push({ address: one.address, broadcast: toAddress((toNumber(one.address) | ~mask) >>> 0) });
        }
    }
    return out;
}

/** Changes when the machine joins another network or is given another address. */
export function networkSignature(all) {
    return homeInterfaces(all).map((i) => i.address).sort().join(' ');
}

/** Where an announcement goes so that every machine at home hears it. */
export function everyoneAtHome(all) {
    const to = new Set(['255.255.255.255', '127.0.0.1']);
    for (const i of homeInterfaces(all)) if (i.broadcast !== i.address) to.add(i.broadcast);
    return Array.from(to);
}

/** Whether an ICE candidate line names a machine at home (or a `.local` name). */
export function isHomeCandidate(line) {
    const field = String(line || '').replace(/^a=/, '').trim().split(/\s+/);
    const address = field[4] || '';
    return /\.local$/i.test(address) || isHomeAddress(address);
}

/** A session description without the candidates that lie outside. */
export function homeDescription({ type, sdp }) {
    const lines = String(sdp || '').split(/\r?\n/).filter((l) => !l.startsWith('a=candidate:') || isHomeCandidate(l));
    return { type, sdp: lines.join('\r\n') };
}
