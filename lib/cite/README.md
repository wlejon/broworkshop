# lib/cite

Citations in the text and the list of works cited, in the styles journals ask for.

```js
import { citing, htmlOf, readSources, textOf } from '/lib/cite/index.js';

const { items, problems } = readSources(fs.readFileSync('library.bib', 'utf8'));   // or .ris, or CSL-JSON
const { cites, entries, missing } = citing({ items, style: 'apa' }).run([
    { items: [{ id: 'smith2020', at: '12-14', before: 'see' }, { id: 'jones2018' }] },
    { items: [{ id: 'smith2020' }], as: 'name' },
]);
textOf(cites[0]);          // (Jones, 2018; see Smith, 2020, pp. 12–14)
textOf(cites[1]);          // Smith (2020)
htmlOf(entries[0].runs);   // the first line of the list, with italics and links
```

- `readSources(text)` tells BibTeX, RIS and CSL-JSON apart. Items are CSL-JSON; `problems` says in a sentence what could not be read and where.
- `run(clusters)` takes all citations of a document in order, since numbers and the letters of `2020a` come from all of them. An item has `id`, and may have `at` (a page), `label` (`page`, `chapter`, `section`, ...), `before` and `after`. `as: 'name'` puts the author in the sentence. An `id` that is not among the items is written with a question mark and is in `missing`.
- Text is runs: `{ text, em, strong, sup, sub, caps }`. An entry has `id`, `runs`, and in numbered styles `label`, the number for a column of its own. `hanging` on the processor says whether lines after the first are set in.

Styles here ([styles.js](styles.js)): `apa`, `chicago`, `harvard`, `mla`, `ieee`, `vancouver`, `nature`. `style` may also be the text of a `.csl` file. Of CSL there is not: notes that refer back to earlier notes (*ibid.*), and names added to tell apart people of the same name; a style that needs these gets the form of a first citation. A dependent style only names another and is refused with that name.

Terms are in English, German, French and Spanish ([terms.js](terms.js)); a `.csl` file's own terms come first.

`findSources(items, query)` and `shortOf(item)` are for a list to choose from; `idOf(item, taken)` names a new work.

Tests: `tests/test_cite.js`.
