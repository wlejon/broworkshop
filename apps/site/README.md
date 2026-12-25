# Site

Makes websites, with `lib/site`. Run it with `bro apps/site`.

**New site** asks for a name, a sentence and an address, and makes pages to begin with (`templates.js`). The page stands
large at the right, as on a phone, a tablet or a computer, by day or dark. At the left:

- **Page**: the pages, and the sections of the one that is open. A section is changed in a form; a click on the words of the
  page opens the form at those words, a double click follows a link. Sections are moved, copied and removed in their ⋯ menu.
  *Pictures* takes files, *Next dates* a first date, with a page of its own and a calendar file; more dates come from *+ Page*.
- **Design**: look, colour, corners, room, the site's name and address, the menu.
- **Text**: the files themselves.

What would trouble a visitor stands under the page as short rows, with a mark at its place; choosing one shows it there, at
a width where it happens, and opens what it is about. **Fix … for me** puts right what has one right answer. **Publish**
checks all pages and writes the finished site into a folder; with faults that would stop visitors it asks first.

Sentences, hours and prices a new site or section came with are marked **to write** until they are changed, and before a
site is published for the first time it asks about them.

`main.js` is the page around it, `stage.js` the picture of the page, `side.js` the lists and forms, `due.js` what is still
to write, `blocks.js` a text as sections and back, `text.js` a folder of texts as a site.

## The folder

A site is a folder:

- `site.json` has the options of [lib/site](../../lib/site/README.md): name, url, design, menu, footer, collections, redirects.
- Each `.md` is a page: `work.md` is `/work/`, `index.md` the first one. Between two lines of `---` stand `title`,
  `description` and other fields. A folder named in `collections` is a list, such as `notes/2026-08-30-a-rib.md`.
- `images/boat.svg` is the picture `boat`. What is in `files/` is copied as it is.

A page may have sections, which `text.js` reads (`hero features prices questions gallery quotes facts call contact listing dates find`).
First come the fields and the text of the section, then its items; a line that is only a link is a button:

```
::: features
title: What we do
### [Mending](/work/)
Planks, ribs, decks and masts.
### Winter berths
Out of the water in October, back by Easter.
:::
```

A folder without `site.json` that has HTML is taken as it stands: shown, judged, mended and published.

An agent drives the page through `site`: `await site.begin('Journal', { name, about, mail })`, `await site.write('about.md', text)`
answers with what is found on the page, `site.read(file)`, `site.files`, `site.pages`, `await site.show('/work/')`,
`await site.judge()`, `await site.mend()`, `await site.open(folder)`, `site.save(folder)`, `await site.publish(folder)`,
`await site.undo()`.

`bash scripts/validate.sh apps/site` runs the tests.
