# Site

Websites written as text, with `lib/site`. Run it with `bro apps/site`.

At the left is the site's text, file by file. At the right is the page it makes at 360, 768 and 1280 px, light or dark, and
under it what the judge finds. Each finding has a pin at the element it is about; choosing one shows its sentence there and
selects its words in the text. The page and the findings follow what is typed.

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

- **Mend** changes the text where there is one right answer. In HTML that is what `lib/site`'s `mend` does: sizes of pictures,
  language, viewport, unused rules and the like. In Markdown it leads links past redirects and closes gaps between headings.
- **Judge all pages** looks at every page, and at 1920 px too.
- **Publish** judges the whole site and writes it into an empty folder, or one it wrote before. It refuses while there are
  errors; with Shift held it does not ask the judge.

An agent drives the page through `site`: `await site.write('about.md', text)` answers with what is found on the page,
`site.read(file)`, `site.files`, `site.pages`, `await site.show('/work/')`, `await site.judge()`, `await site.mend()`,
`await site.open(folder)`, `site.save(folder)`, `await site.publish(folder)`, `await site.undo()`.

The right side shows pictures of the page: a click on a link goes to its page, and nothing else in them can be pressed.

`bash scripts/validate.sh apps/site` runs the tests.
