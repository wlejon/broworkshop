// keymap.js — keys to commands. The defaults are VS Code's, and an app or a user
// adds to them in its form: { key: 'ctrl+k ctrl+c', command: 'commentLine', when: 'selection' },
// or takes one away with a command that begins with '-'. The last that fits wins.
// 'mod' is Ctrl, and Cmd on a Mac.

const MAC = /Mac/.test(navigator.platform || '');

const CODES = {
    BracketLeft: '[', BracketRight: ']', Slash: '/', Backslash: '\\', Minus: '-', Equal: '=', Comma: ',', Period: '.', Semicolon: ';', Quote: "'", Backquote: '`',
    NumpadAdd: '=', NumpadSubtract: '-', Numpad0: '0',
};
const NAMES = { arrowleft: 'left', arrowright: 'right', arrowup: 'up', arrowdown: 'down', ' ': 'space', esc: 'escape', del: 'delete', return: 'enter' };
const LONE = new Set(['control', 'shift', 'alt', 'meta', 'altgraph', 'capslock', 'numlock']);

/** A keydown as 'ctrl+shift+k'; '' for a modifier alone. */
export function keyName(e) {
    let key = String(e.key || '').toLowerCase();
    if (LONE.has(key)) return '';
    const digit = /^Digit(\d)$/.exec(e.code || '');
    if (!/^[a-z]$/.test(key)) {
        if (digit) key = digit[1];
        else if (CODES[e.code]) key = CODES[e.code];
        else if (key.length === 1 && /^Key[A-Z]$/.test(e.code || '') && (e.ctrlKey || e.altKey || e.metaKey)) key = e.code[3].toLowerCase();
    }
    key = NAMES[key] || key;
    return (e.ctrlKey ? 'ctrl+' : '') + (e.shiftKey ? 'shift+' : '') + (e.altKey ? 'alt+' : '') + (e.metaKey ? 'meta+' : '') + key;
}

function normal(chord) {
    return chord.trim().toLowerCase().split(/\s+/).map((stroke) => {
        const parts = stroke.endsWith('++') ? [...stroke.slice(0, -2).split('+'), '='] : stroke.split('+');
        const key = parts.pop();
        const mods = new Set(parts.map((p) => (p === 'mod' ? (MAC ? 'meta' : 'ctrl') : p === 'cmd' || p === 'win' ? 'meta' : p)));
        return ['ctrl', 'shift', 'alt', 'meta'].filter((m) => mods.has(m)).map((m) => m + '+').join('') + (NAMES[key] || key);
    }).join(' ');
}

const CONTEXTS = {
    suggest: (ed) => ed.completion.open,
    find: (ed) => ed.finder.open,
    snippet: (ed) => !!ed.snippet,
    ghost: (ed) => !!ed.completion.ghost,
    selection: (ed) => ed.selections.length > 1 || ed.main.anchor !== ed.main.head,
    writable: (ed) => !ed.options.readOnly,
};

export class Keymap {
    constructor(...lists) {
        this.bindings = [];
        this.first = '';       // the first stroke of a chord that was pressed
        for (const b of lists.flat()) {
            if (!b || !b.command) continue;
            const key = normal(b.key || '');
            if (b.command[0] === '-') this.bindings = this.bindings.filter((x) => !(x.command === b.command.slice(1) && (!b.key || x.key === key)));
            else this.bindings.push({ ...b, key });
        }
        this.starts = new Set(this.bindings.filter((b) => b.key.includes(' ')).map((b) => b.key.split(' ')[0]));
    }

    /** Do what a keydown is bound to; true when the key is used up. */
    press(ed, e) {
        const name = keyName(e);
        if (!name) return false;
        const chord = this.first ? this.first + ' ' + name : name;
        const pending = this.first;
        this.first = '';
        for (let i = this.bindings.length - 1; i >= 0; i--) {
            const b = this.bindings[i];
            if (b.key !== chord || !fits(ed, b.when)) continue;
            if (ed.run(b.command, b.arg)) return true;
        }
        if (pending) return true;
        if (this.starts.has(name)) { this.first = name; return true; }
        return false;
    }

    /** The key of a command, for a menu: 'Ctrl+Shift+K'. */
    keyOf(command) {
        const b = this.bindings.filter((x) => x.command === command)[0];
        return b ? b.key.replace(/(^|[+ ])(\w)/g, (m, a, c) => a + c.toUpperCase()) : '';
    }
}

function fits(ed, when) {
    if (!when) return true;
    return when.split('&&').every((w) => {
        w = w.trim();
        const not = w[0] === '!', test = CONTEXTS[not ? w.slice(1) : w];
        return test ? !!test(ed) !== not : false;
    });
}

const table = (text) => text.trim().split('\n').map((l) => { const [key, command, when] = l.trim().split(/\s*\|\s*/); return { key, command, when: when || '' }; });

const both = (rows) => rows.flatMap((b) => [b, { ...b, key: b.key.replace(/([^+]+)$/, 'shift+$1'), command: b.command + 'Select' }]);

const MOVES = both(table(`
    left       | cursorLeft
    right      | cursorRight
    up         | cursorUp
    down       | cursorDown
    pageup     | cursorPageUp
    pagedown   | cursorPageDown
    home       | cursorHome
    end        | cursorEnd
    ctrl+home  | cursorTop
    ctrl+end   | cursorBottom
    ${MAC ? 'alt+left' : 'ctrl+left'}   | cursorWordLeft
    ${MAC ? 'alt+right' : 'ctrl+right'} | cursorWordRight
`)).concat(MAC ? both(table(`
    meta+left  | cursorHome
    meta+right | cursorEnd
    meta+up    | cursorTop
    meta+down  | cursorBottom
`)) : []);

const KEYS = table(`
    enter               | newLine
    shift+enter         | newLine
    tab                 | tab
    shift+tab           | outdent
    backspace           | deleteLeft
    shift+backspace     | deleteLeft
    delete              | deleteRight
    ${MAC ? 'alt' : 'ctrl'}+backspace | deleteWordLeft
    ${MAC ? 'alt' : 'ctrl'}+delete    | deleteWordRight
    mod+enter           | insertLineAfter
    mod+shift+enter     | insertLineBefore
    mod+z               | undo
    mod+shift+z         | redo
    mod+y               | redo
    mod+u               | cursorUndo
    mod+a               | selectAll
    mod+l               | expandLineSelection
    mod+d               | addSelectionToNextFindMatch
    mod+k mod+d         | moveSelectionToNextFindMatch
    mod+shift+l         | selectHighlights
    mod+f2              | selectHighlights
    mod+alt+up          | insertCursorAbove
    mod+alt+down        | insertCursorBelow
    shift+alt+i         | insertCursorAtEndOfEachLineSelected
    ctrl+shift+alt+up   | cursorColumnSelectUp
    ctrl+shift+alt+down | cursorColumnSelectDown
    ctrl+shift+alt+left | cursorColumnSelectLeft
    ctrl+shift+alt+right | cursorColumnSelectRight
    shift+alt+right     | smartSelectExpand
    shift+alt+left      | smartSelectShrink
    alt+up              | moveLinesUp
    alt+down            | moveLinesDown
    shift+alt+up        | copyLinesUp
    shift+alt+down      | copyLinesDown
    mod+shift+k         | deleteLines
    mod+]               | indentLines
    mod+[               | outdentLines
    mod+/               | commentLine
    mod+k mod+c         | commentLine
    mod+k mod+u         | commentLine
    shift+alt+a         | blockComment
    mod+k mod+x         | trimTrailingWhitespace
    mod+shift+\\        | jumpToBracket
    mod+shift+[         | fold
    mod+shift+]         | unfold
    mod+k mod+l         | toggleFold
    mod+k mod+0         | foldAll
    mod+k mod+j         | unfoldAll
    mod+k mod+/         | foldAllBlockComments
    mod+k mod+,         | createFoldingRangeFromSelection
    alt+z               | toggleWordWrap
    ctrl+up             | scrollLineUp
    ctrl+down           | scrollLineDown
    alt+pageup          | scrollPageUp
    alt+pagedown        | scrollPageDown
    mod+=               | fontZoomIn
    mod+-               | fontZoomOut
    mod+0               | fontZoomReset
    mod+f               | find
    ${MAC ? 'meta+alt+f' : 'ctrl+h'} | replace
    f3                  | nextMatch
    shift+f3            | previousMatch
    ${MAC ? 'meta+g' : 'alt+f3'} | nextMatch
    ctrl+g              | gotoLine
    mod+f3              | nextSelectionMatch
    f8                  | nextMarker
    alt+f8              | nextMarker
    shift+alt+f8        | previousMarker
    shift+f8            | previousMarker
    ctrl+space          | suggest
    ctrl+shift+space    | signatureHelp
    f12                 | goToDefinition
    shift+f12           | goToReferences
    f2                  | rename
    mod+.               | codeAction
    shift+alt+f         | format
    mod+k mod+f         | formatSelection
    mod+k mod+i         | showHover
    mod+s               | save
    escape              | cancelSelection
    escape              | closeFind       | find
    tab                 | nextSnippetPlaceholder     | snippet
    shift+tab           | previousSnippetPlaceholder | snippet
    escape              | leaveSnippet    | snippet
    tab                 | acceptGhost     | ghost
    escape              | dismissGhost    | ghost
    up                  | suggestPrevious | suggest
    down                | suggestNext     | suggest
    pageup              | suggestPageUp   | suggest
    pagedown            | suggestPageDown | suggest
    enter               | acceptSuggestion | suggest
    tab                 | acceptSuggestion | suggest
    escape              | closeSuggest    | suggest
`);

/** The default bindings, a new list each time. */
export const defaultKeys = () => [...MOVES, ...KEYS].map((b) => ({ ...b }));
