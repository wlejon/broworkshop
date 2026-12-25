// store.js — notes (localStorage) and settings (prefStore).
// A note: { id, title, content, tags, pinned, favorite, createdAt, modifiedAt }.

import { prefStore } from "/lib/kit/prefs.js";

export const NOTES_KEY = 'desktop_notebook:documents';
const UNTITLED = 'New note';

// Same key as before the kit port, so saved settings carry over.
export const prefs = prefStore('desktop_notebook:settings', {
    theme: 'dark',            // dark | light | sepia | obsidian
    viewMode: 'split',        // split | editor | preview
    zoom: 100,
    activeDocId: null,
});

/** Newest first. Mutated in place, so importers always see the live list. */
export const notes = [];

export function loadNotes() {
    let list = [];
    try { list = JSON.parse(localStorage.getItem(NOTES_KEY)) || []; } catch (e) {}
    notes.splice(0, notes.length, ...list);
    if (!notes.length) createNote(); else saveNotes();
}

export function saveNotes() {
    try { localStorage.setItem(NOTES_KEY, JSON.stringify(notes)); } catch (e) {}
}

export function getNote(id) { return notes.find((n) => n.id === id) || null; }

export function createNote(title, content) {
    const now = new Date().toISOString();
    const note = {
        id: 'doc_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
        title: title || titleOf(content) || UNTITLED, content: content || '', tags: [],
        pinned: false, favorite: false, createdAt: now, modifiedAt: now,
    };
    notes.unshift(note);
    saveNotes();
    return note;
}

/** The first line of `content` that says something, without its marks, clipped; or null. */
export function titleOf(content) {
    for (const line of String(content || '').split('\n')) {
        const said = line.replace(/^[\s#>*+-]*(\[[ xX]\]\s*)?/, '').replace(/[*_`~]/g, '').trim();
        if (said) return said.length > 40 ? said.slice(0, 39).trimEnd() + '…' : said;
    }
    return null;
}

/** Save new content; the title follows its first line. */
export function updateNote(id, content) {
    const note = getNote(id);
    if (!note) return null;
    note.content = content;
    note.modifiedAt = new Date().toISOString();
    note.title = titleOf(content) || UNTITLED;
    saveNotes();
    return note;
}

/** Remove a note; an emptied notebook gets a blank one. */
export function deleteNote(id) {
    const i = notes.findIndex((n) => n.id === id);
    if (i < 0) return false;
    notes.splice(i, 1);
    if (!notes.length) createNote();
    saveNotes();
    return true;
}

export function togglePin(id) {
    const note = getNote(id);
    if (note) { note.pinned = !note.pinned; saveNotes(); }
    return note;
}

/** Notes matching `query` (title or content), pinned first. */
export function searchNotes(query) {
    const q = String(query || '').toLowerCase().trim();
    const hits = q ? notes.filter((n) => n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q)) : notes.slice();
    return hits.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
}
