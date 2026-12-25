// read.js — an explainer as a text: what is said, and under it what happens on the board as it is said.
//
//   # What a hash map does
//
//   (1.4) Keep a [row]row of eight boxes. Ada goes into box [six]six.
//       > row: row box 8
//       > six: ada "Ada" amber; ada to box.6
//
// A paragraph is a line of the narration, with cues and pauses as narration.js has them. A line that begins with `>`
// belongs to the paragraph over it: a cue and what happens there, or, without a cue, what happens as the line begins.
// Commands are parted by `;` and come one after another:
//
//   ada "Ada" ["36"] [tone] [shape] [at sky.sun]   a thing, or a change to one: its name, a second line, its look
//   ada -> hash [: goes in]        an arrow; `-->` a dashed one, `--` a line
//   row box 8                      a row of numbered cells, box.0 to box.7; with another number it grows or shrinks
//   row list "5" "2" "9"           a row of cells with something in them
//   ada to box.6                   a thing goes into a cell, and loses its arrows
//   swap list.0 list.1             two cells change places
//   ada becomes winner             a thing goes on under another name
//   mark box.6 ada                 these are lit and the rest is pale; `mark` alone lights all again
//   send ada -> hash ["1"]         something runs along an arrow
//   draw sky sun=1 [over 2]        a drawing of your own (board.js) with its numbers, which go there in `over` seconds
//   figure cost                    a figure of lib/figure; `figure cost becomes gain` turns it into another
//   flow down                      which way arrows go: right, down, left or up
//   drop ada box                   takes things away; `clear` all, `clear but ada box` all but these

export const TONES = ['plain', 'blue', 'amber', 'green', 'red', 'purple', 'grey', 'dark'];
export const SHAPES = ['box', 'pill', 'circle', 'diamond', 'cylinder', 'text'];
const OWN = ['row', 'swap', 'mark', 'send', 'draw', 'figure', 'flow', 'drop', 'clear'], NAME = /^[a-z_][\w-]*$/i, REF = /^[a-z_][\w-]*(?:\.\d+)?$/i;

const wrong = (what) => { throw new Error(what); };

/** One command as data; throws what is amiss with it. */
export function parseCommand(source) {
    const strings = [], s = source.trim().replace(/"([^"]*)"/g, (_m, q) => { strings.push(q.replace(/\\n/g, '\n')); return `"${strings.length - 1}"`; }), text = (w) => { const m = /^"(\d+)"$/.exec(w || ''); return m ? strings[Number(m[1])] : null; };
    if (/"(?!\d+")(?!\s|:|$)/.test(s)) wrong('a quotation mark has no fellow');
    const words = s.split(/\s+/), [first, ...rest] = words, refs = (list, least = 0) => { if (list.length < least) wrong(`"${first}" of what?`); for (const r of list) if (!REF.test(r)) wrong(`"${r}" is no name`); return list; };
    let m;
    if (first === 'send') {
        m = /^send\s+(\S+)\s+->\s+(\S+)(?:\s+("\d+"))?$/.exec(s) || wrong('send goes: send a -> b "what"');
        return { do: 'send', from: refs([m[1]])[0], to: refs([m[2]])[0], text: text(m[3]) || '' };
    }
    if ((m = /^(\S+)\s+(->|-->|--)\s+([^\s:]+)(?:\s*:\s*(.+))?$/.exec(s))) return { do: 'join', from: refs([m[1]])[0], to: refs([m[3]])[0], line: m[2], label: m[4] ? text(m[4]) || m[4] : '' };
    if (first === 'row') {
        const [id, ...of] = rest, labels = of.map(text);
        if (!NAME.test(id || '')) wrong('a row needs a name');
        if (of.length === 1 && /^\d+$/.test(of[0])) return { do: 'row', id, count: Number(of[0]) };
        if (!of.length || labels.includes(null)) wrong('a row has a number of cells, or what is in each, "in" "quotes"');
        return { do: 'row', id, labels };
    }
    if (first === 'swap') { if (rest.length !== 2) wrong('swap goes: swap a.0 a.1'); return { do: 'swap', cells: refs(rest) }; }
    if (first === 'mark') return { do: 'mark', ids: refs(rest) };
    if (first === 'drop') return { do: 'drop', ids: refs(rest, 1) };
    if (first === 'clear') { if (rest.length && rest[0] !== 'but') wrong('clear goes: clear, or clear but a b'); return { do: 'clear', but: refs(rest.slice(1)) }; }
    if (first === 'flow') { if (!['right', 'down', 'left', 'up'].includes(rest[0])) wrong('flow goes right, down, left or up'); return { do: 'flow', way: rest[0] }; }
    if (first === 'figure') {
        if (!NAME.test(rest[0] || '') || (rest.length > 1 && !(rest[1] === 'becomes' && rest.length === 3))) wrong('figure goes: figure a, or figure a becomes b');
        return { do: 'figure', name: rest[0], ...(rest[2] ? { next: rest[2] } : {}) };
    }
    if (first === 'draw') {
        const [name, ...of] = rest, values = {}, k = of.indexOf('over'), over = k < 0 ? null : Number(of[k + 1]);
        if (!NAME.test(name || '')) wrong('draw what?');
        if (k >= 0 && !(over > 0 && of.length === k + 2)) wrong('"over" comes last, with seconds');
        for (const v of k < 0 ? of : of.slice(0, k)) { const q = /^([a-z_]\w*)=(-?\d*\.?\d+)$/i.exec(v) || wrong(`"${v}" is no name=number`); values[q[1]] = Number(q[2]); }
        return { do: 'draw', name, values, ...(over ? { over } : {}) };
    }
    if (!NAME.test(first)) wrong(`"${source.trim()}" is nothing I know: a command begins with a name or one of ${OWN.join(', ')}`);
    if (rest[0] === 'to' && rest.length === 2) return { do: 'to', id: first, cell: refs([rest[1]])[0] };
    if (rest[0] === 'becomes' && rest.length === 2) return { do: 'becomes', id: first, next: NAME.test(rest[1]) ? rest[1] : wrong(`"${rest[1]}" is no name`) };
    const out = { do: 'put', id: first };
    for (let i = 0; i < rest.length; i++) {
        const w = rest[i], q = text(w);
        if (q !== null) { if (out.label === undefined) out.label = q; else if (out.detail === undefined) out.detail = q; else wrong('a thing has a name and one line more'); }
        else if (TONES.includes(w)) out.tone = w;
        else if (SHAPES.includes(w)) out.shape = w;
        else if (w === 'at' && /^[\w-]+\.[\w-]+$/.test(rest[i + 1] || '')) out.at = rest[++i];
        else wrong(`"${w}" is no tone (${TONES.join(', ')}) and no shape (${SHAPES.join(', ')})`);
    }
    return out;
}

const parted = (s) => s.match(/(?:"[^"]*"|[^;"]|")+/g) || [];

/**
 * An explainer's text as data: { title, script, acts }. `script` is the narration for recordScript, one text a line;
 * `acts` are [{ cue, line, source, commands }], `line` counting the lines of the narration. Throws all that is amiss, by line of the text.
 */
export const readExplainer = (source) => readActs(source, parseCommand, 'explain');

/** The same for a text whose commands are another's: `parse(text)` makes one of them, `who` says whose text it is when something is amiss. */
export function readActs(source, parse, who) {
    const problems = [], script = [], acts = [], names = new Set();
    let title = '', said = [], own = [];
    const close = () => {
        if (!said.length && !own.length) return;
        let words = said.join(' ');
        if (!words) { problems.push(`line ${own[0].n}: this happens under no words`); own = []; return; }
        const cues = new Set([...words.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1])), line = script.length;
        for (const { n, text } of own) {
            const m = /^([\w-]+):\s+(.+)$/.exec(text), start = `~${line}`, cue = m ? m[1] : start;
            if (m && !cues.has(cue)) problems.push(`line ${n}: "[${cue}]" is not in the words over it${cues.size ? `, which have ${[...cues].join(', ')}` : ''}`);
            if (!m && !cues.has(start)) { cues.add(start); words = words.replace(/^(\s*\(\d+(?:\.\d+)?\)\s*)?/, (q) => `${q}[${start}]`); }
            const commands = [];
            for (const c of parted(m ? m[2] : text)) if (c.trim()) try { commands.push(parse(c)); } catch (e) { problems.push(`line ${n}: ${e.message}`); }
            acts.push({ cue, line, source: n, commands });
        }
        for (const c of cues) { if (names.has(c)) problems.push(`the cue ${c} is there twice`); names.add(c); }
        script.push(words);
        said = []; own = [];
    };
    source.split('\n').forEach((raw, i) => {
        const text = raw.trim();
        if (!text) close();
        else if (/^#\s/.test(text)) { close(); title = text.slice(1).trim(); } else if (text[0] === '>') own.push({ n: i + 1, text: text.slice(1).trim() });
        else { if (own.length) close(); said.push(text); }
    });
    close();
    if (!script.length) problems.push('nothing is said');
    if (problems.length) throw new Error(`${who}:\n${problems.join('\n')}`);
    return { title, script, acts };
}
