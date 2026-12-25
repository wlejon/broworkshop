// actions.js — the commands: their names, their keys, and what they do.

import {
    TRANSITIONS, addTrack, beatFrames, checkFilm, clipAt, closeGap, contactSheet, cutOut, detachSound, duplicate, edges, endOf, extract, filmLength, findBeats, findClip, findCuts,
    formatCaptions, joinedTo, kindOf, lift, move, parseTimecode, place, rateOf, retime, rippleTrim, savePicture, setClip, setEnter, setLeave, setMarkers, slip, snapCuts, split, timecode, toggleMarker,
} from '/lib/film/index.js';
import { SHADOW, says } from './inspector.js';
import { ask, pick } from './palette.js';

const frame = (app) => app.player.frame;
const chosen = (app) => [...app.selection];

// The clips that a command without a selection is about: those under the playhead, not locked, pictures first.
function here(app) {
    const ids = chosen(app), open = app.film.tracks.filter((t) => !t.locked);
    if (ids.length) return ids;
    return [...open.filter((t) => t.kind === 'picture'), ...open.filter((t) => t.kind !== 'picture')].map((t) => t.clips[clipAt(t.clips, frame(app))]).filter(Boolean).map((c) => c.id);
}

function step(app, way) {
    const f = frame(app), all = edges(app.film), to = way < 0 ? all.filter((x) => x < f).pop() : all.find((x) => x > f);
    if (to !== undefined) app.seek(to);
}

// Q and W: take off what is before, or after, the playhead, and close up.
function trimTo(app, edge) {
    const f = frame(app), id = here(app).find((x) => { const { clip } = findClip(app.film, x); return clip.at < f && endOf(clip) > f; });
    if (!id) return;
    const { clip } = findClip(app.film, id);
    app.edit(rippleTrim(app.film, id, edge, edge === 'head' ? f - clip.at : f - endOf(clip)));
    if (edge === 'head') app.seek(clip.at);
}

// What is chosen, where the playhead is over it; or else the pictures there, and the sound only
// where there are none, so that music under them stays whole.
function cutHere(app) {
    const f = frame(app), over = app.film.tracks.filter((t) => !t.locked).flatMap((t) => t.clips.filter((c) => c.at < f && endOf(c) > f).map((c) => ({ id: c.id, picture: t.kind === 'picture' })));
    const want = [over.filter((c) => app.selection.has(c.id)), over.filter((c) => c.picture), over].find((l) => l.length);
    if (want) app.edit(split(app.film, f, want.map((c) => c.id))); else app.note('The white line is over no clip');
}

// The cut nearest to the playhead, on the selected clip's track or else the lowest with one.
function nearestCut(app) {
    const one = chosen(app)[0], own = one && findClip(app.film, one).track, tracks = app.film.tracks.filter((t) => t.kind === 'picture');
    for (const track of own ? [own, ...tracks] : tracks) {
        let best = null;
        track.clips.forEach((c, i) => { if (joinedTo(track.clips, i) && (!best || Math.abs(c.at - frame(app)) < Math.abs(best.at - frame(app)))) best = c; });
        if (best) return best;
    }
    return null;
}

function dissolve(app, kind = 'dissolve') {
    const cut = nearestCut(app), len = Math.round(rateOf(app.film) / 2);
    if (!cut) { app.note('There is no cut to put it on'); return; }
    app.edit(setEnter(app.film, cut.id, cut.enter && cut.enter.kind === kind ? null : { kind, len }));
}

/** The ways the nearest cut can go, for a menu: the one it has is marked. */
export function joinWith(app) {
    const cut = nearestCut(app);
    if (!cut) return [['Two clips that meet are needed', () => {}, '']];
    const now = cut.enter ? cut.enter.kind : null, len = Math.round(rateOf(app.film) / 2);
    return [['Straight cut', () => app.edit(setEnter(app.film, cut.id, null)), now ? '' : '✓'], null, ...Object.keys(TRANSITIONS).map((kind) => [says(kind), () => { app.edit(setEnter(app.film, cut.id, { ...(cut.enter || { len }), kind })); app.seek(cut.at); }, now === kind ? '✓' : ''])];
}

function title(app) {
    let { film } = app, track = [...film.tracks].reverse().find((t) => t.kind === 'picture' && !t.locked), id;
    const at = frame(app), len = Math.round(rateOf(film) * 4);
    // Over the picture, so on a track above what is there.
    if (!track || track.clips.some((c) => c.at < at + len && endOf(c) > at)) { [film, id] = addTrack(film, 'picture'); track = { id }; }
    // White, with a shadow: it is read on a light picture too.
    [film, id] = place(film, track.id, { kind: 'text', text: 'Title', len, style: { shadow: SHADOW }, animate: { in: { kind: 'fade' }, out: { kind: 'fade' } } }, { at });
    app.edit(film, [id]);
    // Where it has faded in, ready to be written.
    app.seek(at + Math.round(rateOf(film) * 0.6));
    app.inspector.write();
}

function soundClip(app) {
    const all = app.film.tracks.filter((t) => t.kind === 'sound').flatMap((t) => t.clips), one = all.find((c) => app.selection.has(c.id));
    return one || all.reduce((a, b) => (!a || b.len > a.len ? b : a), null);
}

async function markBeats(app) {
    const clip = soundClip(app), sound = clip && app.pool.sound(app.film.media[clip.media]);
    if (!sound) { app.note('There is no sound on the timeline to find beats in'); return; }
    app.note('Listening…');
    await app.breathe();
    const { tempo, beats } = findBeats(sound);
    app.edit(setMarkers(app.film, 'beat', beatFrames(app.film, clip, beats)));
    app.note(beats.length ? `${Math.round(tempo)} beats a minute` : 'It has no regular beat');
}

function cutOnBeats(app) {
    const beats = app.film.markers.filter((m) => m.name === 'beat').map((m) => m.at), one = chosen(app)[0];
    if (!beats.length) { app.note('Mark the beats first'); return; }
    const track = one ? findClip(app.film, one).track : app.film.tracks.find((t) => t.kind === 'picture' && t.clips.length > 1);
    if (track) app.edit(snapCuts(app.film, track.id, beats, { within: Math.round(rateOf(app.film) / 3) }));
}

async function cutAtScenes(app) {
    const id = here(app).find((x) => { const f = findClip(app.film, x); return kindOf(app.film, f.track, f.clip) === 'video'; });
    if (!id) { app.note('Choose a video clip'); return; }
    const { clip } = findClip(app.film, id), start = app.film;
    const cuts = await app.work('Looking for cuts', (o) => findCuts(bro.media.openVideo(app.pool.path(start.media[clip.media])), o));
    if (!cuts || app.film !== start) return;
    let film = start;
    for (const f of beatFrames(film, clip, cuts.map((c) => c.time)).filter((x) => x > clip.at)) film = split(film, f, film.tracks.flatMap((t) => t.clips).filter((c) => c.at < f && endOf(c) > f && c.media === clip.media && c.at >= clip.at && endOf(c) <= endOf(clip)).map((c) => c.id));
    app.edit(film);
    app.note(`${cuts.length} cut${cuts.length === 1 ? '' : 's'} found`);
}

async function check(app) {
    const film = app.film, r = await app.work('Checking', async (o) => checkFilm(film, app.pool, { mix: await app.sound(), ...o }));
    if (r) app.showFindings(r.findings);
}

async function sheet(app) {
    const path = await showSaveFileDialogAsync('Picture|png', `${app.film.title} sheet.png`);
    if (!path) return;
    const s = await app.work('Making the sheet', async () => contactSheet(app.film, app.pool, { by: 'shots', count: 40, mix: await app.sound(), findings: (app.checked === app.film && app.findings) || [] }));
    if (s) { savePicture(s.canvas, path); app.note('Saved ' + path); }
}

async function speed(app) {
    const id = here(app)[0];
    if (!id) return;
    const { clip } = findClip(app.film, id), text = await ask('Speed: 1 is as it was, 0.5 half as fast, -1 backwards', typeof clip.speed === 'number' ? String(clip.speed) : '1');
    if (text !== null && Number.isFinite(Number(text)) && text !== '') app.edit(retime(app.film, id, Number(text)));
}

async function goTo(app) {
    const text = await ask('Go to: 1:02:10, 45 (frames) or 3.5s', timecode(app.film, frame(app))), f = text ? parseTimecode(app.film, text) : null;
    if (f !== null) app.seek(f);
}

function paste(app) {
    if (!app.clipboard.length) return;
    let { film } = app;
    const first = Math.min(...app.clipboard.map((c) => c.clip.at)), ids = [];
    for (const { clip, track } of app.clipboard) {
        const t = film.tracks.find((x) => x.id === track);
        if (!t || (clip.media !== undefined && !film.media[clip.media])) continue;
        const [next, id] = place(film, t.id, { ...clip, id: undefined }, { at: frame(app) + clip.at - first });
        film = next;
        ids.push(id);
    }
    app.edit(film, ids);
}

const copy = (app) => { app.clipboard = chosen(app).map((id) => findClip(app.film, id)).map(({ clip, track }) => ({ clip, track: track.id })); };

function saveCaptions(app) {
    const t = app.film.tracks.find((x) => x.kind === 'captions');
    if (!t) { app.note('There are no captions'); return null; }
    return showSaveFileDialogAsync('Captions|srt;vtt', `${app.film.title}.srt`).then((path) => { if (path) require('fs').writeFileSync(path, formatCaptions(app.film, t.id, /\.vtt$/i.test(path) ? 'vtt' : 'srt')); });
}

function gap(app) {
    let { film } = app;
    for (const t of film.tracks) if (!t.locked && t.kind === 'picture' && clipAt(t.clips, frame(app)) < 0) film = closeGap(film, t.id, frame(app));
    app.edit(film);
}

/** Every command: [id, name, keys, what it does]. Those without a name are not in the palette. */
export const actions = [
    ['play', 'Play or stop', 'space', (a) => a.player.toggle()],
    ['back', 'Play backwards', 'j', (a) => a.player.play(a.player.speed < 0 ? a.player.speed * 2 : -1)],
    ['stop', 'Stop', 'k', (a) => a.player.pause()],
    ['faster', 'Play, and faster each time', 'l', (a) => a.player.play(a.player.speed > 0 ? Math.min(8, a.player.speed * 2) : 1)],
    ['left', '', 'arrowleft', (a) => a.seek(frame(a) - 1)],
    ['right', '', 'arrowright', (a) => a.seek(frame(a) + 1)],
    ['leftFar', '', 'shift+arrowleft', (a) => a.seek(frame(a) - Math.round(rateOf(a.film)))],
    ['rightFar', '', 'shift+arrowright', (a) => a.seek(frame(a) + Math.round(rateOf(a.film)))],
    ['previous', 'To the cut before', 'arrowup', (a) => step(a, -1)],
    ['next', 'To the next cut', 'arrowdown', (a) => step(a, 1)],
    ['start', 'To the start', 'home', (a) => a.seek(0)],
    ['end', 'To the end', 'end', (a) => a.seek(filmLength(a.film))],
    ['goTo', 'Go to a time', 'ctrl+g', goTo],

    ['split', 'Split here', 's', cutHere],
    ['lift', 'Delete, leaving a gap', 'delete', (a) => a.edit(lift(a.film, chosen(a)), [])],
    ['extract', 'Delete and close up', 'shift+delete', (a) => a.edit(extract(a.film, chosen(a)), [])],
    ['trimHead', 'Trim the start to here', 'q', (a) => trimTo(a, 'head')],
    ['trimTail', 'Trim the end to here', 'w', (a) => trimTo(a, 'tail')],
    ['nudgeLeft', 'Move a frame earlier', ',', (a) => a.edit(move(a.film, chosen(a), { by: -1 }))],
    ['nudgeRight', 'Move a frame later', '.', (a) => a.edit(move(a.film, chosen(a), { by: 1 }))],
    ['slipLeft', 'Slip a frame earlier', 'alt+,', (a) => a.edit(chosen(a).reduce((f, id) => slip(f, id, -1), a.film))],
    ['slipRight', 'Slip a frame later', 'alt+.', (a) => a.edit(chosen(a).reduce((f, id) => slip(f, id, 1), a.film))],
    ['trackUp', 'Move up a track', 'alt+arrowup', (a) => a.edit(move(a.film, chosen(a), { tracks: 1 }))],
    ['trackDown', 'Move down a track', 'alt+arrowdown', (a) => a.edit(move(a.film, chosen(a), { tracks: -1 }))],
    ['closeGap', 'Close the gap here', 'g', gap],
    ['cutOut', 'Take out the selection on every track', 'ctrl+shift+delete', (a) => { const c = chosen(a).map((id) => findClip(a.film, id).clip); if (c.length) a.edit(cutOut(a.film, Math.min(...c.map((x) => x.at)), Math.max(...c.map(endOf))), []); }],
    ['speed', 'Speed', 'r', speed],
    ['duplicate', 'Duplicate', 'ctrl+d', (a) => a.edit(...duplicate(a.film, chosen(a)))],
    ['copy', 'Copy', 'ctrl+c', copy],
    ['cut', 'Cut to the clipboard', 'ctrl+x', (a) => { copy(a); a.edit(lift(a.film, chosen(a)), []); }],
    ['paste', 'Paste here', 'ctrl+v', paste],
    ['selectAll', 'Select all', 'ctrl+a', (a) => a.select(a.film.tracks.flatMap((t) => t.clips.map((c) => c.id)))],
    ['selectNone', '', 'escape', (a) => a.select([])],

    ['title', 'Add a title', 't', title],
    ['dissolve', 'Dissolve at the nearest cut', 'd', (a) => dissolve(a)],
    ['transition', 'Transition at the nearest cut', 'shift+d', async (a) => { const p = await pick('Transition', Object.keys(TRANSITIONS).map((label) => ({ label }))); if (p) dissolve(a, p.label); }],
    ['fadeOut', 'Fade to nothing at the end of the clip', '', (a) => a.edit(here(a).reduce((f, id) => setLeave(f, id, { kind: 'dissolve', len: Math.round(rateOf(f)) }), a.film))],
    ['detach', 'Put the sound on its own track', '', (a) => a.edit(here(a).reduce((f, id) => detachSound(f, id)[0], a.film))],
    ['silence', 'Leave out the clip\'s sound', '', (a) => a.edit(here(a).reduce((f, id) => setClip(f, id, { gain: null }), a.film))],
    ['addPictures', 'Add a picture track', '', (a) => a.edit(addTrack(a.film, 'picture')[0])],
    ['addSound', 'Add a sound track', '', (a) => a.edit(addTrack(a.film, 'sound', {}, 0)[0])],
    ['marker', 'Marker here', 'm', (a) => a.edit(toggleMarker(a.film, frame(a)))],
    ['beats', 'Mark the beats', 'b', markBeats],
    ['cutBeats', 'Move the cuts to the beats', 'shift+b', cutOnBeats],
    ['scenes', 'Cut where the shots change', '', cutAtScenes],

    ['undo', 'Undo', 'ctrl+z', (a) => a.undo()],
    ['redo', 'Redo', 'ctrl+shift+z', (a) => a.redo()],
    ['redo2', '', 'ctrl+y', (a) => a.redo()],
    ['new', 'New film', 'ctrl+n', (a) => (a.mayGo() ? a.newFilm() : null)],
    ['open', 'Open…','ctrl+o', (a) => a.openDialog()],
    ['save', 'Save', 'ctrl+s', (a) => a.save()],
    ['saveAs', 'Save as…', 'ctrl+shift+s', (a) => a.save(true)],
    ['import', 'Add files…', 'ctrl+i', (a) => a.importDialog()],
    ['render', 'Export the film…', 'ctrl+e', (a) => a.render()],
    ['sheet', 'Export a sheet of its shots…', '', sheet],
    ['captions', 'Export the captions…', '', saveCaptions],
    ['check', 'Look for mistakes', 'ctrl+shift+c', check],

    ['zoomIn', 'Zoom in', '=', (a) => a.timeline.zoomBy(1.4)],
    ['zoomOut', 'Zoom out', '-', (a) => a.timeline.zoomBy(1 / 1.4)],
    ['zoomFit', 'See the whole film', '\\', (a) => a.timeline.fit()],
    ['snap', 'Snapping on or off', 'n', (a) => { a.prefs.set({ snap: !a.prefs.data.snap }); a.note(a.prefs.data.snap ? 'Snapping' : 'Not snapping'); }],
    ['inspector', 'Properties on or off', 'i', (a) => { a.prefs.set({ inspector: !a.prefs.data.inspector }); a.inspector.show(); }],
    ['palette', 'Every command…', 'ctrl+p', async (a) => { const p = await pick('Find a command', actions.filter((x) => x[1] && x.id !== 'palette').map(([id, label, key]) => ({ id, label, detail: keyText(key) }))); if (p) a.run(p.id); }],
].map(([id, name, key, run]) => { const all = [id, name, key, run]; return Object.assign(all, { id, title: name, key, run }); });

const NAMES = { arrowleft: '←', arrowright: '→', arrowup: '↑', arrowdown: '↓', delete: 'Del', space: 'Space', escape: 'Esc', ctrl: /Mac/.test(navigator.platform) ? '⌘' : 'Ctrl' };
export const keyText = (key) => key.split('+').filter(Boolean).map((k) => NAMES[k] || k[0].toUpperCase() + k.slice(1)).join('+');

/** The key pressed, as it is written above. */
export function keyOf(e) {
    const k = e.key === ' ' ? 'space' : e.key.toLowerCase();
    return (e.ctrlKey || e.metaKey ? 'ctrl+' : '') + (e.altKey ? 'alt+' : '') + (e.shiftKey ? 'shift+' : '') + k;
}
