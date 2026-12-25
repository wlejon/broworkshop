// Keys as they are written on a Mac and elsewhere, alone and in a page's tips.
import { done, eq, frames, test } from '/lib/kit/test.js';
import { keyText, keyTips } from '/lib/kit/keys.js';

test('a key, and a text with keys in it', () => {
    eq(keyText('Ctrl+Shift+S', true), '\u2318\u21e7S');
    eq(keyText('Alt+ArrowUp', true), '\u2325ArrowUp');
    eq(keyText('Undo (Ctrl+Z), redo (Ctrl+Y)', true), 'Undo (\u2318Z), redo (\u2318Y)');
    eq(keyText('Larger (Ctrl++), 1 + 1', true), 'Larger (\u2318+), 1 + 1');
    eq(keyText('Shift and Alt', true), 'Shift and Alt');
    eq(keyText('Ctrl+Shift+S', false), 'Ctrl+Shift+S');
});

test('a tip is right when the pointer comes to it, also one written later', () => {
    document.body.innerHTML = '<div id="page"><button id="b" title="Undo (Ctrl+Z)" style="width:100px;height:40px"><b>x</b></button></div>';
    const b = document.querySelector('#b'), r = b.getBoundingClientRect();
    keyTips(document.querySelector('#page'), true);
    mouseMove(r.left + r.width / 2, r.top + r.height / 2); frames(1);
    eq(b.title, 'Undo (\u2318Z)');
    mouseMove(r.right + 200, r.bottom + 200); frames(1);
    b.title = 'Undo: a line (Ctrl+Z)';
    mouseMove(r.left + r.width / 2, r.top + r.height / 2); frames(1);
    eq(b.title, 'Undo: a line (\u2318Z)');
});

done('keys');
