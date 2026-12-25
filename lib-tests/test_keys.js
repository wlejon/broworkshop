// Keys as they are written on a Mac and elsewhere, alone and in a page's tips.
import { done, eq, frames, test } from '/lib/kit/test.js';
import { keyText, keyTips } from '/lib/kit/keys.js';

test('a key, and a text with keys in it', () => {
    eq(keyText('Ctrl+Shift+S', true), '\u21e7\u2318S');
    eq(keyText('Ctrl+Alt+S', true), '\u2325\u2318S');
    eq(keyText('Alt+ArrowUp', true), '\u2325ArrowUp');
    eq(keyText('Undo (Ctrl+Z), redo (Ctrl+Y)', true), 'Undo (\u2318Z), redo (\u2318Y)');
    eq(keyText('Larger (Ctrl++), 1 + 1', true), 'Larger (\u2318+), 1 + 1');
    eq(keyText('Terminal (Ctrl+`)', true), 'Terminal (\u2303`)');
    eq(keyText('Shift and Alt', true), 'Shift and Alt');
    eq(keyText('Ctrl+Shift+S', false), 'Ctrl+Shift+S');
});

test('a tip says a Mac\'s keys without the pointer on it, also one written later', () => {
    document.body.innerHTML = '<div id="page"><button id="b" title="Undo (Ctrl+Z)">x</button></div>';
    const page = document.querySelector('#page'), b = document.querySelector('#b');
    keyTips(page, true);
    eq(b.title, 'Undo (\u2318Z)');
    b.title = 'Undo: a line (Ctrl+Z)'; frames(1);
    eq(b.title, 'Undo: a line (\u2318Z)');
    page.insertAdjacentHTML('beforeend', '<p><i id="i" title="Italic (Ctrl+I)">I</i></p>'); frames(1);
    eq(document.querySelector('#i').title, 'Italic (\u2318I)');
});

done('keys');
