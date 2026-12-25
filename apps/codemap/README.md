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

The code is read, worked out and laid out as pictures in a Worker, and a large folder's files are read in several, so that the page goes on meanwhile. Only a PDF is printed by the page itself. What one sees stays
until the next picture is there, which is put under it a few boxes a frame; of several asked for one after another only the newest is shown. What was read is kept in the app's cache folder, a line for each file with its time and size, and is
added to while it reads; the next time only files that changed are read, also after a reading that was stopped. Folders of fewer than 100 files are read afresh.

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

**What a change affects** goes back along everything that uses a thing and colours it by how far away it is. What is
reached need not break; what is not reached is not known to use it. The tests among it are listed first.

**Explain** tells of a folder or file in words: what it says of itself, its parts, where a program begins and where
others come in, what it gives to the outside, what it leans on, its tests, and what is changed together with it.

**Circles** lists the circles of imports, and under each the import that would end it. Where one is not enough
there are several, each the one that frees the most files; of two that do the same it is the one that brings in fewer names.

**Compare** holds the folder as it is against a commit, a branch or another folder: new, gone, moved and changed
files, functions and imports, and a picture of both. A click on a file shows what differs in it.

**What it affects**, under Compare, tells of the commit chosen there, or of what is not committed yet, which functions it changed,
what comes there, which tests to run first, what no test is known to reach, and which documents and other repositories have to do with it.
See [What a change touches](#what-a-change-touches).

**View** has the colours, which go by git: how long ago a file was changed, how often, or how often together with the chosen one.
Commits of more than 40 files do not count for that. The newest 3000 commits are read. It also makes boxes with more lines larger, and takes in tests.

Git is started once it is allowed: until then a folder opens without it, and *Compare*, a colour that goes by git or
*Show git history* at the bottom asks.

**Save picture** writes the picture as it is, on white, as SVG, PNG or PDF; boxes moved by hand are back in their places. *As text* is the same in words.

Nothing in the folder or its repository is ever changed. Built, hidden, generated and brought-in folders (`build`, `dist`,
`node_modules`, `third_party`, `.git`, ...), what `.gitignore` names, minified files and files over 1 MB are passed over; the overview says what that was.

## Questions from a command line

```bash
bro-headless --grant files,declared,spawn apps/codemap apps/codemap/ask.js -- --in ../shop --ask "what uses Store.save"
bro-headless --grant files,declared,spawn apps/codemap apps/codemap/ask.js -- --in ../shop --ask "what does a change to src/net touch" --json
```

All imports, calls and places that were worked out are kept too, and hold until a file changes; after a change
to a few files a question is answered from the calls that could matter to it.

The answer is on stdout, everything else on stderr: what was read and left out, and how long each step took. `--ask` may be there several times; `--json` gives one object a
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

## What a change touches

```bash
bro-headless --grant files,declared,spawn apps/codemap apps/codemap/ask.js -- --in ../bro --impact HEAD~3..HEAD --log ../tests.log
bro-headless --grant files,declared,spawn apps/codemap apps/codemap/ask.js -- --in ../bro --impact "Canvas::fillText" --json
```

| Option | |
|--------|---|
| `--impact` | a commit, a range `a..b`, `""` for what is not committed, or names of functions, classes and files with commas between them; may be there several times. A name that is a branch too is the branch: `main()` is the function |
| `--diff file` | the change from a file, applied already or not |
| `--log file` | a log of `tests/run_tests.sh`, `scripts/validate.sh` or `ctest`, or a folder of them; may be there several times. What it says of times is kept for later. Logs in the repository's `tests/out` are read without it |
| `--beside a,b` | the repositories to look in too, `none` for no other. Without it those that `scripts/repos.txt` says build against this one |

The answer is a page of at most 65 lines, or with `--json` all of it. How sure something is:

| Word | Why |
|------|-----|
| certain | the code says so: it calls what changed within two steps, or is itself changed |
| likely | a longer way of calls, or it uses a name of a script's API that few tests use and that leads there |
| maybe | changed together with it before, called alike, or many steps away |

These are judgements that put things in order, and not measured. A test's reasons add up. Within a word the test comes first that is likely to say something soon: how sure it is, over
how long it takes. `run_tests.sh` writes times only when several tests run at once, and then only of those over two seconds; of other logs only passed and failed are known.

A test in JavaScript calls no C++ that could be followed. It is joined to it by the name under which C++ gives a function to scripts, as `cls.method("fillText", ...)`.
Repositories with a `CMakeLists.txt` are read as one, so that calls between them are followed; others are searched for those names. **No test is known to reach** means that none was
found in these ways. A row of a table in `AGENTS.md` or `CLAUDE.md` with paths and a command is taken as a rule: the command comes first where such a path changed.

## For an agent

```bash
BRO_CONTROL=codemap bro apps/codemap /path/to/project &
bro-ctl -s codemap eval 'codemap.help()'
bro-ctl -s codemap eval 'codemap.touches("src/store/save.js")'
```

`codemap.help()` lists the calls. All but `help()` answer with a promise. The ones to begin with:

| Call | Answers |
|------|---------|
| `open(folder)`, `overview()` | sizes, the most imported files, imports that lead nowhere |
| `show({ kind, within, focus, depth, way })` | a picture in words: each box with `file:line`, what it leads to, notes |
| `find(words)`, `uses(name)` | places |
| `touches(name)` | what a change could reach, nearest first, its tests, and what is changed with it |
| `impact(change, { json, logs, beside })` | what a commit, a diff or a change to a function touches, and the tests to run first |
| `explain(folder)`, `ask(question, { json })` | the page of words; any question of the table above |
| `circles()` | the import that would end each |
| `compare(version)` | what is new, gone and moved |
| `save(path)` | `.svg`, `.png`, `.pdf` or `.md` |

What takes longer than a few seconds answers `{ job, state }`; `job(id)` asks again.

## Files

| File | What |
|------|------|
| `main.js`, `panels.js`, `pane.js` | the page: the picture, what is at its left, the code |
| `desk.js`, `desk-worker.js`, `remote.js` | all that the page asks for, as plain data; the Worker it is in; the page's end of that |
| `walk.js` | views as data, the way there and back |
| `atlas.js`, `saved.js` | names, places, uses, reach; what of it is kept |
| `breaks.js`, `compare.js` | circles and what ends them; two versions |
| `explain.js`, `asks.js`, `ask.js` | a folder in words; questions and answers; the command line |
| `impact.js`, `impact-map.js` | what a change touches, in words and as data; as a picture |
| `impacts.js`, `change.js`, `bindings.js`, `times.js` | the repositories, git, logs and rules it is found in; diffs; names C++ gives to scripts; how long tests take |
| `git.js`, `history.js`, `look.js` | git's log and old versions; what it says of files; colours and sizes |
| `report.js`, `out.js`, `agent.js` | words, files, calls |

Tests: `bash scripts/validate.sh --tests apps/codemap`. They make a repository of their own in the system's temporary folder.
