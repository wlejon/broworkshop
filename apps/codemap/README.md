# Codemap

A folder of code as pictures one walks into. `bro apps/codemap`, or `bro apps/codemap <folder>`.

| Picture | What it is made from |
|---------|----------------------|
| Modules, Classes, Calls | JavaScript, TypeScript, Python, Rust, C, C++ |
| Targets | CMake; the first picture where most of the code is C++. A double click on a target shows its files |
| Tables | SQL |
| States | the likeliest state machine in the code; the others are listed at the left |

The pictures are [lib/diagram](../../lib/diagram/README.md)'s, and so is what they can know: a call is followed
where the code says what is called, and not guessed at.

What was read is kept in the app's cache folder, a line for each file with its time and size; the next time only
files that changed are read. Folders of fewer than 100 files are read afresh.

## Walking

A click on a box of many (a folder, `9 more`) goes in, and on a group's title too. A click on one thing shows
its code at the right, and at the left what uses it, what it uses and when it was changed. A double click shows
it with what is round it. The numbers and names at the left lead to the line where a thing is written.

| Key | |
|-----|---|
| Alt+Left, Alt+Right | back and forward |
| Backspace | one folder out |
| Ctrl+F | find a file, function, class, method, target or table; names in Go, Java and other languages the pictures do not read are found by their letters |
| Enter, arrows | into the chosen box; to the next one |
| 0, + and - | all of it, larger, smaller |
| Escape | nothing chosen; once more, the code away |
| Ctrl+O, F5 | open a folder, read it again |

**A change touches** goes back along everything that uses a thing and colours it by how far away it is. What is
reached need not break; what is not reached is not known to use it. The tests among it are listed first.

**Explain** tells of a folder or file in words: what it says of itself, its parts, where a program begins and where
others come in, what it gives to the outside, what it leans on, its tests, and what is changed together with it.

**Circles** lists the circles of imports, and under each the import that would end it. Where one is not enough
there are several, each the one that frees the most files; of two that do the same it is the one that brings in fewer names.

**Versions** compares the folder as it is with a commit, a branch or another folder: new, gone, moved and changed
files, functions and imports, and a picture of both. A click on a file shows what differs in it.

**Colour** goes by git: how long ago a file was changed, how often, or how often together with the chosen one.
Commits of more than 40 files do not count for that. The newest 3000 commits are read. **Sizes** makes boxes with more lines larger.

**Save** writes the picture as it is, on white, as SVG, PNG or PDF; boxes moved by hand are back in their places. **Words** is the same as text.

Nothing in the folder or its repository is ever changed. Built, hidden and brought-in folders (`build`, `dist`,
`node_modules`, `.git`, ...) are passed over.

## Questions from a command line

```bash
bro-headless apps/codemap apps/codemap/ask.js -- --in ../shop --ask "what uses Store.save"
bro-headless apps/codemap apps/codemap/ask.js -- --in ../shop --ask "what does a change to src/net touch" --json
```

The answer is on stdout, everything else on stderr. `--ask` may be there several times; `--json` gives one object a
line; without `--in` it is the folder one is in; `--tests` takes tests in like other code. It ends with 1 when a question has no answer.

| Question | Answers |
|----------|---------|
| `what uses X`, `what does X use` | each with the place where it is written |
| `what does a change to X touch`, `which tests reach X` | nearest first; the tests to run, and the CMake targets they are in |
| `path from A to B` | the shortest way, each step with its place; the way back when there is none |
| `circles` | circles of imports and the import that would end each |
| `what changes with X`, `what changes together`, `what changes most`, `most changed in X` | from the commits; pairs of files that do not import each other are marked |
| `explain X`, `where is X`, `overview` | a page of words; places; numbers |

X is a file, folder, function, class, `Class.method`, `ns::Class::method`, target or table, by its path or by its name where only one has it.

## For an agent

```bash
BRO_CONTROL=codemap bro apps/codemap /path/to/project &
bro-ctl -s codemap eval 'codemap.help()'
bro-ctl -s codemap eval 'codemap.touches("src/store/save.js")'
```

`codemap.help()` lists the calls. The ones to begin with:

| Call | Answers |
|------|---------|
| `open(folder)`, `overview()` | sizes, the most imported files, imports that lead nowhere |
| `show({ kind, within, focus, depth, way })` | a picture in words: each box with `file:line`, what it leads to, notes |
| `find(words)`, `uses(name)` | places |
| `touches(name)` | what a change could reach, nearest first, its tests, and what is changed with it |
| `explain(folder)`, `ask(question, { json })` | the page of words; any question of the table above |
| `circles()` | the import that would end each |
| `compare(version)` | what is new, gone and moved |
| `save(path)` | `.svg`, `.png`, `.pdf` or `.md` |

What takes longer than a few seconds answers `{ job, state }`; `job(id)` asks again.

## Files

| File | What |
|------|------|
| `main.js`, `panels.js`, `pane.js` | the page: the picture, what is at its left, the code |
| `walk.js` | views as data, the way there and back |
| `atlas.js` | names, places, uses, reach |
| `breaks.js`, `compare.js` | circles and what ends them; two versions |
| `explain.js`, `asks.js`, `ask.js` | a folder in words; questions and answers; the command line |
| `git.js`, `history.js`, `look.js` | git's log and old versions; what it says of files; colours and sizes |
| `report.js`, `out.js`, `agent.js` | words, files, calls |

Tests: `bash scripts/validate.sh --tests apps/codemap`. They make a repository of their own in the system's temporary folder.
