# lib/spell

Spelling: which words are wrong, and what was meant. No dictionary comes with it. What it knows is from

- **the machine**: the spell checker of Windows and macOS (`bro.spelling`), and on Linux the dictionaries in
  `/usr/share/hunspell`;
- **Hunspell dictionaries** (`.dic` and `.aff`, as LibreOffice and Firefox have them) that the user opens;
- **texts** the user has: a word list with how often each word is there, and for English its endings;
- a **personal dictionary**, words the user said are right, or wrong.

```js
import { Speller, SpellStore, Dictionary, learnFrom, systemLanguages, systemWords } from '/lib/spell/index.js';

const speller = new Speller({ keyboard: 'qwerty' });    // or qwertz, azerty, rows of keys
const { all, language } = await systemLanguages();      // what the machine has, and the user's of it, or ''
if (language) speller.add(await systemWords(language));
speller.add(new Dictionary(affBytes, dicBytes, 'en_GB'));
speller.add(learnFrom([text, text]));
speller.verdict('wrod');            // 'right', 'wrong', or 'unsure'
speller.wrong(['word', 'wrod']);    // ['wrod']
speller.suggest('wrod');            // ['word', ...], the likeliest first
speller.learn('Brannock');          // right from now on; forbid(word) is the other way

const store = new SpellStore(speller, bro.app.dataDir + '/spelling');
await store.load();                 // gives what could not be read, in words
await store.open('C:/dict/en_GB.dic');
await store.learn([text]);
await store.add('Brannock');        // in personal.txt, a word on each line
```

In a document of [lib/prose](../prose/README.md):

```js
import { proseSpelling } from '/lib/spell/prose.js';
const spell = proseSpelling(editor.session, speller);   // underlines the wrong words
const found = spell.at(pos);                            // { from, to, word } or null
spell.replace(found, spell.suggest(found.word)[0]);
```

**Wrong or unsure.** A dictionary says right or wrong. A word list knows what it has seen, not what there is: until it
has 12,000 words, one it does not know is `unsure` and is not marked, unless it is a single slip away from a word seen
at least twenty times as often. That is also how a slip in the texts it learnt from is found. With no source at all a
document's own words are such a list (`speller.here`).

**Suggestions** are ordered by what the slip costs: a doubled letter, two letters changed about, an accent or a
neighbouring key less than any other letter. Of two as near, the one seen more often comes first. The mistakes a
dictionary's `REP` lines name are tried first, and words two slips away are looked for only when there are few nearer.

**Of Hunspell** it reads the affixes with their conditions, second suffixes, flags in all their ways of writing and as
numbered sets, compounds by flags, `KEEPCASE`, `FORBIDDENWORD`, `NEEDAFFIX`, `CIRCUMFIX`, `REP`, `TRY`, `KEY` and
`ICONV`. It does not read `COMPOUNDRULE` and the `CHECKCOMPOUND` lines, so some wrong compounds pass.

| File | What |
|------|------|
| `index.js` | `Speller` |
| `affix.js`, `dictionary.js` | affix rules, those of English too; Hunspell dictionaries |
| `system.js` | the machine's own dictionaries |
| `wordlist.js` | words learnt from texts |
| `distance.js` | how far apart two words are, by the keyboard |
| `store.js` | all of it kept in a folder |
| `prose.js` | at work in a lib/prose document |

Tests: `tests/test_spell.js`.
