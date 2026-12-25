// affix.js — the rules by which a word has its forms: "try" with "ies" for "y".
//
// The notation is that of Hunspell's .aff files, which are read whole; a rule
// takes `strip` off a word that fits `test` and puts `add` there. A rule can
// name others that may follow it (`cont`).

/** The bytes of a dictionary file as text, by the encoding its SET line says, or `set`. */
export function decode(bytes, set = null) {
    if (typeof bytes === 'string') return bytes;
    const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    let name = set;
    if (!name) {
        let head = '';
        for (let i = 0; i < Math.min(data.length, 4096); i++) head += String.fromCharCode(data[i]);
        name = encodingOf(head);
    }
    const label = name.toLowerCase().replace(/^iso-?8859-?(\d+)$/, 'iso-8859-$1').replace(/^microsoft-cp(\d+)$/, 'windows-$1').replace(/^cp-?(\d+)$/, 'windows-$1').replace(/^utf-?8$/, 'utf-8');
    return new TextDecoder(label).decode(data).replace(/^\uFEFF/, '');
}

export const encodingOf = (text) => /^\s*SET\s+(\S+)/m.exec(text)?.[1] || 'ISO8859-1';

const NONE = new Set();
const tests = new Map();

/** What a word has to end (or begin) with, as a pattern, or null when any will do. */
function testOf(condition, suffix) {
    if (!condition || condition === '.') return null;
    const key = (suffix ? '$' : '^') + condition;
    if (!tests.has(key)) {
        // Inside brackets a - is itself; outside only . and brackets have a meaning.
        const source = condition.replace(/\[(\^?)([^\]]*)\]|[\\^$.*+?(){}|/-]/g, (c, not, set) => (
            set !== undefined ? `[${not}${set.replace(/[\\\]^-]/g, '\\$&')}]` : c === '.' ? '.' : c === '-' ? '-' : `\\${c}`));
        tests.set(key, new RegExp(suffix ? `${source}$` : `^${source}`, 'u'));
    }
    return tests.get(key);
}

export class Affixes {
    constructor(text = '') {
        /** Rules by what they add: `{ flag, cross, strip, add, test, cont }`. */
        this.prefixes = new Map();
        this.suffixes = new Map();
        this.longest = 0;           // of what a suffix adds
        this.mode = 'char';         // how flags are written
        this.sets = new Map();
        this.aliases = [];
        this.words = {};            // COMPOUNDFLAG, NEEDAFFIX and such: their flag
        this.compoundMin = 3;
        this.replaces = [];         // [wrong, right], `^` and `$` for the edges
        this.letters = '';          // to try, the commonest first
        this.keyboard = null;       // rows of keys
        this.input = [];            // [from, to] before a word is looked up
        this.read(text);
    }

    /** Flags as a set; the same writing gives the same set. */
    flags(written) {
        if (!written) return NONE;
        return this.aliases.length && /^\d+$/.test(written) ? this.aliases[Number(written) - 1] || NONE : this.plain(written);
    }

    /** Flags as they are written, not by the number of a set. */
    plain(written) {
        let set = this.sets.get(written);
        if (set) return set;
        if (this.mode === 'long') set = new Set(written.match(/../gsu) || []);
        else if (this.mode === 'num') set = new Set(written.split(','));
        else set = new Set(written);
        this.sets.set(written, set);
        return set;
    }

    read(text) {
        const heads = new Map();
        let aliases = false;
        for (const line of text.split(/\r?\n/)) {
            const [name, ...rest] = line.trim().split(/\s+/);
            if (!name || name[0] === '#') continue;
            const [a, b, c, d] = rest;
            switch (name) {
                case 'FLAG': this.mode = a; break;
                case 'AF':
                    // The first line only says how many there are.
                    if (aliases) this.aliases.push(this.plain(a));
                    aliases = true;
                    break;
                case 'PFX': case 'SFX': {
                    const key = name + a;
                    if (!heads.has(key)) heads.set(key, { cross: b === 'Y' });
                    else this.add(name === 'SFX', a, heads.get(key).cross, b, c, d);
                    break;
                }
                case 'REP': if (b !== undefined) this.replaces.push([a, b.replace(/_/g, ' ')]); break;
                case 'ICONV': if (b !== undefined) this.input.push([a, b]); break;
                case 'TRY': this.letters = a; break;
                case 'KEY': this.keyboard = a.split('|'); break;
                case 'COMPOUNDMIN': this.compoundMin = Math.max(1, Number(a) || 3); break;
                case 'COMPOUNDFLAG': case 'COMPOUNDBEGIN': case 'COMPOUNDMIDDLE': case 'COMPOUNDLAST': case 'COMPOUNDEND': case 'ONLYINCOMPOUND':
                case 'COMPOUNDPERMITFLAG': case 'NEEDAFFIX': case 'PSEUDOROOT': case 'FORBIDDENWORD': case 'KEEPCASE': case 'NOSUGGEST': case 'CIRCUMFIX':
                    this.words[{ PSEUDOROOT: 'NEEDAFFIX', COMPOUNDEND: 'COMPOUNDLAST' }[name] || name] = a;
                    break;
            }
        }
    }

    add(suffix, flag, cross, strip, added, condition) {
        const slash = added.indexOf('/'), add = slash < 0 ? added : added.slice(0, slash);
        const rule = {
            flag, cross, strip: strip === '0' ? '' : strip, add: add === '0' ? '' : add,
            test: testOf(condition, suffix), cont: slash < 0 ? NONE : this.flags(added.slice(slash + 1)),
        };
        const map = suffix ? this.suffixes : this.prefixes;
        if (!map.has(rule.add)) map.set(rule.add, []);
        map.get(rule.add).push(rule);
        if (suffix) this.longest = Math.max(this.longest, rule.add.length);
    }

    /** What `word` is when each of the common mistakes the rules name is put right. */
    *replaced(word) {
        for (const [from, to] of this.replaces) {
            const start = from[0] === '^', end = from.length > 1 && from.endsWith('$'), find = from.slice(start ? 1 : 0, end ? -1 : undefined);
            for (let at = word.indexOf(find); find && at >= 0; at = word.indexOf(find, at + 1)) {
                if ((!start || at === 0) && (!end || at + find.length === word.length)) yield word.slice(0, at) + to + word.slice(at + find.length);
            }
        }
    }

    /** Every way a suffix can be taken off: `{ rule, base }`. */
    *endings(word) {
        for (let n = Math.min(this.longest, word.length - 1); n >= 0; n--) {
            for (const rule of this.suffixes.get(n ? word.slice(-n) : '') || []) {
                if (!rule.add && !rule.strip) continue;
                const base = word.slice(0, word.length - n) + rule.strip;
                if (!rule.test || rule.test.test(base)) yield { rule, base };
            }
        }
    }

    *beginnings(word) {
        for (const [add, rules] of this.prefixes) {
            if (word.length <= add.length || !word.startsWith(add)) continue;
            for (const rule of rules) {
                const base = rule.strip + word.slice(add.length);
                if (!rule.test || rule.test.test(base)) yield { rule, base };
            }
        }
    }
}

/** How English words have their forms, for lists of words that have no rules of their own. */
export const ENGLISH = `
SET UTF-8
TRY esianrtolcdugmphbyfvkwzxjq'
SFX S Y 5
SFX S y ies [^aeiou]y
SFX S 0 s [aeiou]y
SFX S 0 es [sxz]
SFX S 0 es [cs]h
SFX S 0 s [^sxzhy]
SFX S 0 s [^cs]h
SFX D Y 4
SFX D 0 d e
SFX D y ied [^aeiou]y
SFX D 0 ed [^ey]
SFX D 0 ed [aeiou]y
SFX G Y 2
SFX G e ing [^eoy]e
SFX G 0 ing [^e]
SFX G 0 ing [eoy]e
SFX L Y 3
SFX L y ily [^aeiou]y
SFX L le ly [^aeiou]le
SFX L 0 ly [^y]
SFX N Y 2
SFX N y iness [^aeiou]y
SFX N 0 ness [^y]
SFX M Y 1
SFX M 0 's .
SFX P Y 1
SFX P 0 ' s
${[...'bdgklmnprt'].map((c) => `SFX K Y 1\nSFX K 0 ${c}ed [^aeiou][aeiou]${c}\nSFX K 0 ${c}ing [^aeiou][aeiou]${c}`).join('\n').replace(/\nSFX K Y 1/g, '')}
REP 1
REP ie ei
REP ei ie
REP ph f
REP f ph
REP shun tion
REP tion sion
REP sion tion
REP ant ent
REP ent ant
REP ance ence
REP ence ance
REP able ible
REP ible able
REP ^alot$ a_lot
`;
