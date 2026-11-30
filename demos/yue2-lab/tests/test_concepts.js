// The Radio's own concepts, without YuE2: concepts honour the "what plays"
// pins, the lyrics written from a concept's seed are in YuE2's section format
// in every language, the structure check catches malformed lyrics, the supply
// on the page writes concepts that do not come from the Song panel, and
// re-roll / edit / restyle act on what is not handed to a stream yet.
import { check, eq, frames, clickOn, setValue, text, q, test, done } from "/lib/kit/test.js";
import { GENRES, MOODS, VOCALS, LANGUAGES, defaultStyle, rollConcept, conceptStyle, validateLyrics,
         conceptSong } from "/app/lib/concepts.js";
import { writeLyrics } from "/app/lib/lyrics.js";
import { radioSupply, radioStyle } from "/app/lib/radio.js";

frames(5);

test('a concept honours each pin and is random where not pinned', () => {
    const free = new Set();
    for (let s = 1; s <= 40; s++) {
        const c = rollConcept(defaultStyle(), s);
        check(GENRES.includes(c.genre) && MOODS.includes(c.mood) && VOCALS.includes(c.vocal), 'drawn from the vocabularies: ' + JSON.stringify(c));
        check(c.instruments.length >= 2 && c.bpm >= 50 && c.bpm <= 200, 'instruments and a bpm');
        free.add(c.genre);
    }
    check(free.size >= 6, 'unpinned genres vary: ' + free.size);
    eq(JSON.stringify(rollConcept(defaultStyle(), 7)), JSON.stringify(rollConcept(defaultStyle(), 7)), 'a seed draws the same concept');
    const style = { genres: [GENRES[0], GENRES[1]], mood: MOODS[2], instruments: ['piano', 'cello'], vocal: 'instrumental', bpm: [100, 104] };
    for (let s = 1; s <= 20; s++) {
        const c = rollConcept(style, s);
        check(style.genres.includes(c.genre), 'genre pinned: ' + c.genre);
        eq(c.mood, MOODS[2], 'mood pinned');
        eq(c.instruments.join(), 'piano,cello', 'instruments pinned');
        eq(c.vocal, 'instrumental', 'vocal pinned');
        check(c.bpm >= 100 && c.bpm <= 104, 'bpm in the pinned range: ' + c.bpm);
        const st = conceptStyle(c);
        check(st.includes(c.genre) && st.includes(c.bpm + ' bpm') && st.includes('piano'), 'style text: ' + st);
    }
});

test('structure checks catch malformed lyrics', () => {
    const bad = (t, re, msg, o) => { const v = validateLyrics(t, o); check(!v.ok && v.errors.some((e) => re.test(e)), msg + ': ' + v.errors.join('; ')); };
    bad('[Verse]\nhello\n\n[Chorus]\nhi\n\n[Outro]\n', /start with \[Intro\]/, 'no intro');
    bad('[Intro]\n\n[Verse]\nhello\n\n[Outro]\n', /Verse\] and a \[Chorus/, 'no chorus');
    bad('[Intro]\n\n[Verse]\nhello\n\n[Chorus]\nhi\n\n[Outro]\nlast words\n', /bare/, 'sung outro');
    bad('[Intro]\n\n[Verse]\nhello\n\n[Chorus]\nhi\n\n[Hook]\nyo\n\n[Outro]\n', /unknown section/, 'unknown tag');
    bad('[Intro]\n\n[Verse]\nhello\n\n[Outro]\n', /instrumental has sung/, 'sung instrumental', { instrumental: true });
    bad('[Intro]\n\n[Verse]\nhello\n\n[Chorus]\nhi\n\n[Outro]', /trailing newline/, 'no trailing newline');
    check(validateLyrics('[Intro]\n\n[Instrumental]\n\n[Outro]\n', { instrumental: true }).ok, 'an instrumental validates');
});

test('written lyrics validate in every language, and a seed writes the same song', () => {
    const vocal = { genres: [], mood: null, instruments: [], vocal: 'female vocal', bpm: null };
    for (const language of LANGUAGES) {
        for (let s = 1; s <= 20; s++) {
            const c = rollConcept(vocal, s);
            const w = writeLyrics(c, language);
            const v = validateLyrics(w.lyrics);
            check(v.ok && w.title, language + ' #' + s + ': ' + v.errors.join('; ') + '\n' + w.lyrics);
            c.lyrics = w.lyrics; c.title = w.title;
            const req = conceptSong(c);
            eq([req.style, req.lyrics, req.seed, req.tag], [conceptStyle(c), w.lyrics, c.seed, w.title], 'the stream request');
        }
        const c = rollConcept(vocal, 9);
        eq(JSON.stringify(writeLyrics(c, language)), JSON.stringify(writeLyrics(c, language)), language + ' is deterministic per seed');
    }
});

test('the page supply writes its own concepts, not the Song panel\'s', () => {
    const SENTINEL = 'zzsentinel genre';
    setValue('#style', SENTINEL + ', 99 bpm');
    setValue('#lyrics', '[Verse]\nsentinel line\n');
    clickOn('[data-tab=radio]'); frames(2);
    const supply = radioSupply();
    supply.prime();
    frames(3);
    const ideas = supply.entries.filter((e) => e.state === 'ready');
    check(ideas.length >= 2, 'concepts written ahead: ' + ideas.length);
    for (const e of ideas) {
        const st = conceptStyle(e.concept);
        check(!st.includes('zzsentinel') && !e.concept.lyrics.includes('sentinel'), 'not from the Song panel: ' + st);
        check(validateLyrics(e.concept.lyrics, { instrumental: e.concept.vocal === 'instrumental' }).ok, 'its lyrics validate');
        check(e.by === 'instrumental' || LANGUAGES.includes(e.by), 'written in a language: ' + e.by);
    }
    const rows = document.querySelectorAll('#radio-concepts .radio-concept');
    eq(rows.length, ideas.length, 'one row per concept');
    check(/idea/.test(rows[0].textContent), 'row state: ' + rows[0].textContent);
    check(q('#radio-concepts .radio-concept-tags').textContent.length > 5, 'tags shown');
    check(q('#radio-concepts .radio-concept-lyrics').textContent.length > 0, 'a lyrics preview');
});

test('re-roll, edit, and a pinned style re-concepts what waits', () => {
    const supply = radioSupply();
    const e = supply.entries.find((x) => x.state === 'ready');
    const before = JSON.stringify(e.concept);
    clickOn(q('#radio-concepts .radio-concept[data-id="' + e.id + '"] .radio-concept-reroll'));
    frames(2);
    eq(e.state, 'ready', 're-rolled concept written');
    check(JSON.stringify(e.concept) !== before, 'a new concept in its place');

    clickOn(q('#radio-concepts .radio-concept[data-id="' + e.id + '"] .radio-concept-edit'));
    frames(2);
    setValue('.radio-edit-lyrics', '[Verse]\nno intro\n');
    clickOn('.radio-edit-save'); frames(2);
    check(q('.radio-concept-editor') && /Intro/.test(text('.radio-concept-editor')), 'a malformed edit is refused with the reason');
    setValue('.radio-edit-title', 'My Title');
    const inst = e.concept.vocal === 'instrumental';
    const mine = inst ? '[Intro]\n\n[Instrumental]\n\n[Interlude]\n\n[Outro]\n'
                      : '[Intro]\n\n[Verse]\nmy own line\n\n[Chorus]\nmy own chorus\n\n[Outro]\n';
    setValue('.radio-edit-lyrics', mine);
    clickOn('.radio-edit-save'); frames(2);
    const ed = document.querySelector('.radio-concept-editor');
    check(!ed, 'editor closes on a valid edit: ' + (ed ? ed.textContent : ''));
    eq(e.concept.title, 'My Title', 'title edited');
    eq(e.concept.lyrics, mine, 'lyrics edited');
    check(/edited/.test(e.by), 'marked edited: ' + e.by);
    check(/My Title/.test(text('#radio-concepts')), 'the row shows it');

    // Pin a genre and a mood: what waits is re-conceptualised under them.
    const g = GENRES[3];
    clickOn(q('#radio-style .radio-style-genres .k-chip[data-v="' + g + '"]'));
    setValue('#radio-mood', MOODS[1]);
    eq(radioStyle.genres.join(), g, 'genre pinned in the shared style');
    eq(radioStyle.mood, MOODS[1], 'mood pinned');
    frames(2);
    for (const x of supply.entries.filter((y) => y.state === 'ready'))
        eq([x.concept.genre, x.concept.mood], [g, MOODS[1]], 'restyled concept #' + x.id);
    clickOn(q('#radio-style .radio-style-genres .k-chip[data-v="' + g + '"]'));
    setValue('#radio-mood', '');
    eq(radioStyle.genres.length + (radioStyle.mood ? 1 : 0), 0, 'pins cleared');
});

done('yue2-lab concepts');
