// Desktop Notebook: a blank start, the preview's tables / tasks / callouts,
// typing + autosave + title from the first line, ribbon formatting, undo/redo,
// task checkboxes writing back to the source, find & replace, search, pin,
// delete, view modes, zoom, themes, and the file IO the dialogs call.
// Run: scripts/validate.sh tools/desktop-notebook

import { check, eq, test, done, frames, clickOn, typeInto, setValue, press, text, q, shot } from "/lib/kit/test.js";
import { renderMarkdown } from "/lib/markdown.js";
import { notes, prefs, loadNotes, getNote, titleOf, NOTES_KEY } from "/app/lib/store.js";
import { page, openNote, newNote, run } from "/app/lib/app.js";
import { countMatches } from "/app/lib/find.js";
import { readNoteFile, writeMarkdown, writeHtml } from "/app/lib/files.js";

const CTRL = 0x0040;
const fs = require('fs');
const savedNotes = localStorage.getItem(NOTES_KEY);
const savedPrefs = prefs.snapshot();
const tmp = require('os').tmpdir().replace(/\\/g, '/') + '/bro-notebook-test';
const ta = () => page.editor.ta;
const wait = (ms) => { for (let t = 0; t < ms; t += 50) advanceTime(50); frames(1); };

const at = new Date().toISOString();
const note = (id, title, pinned, content) => ({ id, title, pinned, favorite: false, tags: [], createdAt: at, modifiedAt: at, content });
const NOTES = [
    note('doc_garden', 'The garden in spring', true,
        '# The garden in spring\n\nSow the **beans** first.\n\n| Bed | Plant |\n| :--- | :--- |\n| North | Beans |\n\n> [!TIP]\n> Water in the evening.'),
    note('doc_soup', 'Soup', false, 'Soup\n\nCarrots, onions and a leek.'),
    note('doc_house', 'The house & the roof', false,
        '# The house & the roof\n\n- [x] Gutters\n- [ ] Tiles\n\n| Who | When |\n| :--- | :---: |\n| Roofer | May |\n'),
];

try {
    run('view.split');
    run('view.zoomReset');
    run('view.theme.dark');

    test('a new notebook opens on one blank note; the first line names it', () => {
        localStorage.removeItem(NOTES_KEY);
        page.modified = false;
        loadNotes();
        openNote(notes[0]);
        frames(1);
        eq([notes.length, ta().value, text('#docTitle')], [1, '', 'New note'], 'blank');
        newNote();
        eq(notes.length, 1, 'a blank note is used again, not left behind');
        eq(titleOf('\n- [ ] **Milk** and eggs\nbread'), 'Milk and eggs', 'marks are left out of the title');
        eq(titleOf('  \n---\n'), null, 'a rule is no title');
    });

    localStorage.setItem(NOTES_KEY, JSON.stringify(NOTES));
    loadNotes();
    openNote(getNote('doc_garden'));
    frames(2);

    test('markdown extensions stay opt-in', () => {
        const src = '| a | b |\n| - | - |\n| 1 | 2 |\n\n- [x] done\n\n> [!NOTE]\n> hi';
        const plain = renderMarkdown(src);
        check(plain.indexOf('<table') < 0 && plain.indexOf('md-task') < 0 && plain.indexOf('md-alert') < 0, 'defaults unchanged');
        const rich = renderMarkdown(src, { tables: true, tasks: true, alerts: true });
        check(/<table class="md-table">/.test(rich) && /<td>1<\/td>/.test(rich), 'table');
        check(/class="md-task done"/.test(rich) && /data-task-index="0" checked/.test(rich), 'task');
        check(/md-alert-note/.test(rich) && /<p>hi<\/p>/.test(rich), 'alert');
        check(renderMarkdown('| lone row |', { tables: true }).indexOf('<p>') === 0, 'a lone row is a paragraph');
    });

    test('three notes, one open with its preview, from the top', () => {
        eq(q('#docList').children.length, 3, 'cards');
        check(q('.doc-card.active').dataset.docId === 'doc_garden', 'active');
        eq(text('#docTitle'), 'The garden in spring', 'title');
        check(q('#previewPane .md-table'), 'table rendered');
        check(q('#previewPane .md-alert-tip'), 'tip callout rendered');
        eq(text('#statusWordCount'), '17 words', 'words, not marks');
        eq(ta().selectionStart, 0, 'the caret is at the top');
        eq(q('.doc-card[data-doc-id="doc_house"] .doc-card-preview').textContent, 'Gutters Tiles Who When Roofer May', 'no marks in what is shown of it');
        check(!/The garden/.test(q('.doc-card.active .doc-card-preview').textContent), 'the title is not said twice');
    });
    shot('note');

    test('typing marks modified, autosaves, and the title follows the first line', () => {
        clickOn('#btnNewNote');
        eq(notes.length, 4, 'note created');
        eq(text('#docTitle'), 'New note', 'new title');
        check(document.activeElement === ta(), 'ready to write');
        typeInto('#editorTextarea', '# Shopping\n\nmilk and eggs');
        check(page.modified && text('#statusSaveState') !== 'Saved', 'modified');
        wait(1400);
        check(!page.modified && text('#statusSaveState') === 'Saved', 'autosaved');
        eq(page.note.title, 'Shopping', 'title from heading');
        eq(JSON.parse(localStorage.getItem(NOTES_KEY))[0].content, '# Shopping\n\nmilk and eggs', 'persisted');
        check(q('.doc-card.active .doc-card-title').textContent === 'Shopping', 'card title');
    });

    test('ribbon wraps the selection and undo/redo walk it back', () => {
        const t = ta(), at = t.value.indexOf('milk');
        t.setSelectionRange(at, at + 4);
        clickOn('#ribbon [data-wrap^="**"]');
        check(t.value.indexOf('**milk**') > 0, 'bold: ' + t.value);
        check(q('#previewPane strong').textContent === 'milk', 'preview bold');
        clickOn('#ribbon [data-heading="2"]');
        check(/\n## \*\*milk\*\*/.test(t.value), 'heading prefix: ' + JSON.stringify(t.value));
        run('edit.undo');
        check(t.value.indexOf('## ') < 0 && t.value.indexOf('**milk**') > 0, 'undo heading');
        run('edit.undo');
        check(t.value.indexOf('**') < 0, 'undo bold');
        run('edit.redo');
        check(t.value.indexOf('**milk**') > 0, 'redo bold');
        // The keys step the same (native) history the menu does.
        press('z', CTRL);
        check(t.value.indexOf('**') < 0, 'Ctrl+Z undoes the bold: ' + JSON.stringify(t.value));
        check(document.querySelector('#previewPane strong') === null, 'and the preview follows');
        press('y', CTRL);
        check(t.value.indexOf('**milk**') > 0, 'Ctrl+Y redoes it');
    });

    test('inserting a task list and ticking it in the preview writes the source', () => {
        const t = ta();
        t.setSelectionRange(t.value.length, t.value.length);
        clickOn('#ribbon [data-block="task"]');
        frames(1);
        const boxes = document.querySelectorAll('#previewPane .md-task-box');
        eq(boxes.length, 2, 'task boxes');
        check(!boxes[0].checked && boxes[1].checked, 'initial states');
        clickOn(boxes[0]);
        frames(1);
        check(/- \[x\] Pending task/.test(t.value), 'source ticked: ' + t.value);
        check(q('#previewPane .md-task').classList.contains('done'), 'preview re-rendered done');
    });

    test('Tab indents the line under the caret', () => {
        const t = ta(), at = t.value.indexOf('- [x] Pending');
        t.focus();
        t.setSelectionRange(at, at + 3);
        press('Tab');
        check(t.value.indexOf('  - [x] Pending') > 0, 'indented: ' + JSON.stringify(t.value));
        run('edit.undo');
    });

    test('find & replace', () => {
        press('f', CTRL);
        check(!q('#findBar').hidden, 'find bar open (Ctrl+F)');
        typeInto('#findInput', 'task');
        eq(text('#findMatchCount'), '2 matches', 'count');
        eq(ta().value.slice(ta().selectionStart, ta().selectionEnd).toLowerCase(), 'task', 'match selected');
        typeInto('#replaceInput', 'job');
        clickOn('#btnReplaceAll');
        eq(countMatches(ta().value, 'task'), 0, 'replaced');
        eq(countMatches(ta().value, 'job'), 2, 'new text');
        eq(text('#findMatchCount'), 'Replaced 2 occurrences', 'report');
        clickOn('#btnCloseFind');
        check(q('#findBar').hidden, 'closed');
    });

    test('search filters the list; pin floats a note to the top', () => {
        typeInto('#docSearchInput', 'roofer');
        eq(q('#docList').children.length, 1, 'one hit');
        typeInto('#docSearchInput', 'zzzz-none');
        check(/No notes match/.test(text('#docList')), 'empty message');
        setValue('#docSearchInput', '');       // (typing nothing fires no input event)
        eq(q('#docList').children.length, 4, 'all back');
        q('.doc-card[data-doc-id="doc_house"] .doc-action.pin').click();
        frames(1);
        check(getNote('doc_house').pinned, 'pinned');
        const ids = [...document.querySelectorAll('.doc-card')].map((c) => c.dataset.docId);
        check(ids.indexOf('doc_house') < ids.indexOf(page.note.id), 'pinned sorts above unpinned: ' + ids);
    });

    test('delete asks, then opens the next note', () => {
        const id = page.note.id;
        setDialogAnswer(false);
        q('.doc-card[data-doc-id="' + id + '"] .doc-action.delete').click();
        check(getNote(id), 'kept on cancel');
        setDialogAnswer(true);
        q('.doc-card[data-doc-id="' + id + '"] .doc-action.delete').click();
        check(!getNote(id) && page.note && page.note.id !== id, 'deleted, another open');
        eq(notes.length, 3, 'notes');
    });

    test('view modes, sidebar, zoom and theme', () => {
        press('2', CTRL);
        check(q('#splitPane').classList.contains('mode-editor'), 'editor only');
        check(q('#viewModes [data-mode="editor"]').classList.contains('on'), 'mode chip');
        clickOn('#viewModes [data-mode="preview"]');
        check(q('#splitPane').classList.contains('mode-preview'), 'preview only');
        eq(prefs.data.viewMode, 'preview', 'persisted');
        clickOn('#viewModes [data-mode="split"]');
        run('view.sidebar');
        check(q('#sidebar').hidden, 'sidebar hidden');
        run('view.sidebar');
        run('view.zoomIn');
        eq(text('#statusZoom'), '110%', 'zoom');
        eq(ta().style.fontSize, '15px', 'editor font');
        run('view.zoomReset');
        run('view.theme.sepia');
        check(document.body.classList.contains('theme-sepia'), 'sepia');
        eq(prefs.data.theme, 'sepia', 'theme persisted');
    });
    openNote(getNote('doc_house'));
    shot('sepia');
    run('view.theme.obsidian');
    shot('obsidian');
    run('view.theme.dark');

    test('file IO round-trips Markdown and exports HTML', () => {
        fs.mkdirSync(tmp, { recursive: true });
        const md = writeMarkdown(tmp + '/note.md', page.editor.value);
        const back = readNoteFile(md);
        eq([back.title, back.content], ['note', page.editor.value], 'round trip');
        const html = fs.readFileSync(writeHtml(tmp + '/note.html', page.note.title, q('#previewPane').innerHTML), 'utf8');
        check(/<title>The house &amp; the roof<\/title>/.test(html) && html.indexOf('md-table') > 0, 'html page');
        fs.unlinkSync(md);
        fs.unlinkSync(tmp + '/note.html');
    });
} finally {
    if (savedNotes == null) localStorage.removeItem(NOTES_KEY); else localStorage.setItem(NOTES_KEY, savedNotes);
    prefs.restore(savedPrefs);
}
done('desktop-notebook');
