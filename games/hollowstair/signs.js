// signs.js — what a charm, a habit or a tip does, drawn instead of told. A drawing is a line
// of marks: 5▲ is that creature, _ any creature, . a free place, b123 those of the nine beats,
// > leads to; everything else (⚔ ♥ ☀ ⛨ +2 ½) stands as it is.
export const CHARM_SIGNS = {
    longsong: '_ _ _ _ _ +2', choir: '8▲ 8● 8■ +2', dawn: 'b123 +2', midnight: 'b789 +2', quartet: '8▲ 8● 8■ 8◆ +3', trio: '_ _ _ +1', flint: '▲ +1',
    hands: 'P Q > _ _ _ +3', banner: '_ _ _ _ _ _ _ +3', moss: '■ > ■', thorns: '⚔ > ■ > K♥−', spring: '☀ + > K♥−', needle: '◆ > ½ ▲', restless: '_ ⇄ +1 b5',
    pockets: '✋ +1', lantern: '☀ +12', wakeful: '_ _ _ _ _ z > ½ ▲', echo: 'b12345 > b9', avalanche: '■ > ½ ▲', undertow: '● > ▲',
};
export const HABIT_SIGNS = {
    pound: '⚔ ⚔ > ▲ ×2', crowd: '⚔ > 4▲ 4● 4■ 4◆', shell: '⛨ but b456', gaps: '⚔ > .', weigh: '_ _ _ _ _ _ > ⚔+', swarm: '⚔ b13579', snatch: '_ _ _ _ > ↩', mend: 'b9 > K♥+', learn: '▲ b5 > ⛨ b5', rage: '⚔ > ⚔+ > ⚔++', twin: '⚔ ⚔ > no ■',
};
const COLOUR = { '▲': 'c0', '●': 'c1', '■': 'c2', '◆': 'c3' }, KIND = { '⚔': 'bad', '☀': 'light', '♥': 'life', '⛨': 'hard' };

/** The drawing `line` as an element; what it says in words stands beside it while one points at it. */
export function sign(line, says = '') {
    const box = document.createElement('span'), put = (cls, text = '') => { const e = document.createElement('i'); e.className = cls; e.textContent = text; box.append(e); return e; };
    box.className = 'sign';
    if (says) { box.dataset.says = says; box.setAttribute('aria-label', says); }
    for (const mark of line.split(' ').filter(Boolean)) {
        const kind = COLOUR[mark.at(-1)];
        if (mark[0] === 'K') { put('keeper'); if (mark[1]) put('mark ' + (KIND[mark[1]] || ''), mark.slice(1)); }
        else if (mark === 'P' || mark === 'Q') put('one ' + mark);
        else if (mark === '_') put('tile any');
        else if (mark === '.') put('tile free');
        else if (mark === '>') put('to', '→');
        else if (kind && /^\d?.$/.test(mark)) put('tile ' + kind, mark);
        else if (/^b\d+$/.test(mark)) { const strip = put('strip'); for (let n = 1; n <= 9; n++) { const e = document.createElement('i'); if (mark.includes(n)) { e.className = 'on'; e.textContent = n; } strip.append(e); } }
        else put('mark ' + (KIND[mark[0]] || ''), mark);
    }
    return box;
}
