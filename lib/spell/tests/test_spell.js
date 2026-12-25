// Affixes, dictionaries, words learnt, suggestions, the folder, and a document.
import { check, eq, test, done, waitFor } from '/lib/kit/test.js';
import { Affixes, Dictionary, Speller, SpellStore, decode, distance, learnFrom, neighbours, KEYBOARDS, systemLanguages, systemWords, wordListFrom, wordsOf } from '/lib/spell/index.js';
import { proseSpelling } from '/lib/spell/prose.js';
import { openDocument } from '/lib/prose/index.js';

const fs = require('fs'), path = require('path');
const settle = (promise, what) => { let state = 0, error = null, value; promise.then((v) => { value = v; state = 1; }, (e) => { error = e; state = 2; }); waitFor(() => state, what); if (error) throw error; return value; };

const AFF = `SET UTF-8
TRY esianrtolcdugmphbyfvkwz'
REP 1
REP f ph
PFX U Y 1
PFX U 0 un .
SFX S Y 3
SFX S y ies [^aeiou]y
SFX S 0 s [aeiou]y
SFX S 0 s [^sxzhy]
SFX D Y 2
SFX D 0 d e
SFX D 0 ed [^ey]
SFX A Y 1
SFX A 0 able/S [^e]
FORBIDDENWORD !
KEEPCASE K
NOSUGGEST N
`;
const DIC = '14\ntry/S\nboy/S\nlock/UDSA\nlike/D\nParis\nword/S\nworld/S\nphone/S\nkg/K\nlocks/!\nrude/N\ncafé/S\nthe\nhouse/S\n';
const small = () => new Dictionary(AFF, DIC, 'small');
const with_ = (...sources) => { const s = new Speller(); for (const x of sources) s.add(x); return s; };

test('words of a text', () => {
    eq(wordsOf('It\u2019s a well-known file, src/main.js or me@a.b, 42 times').map((w) => w.word), ["It's", 'well', 'known', 'file', 'or', 'times']);
    eq(wordsOf('see x.y word')[1], { at: 8, word: 'word' });
});

test('affixes', () => {
    const d = small();
    eq(d.size, 14);
    for (const w of ['try', 'tries', 'boys', 'locked', 'unlock', 'unlocked', 'lockable', 'lockables', 'liked', 'The', 'THE', 'PARIS', 'Paris', 'cafés']) check(d.has(w), `${w} is right`);
    for (const w of ['trys', 'boies', 'unboy', 'likeed', 'paris', 'Kg', 'locks', 'unliked', 'hous', '']) check(!d.has(w), `${w} is wrong`);
});

test('ways of writing flags', () => {
    const body = (a) => `SFX ${a} Y 1\nSFX ${a} 0 s .\n`;
    check(new Dictionary(`FLAG long\n${body('Aa')}`, 'cat/BbAa').has('cats'), 'long');
    check(new Dictionary(`FLAG num\n${body('101')}`, 'cat/7,101').has('cats'), 'num');
    const numbered = new Dictionary(`AF 2\nAF B\nAF 1S\n${body('S')}`, 'cat/2\ndog/1');
    eq([numbered.has('cats'), numbered.has('dogs')], [true, false]);
    eq([...new Affixes('SFX A Y 1\nSFX A 0 x [^a-c.]').endings('dogx')].length, 1);
});

test('compounds', () => {
    const d = new Dictionary('COMPOUNDFLAG C\nCOMPOUNDMIN 3\nSFX N Y 1\nSFX N 0 en .\n', 'Haus/C\nTür/CN\nBoot\n');
    eq(['Haustür', 'Haustüren', 'Türhaus', 'Hausboot', 'Hausfür'].map((w) => d.has(w)), [true, true, true, false, false]);
});

test('other encodings', () => {
    const latin = Uint8Array.from([...'SET ISO8859-1\nTRY \u00e9\n'].map((c) => c.charCodeAt(0)));
    check(decode(latin).includes('TRY é'));
    check(new Dictionary(latin, Uint8Array.from([...'1\ncaf\u00e9\n'].map((c) => c.charCodeAt(0)))).has('café'));
});

test('how far apart', () => {
    const keys = neighbours(KEYBOARDS.qwerty), d = (a, b) => distance(a, b, keys);
    eq(d('word', 'word'), 0);
    check(d('wrod', 'word') < d('wotd', 'word') && d('wotd', 'word') < d('wopd', 'word'), 'changed about, next key, any key');
    check(d('leter', 'letter') < d('leer', 'letter'));
    check(d('cafe', 'café') < 0.5);
    eq(distance('abcdef', 'uvwxyz', keys), Infinity);
    check(keys.get('g').has('h') && keys.get('g').has('t') && keys.get('g').has('v') && !keys.get('g').has('p'));
});

test('suggestions', () => {
    const s = with_(small());
    eq(s.suggest('wrod')[0], 'word');
    eq(s.suggest('Wrod')[0], 'Word');
    eq(s.suggest('WROD')[0], 'WORD');
    eq(s.suggest('fone')[0], 'phone');
    eq(s.suggest('pariss')[0], 'Paris');
    eq(s.suggest('unlokced')[0], 'unlocked');
    eq(s.suggest('cafe')[0], 'café');
    check(s.suggest('thehouse').includes('the house'));
    check(!s.suggest('rudee').includes('rude'), 'one that is not to be offered');
    check(s.suggest('huosse').includes('house'), 'two slips');
});

test('a personal dictionary', () => {
    const s = with_(small());
    let told = 0;
    const off = s.onChange(() => told++);
    eq(s.wrong(['Brannock', 'word', 'ABC', 'x', 'B2B']), ['Brannock']);
    s.learn('Brannock');
    s.forbid('word');
    eq(s.wrong(['Brannock', 'word']), ['word']);
    eq(told, 2);
    off();
    eq(s.verdict('boy-world'), 'right');
    eq(s.verdict('boy-wrold'), 'wrong');
    check(!s.suggest('wrod').includes('word'));
});

const TEXT = `${'The people of the town went to their houses, and it is said that the garden was open for them. '.repeat(25)}
    She walks and stops. Peopel say one gardne was open in the test.`;

test('learnt from texts', () => {
    const list = learnFrom([TEXT]), s = with_(list);
    eq(s.verdict('people'), 'right');
    eq(s.verdict('gardne'), 'wrong', 'a slip in the text itself');
    eq(s.verdict('gardens'), 'right', 'a form');
    eq(s.verdict('zebra'), 'unsure');
    eq(s.wrong(['zebra', 'poeple', 'walks', 'test']), ['poeple']);
    eq(s.suggest('poeple')[0], 'people');
    const again = wordListFrom(JSON.parse(JSON.stringify(list)));
    eq([again.size, again.verdict('gardens')], [list.size, 'right']);
    const stop = learnFrom([`${TEXT} stop stop stop run run run`]);
    eq([stop.derived('stopped'), stop.derived('stoped'), stop.derived('running'), stop.derived('runing')], [true, false, true, false]);
});

test('kept in a folder', () => {
    const root = path.join(require('os').tmpdir(), `bro-spell-test-${Date.now()}`), folder = path.join(root, 'kept');
    fs.mkdirSync(root, { recursive: true });
    try {
        fs.writeFileSync(path.join(root, 'xx.aff'), AFF);
        fs.writeFileSync(path.join(root, 'xx.dic'), DIC);
        const a = new Speller(), store = new SpellStore(a, folder);
        eq(settle(store.load(), 'nothing there'), []);
        settle(store.open(path.join(root, 'xx.dic')), 'opening');
        settle(store.learn([TEXT]), 'learning');
        settle(store.add('Brannock'), 'adding');
        const b = new Speller(), other = new SpellStore(b, folder);
        eq(settle(other.load(), 'loading'), []);
        eq(b.sources.map((s) => s.name), ['xx', 'learnt']);
        eq(b.wrong(['Brannock', 'tries', 'people', 'wrod']), ['wrod']);
        settle(other.close(b.sources[0]), 'closing');
        settle(other.forget(), 'forgetting');
        eq(fs.readdirSync(folder), ['personal.txt']);
        let said = '';
        fs.writeFileSync(path.join(root, 'alone.dic'), '1\nword\n');
        try { settle(other.open(path.join(root, 'alone.dic')), 'alone'); } catch (e) { said = e.message; }
        eq(said, 'there is no alone.aff beside it');
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test("the machine's own dictionary", () => {
    const english = settle(systemLanguages(), 'its languages').all.find((l) => /^en\b/.test(l));
    if (!english) return void console.log('  no English on this machine');
    const s = with_(settle(systemWords(english), 'its words'));
    eq(s.wrong(['the', 'teh', 'well-known', 'well-knwon', 'Brannock', '\u2018houses\u2019']), ['teh', 'well-knwon', 'Brannock']);
    eq([s.suggest('teh')[0], s.suggest('Teh')[0]], ['the', 'The']);
    eq(s.wrong(['Mr', 'Mrs', 'Ms', 'etc', 'approx']), [], 'without a full stop');
    s.learn('Brannock');
    eq(s.verdict('Brannock'), 'right');
    check(s.suggest('Branock').includes('Brannock'), 'one of the personal dictionary');
    s.forbid('the');
    check(!s.suggest('teh').includes('the'), 'one that is to be wrong');
    // One said to be right by another dictionary is right.
    s.add(new Dictionary('SET UTF-8\n', '1\nstra\u00dfe\n', 'mine'));
    eq(s.verdict('stra\u00dfe'), 'right');
});

test('in a document', () => {
    const s = with_(small()), doc = openDocument({ text: 'the wrod\nhouse Brannock the' }), spell = proseSpelling(doc, s);
    const wrong = () => doc.decorations('spelling').map((r) => r.word);
    waitFor(() => wrong().length === 2, 'both are marked');
    const found = spell.next(0);
    eq(found.word, 'wrod');
    spell.replace(found, spell.suggest('wrod')[0]);
    eq(doc.text(), 'the word\nhouse Brannock the');
    s.learn('Brannock');
    waitFor(() => wrong().length === 0, 'nothing is wrong');
    doc.undo();
    eq(doc.text(), 'the wrod\nhouse Brannock the');
    spell.close();
});

done('spell');
