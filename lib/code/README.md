# lib/code: a code editor

```js
import { codeEditor } from '/lib/code/index.js';
const editor = codeEditor('#place', { value: text, language: 'javascript' });
```

The element needs a size; the styles come with the module. `apps/code` is a whole
application made of it.

## Options and the editor

Options, with their defaults, are `DEFAULTS` in `editor.js`: `value`, `language` (else by
`path`, else by the first line), `theme` (`'auto'`, `'dark'`, `'light'` or one of
`defineTheme`), `readOnly`, `wrap` (`true` or a number of columns), `minimap`,
`lineNumbers`, `folding`, `whitespace`, `tabSize`, `insertSpaces`, `detectIndentation`,
`autoClose`, `suggest`, `keys`, `commands` and so on. `editor.setOptions({ ... })` changes them.

| Call | What |
|------|------|
| `editor.value` | the text; setting it changes only what differs, and undoes |
| `editor.doc` | the document (`document.js`): `line(n)`, `at(offset)`, `pos(line, col)`, `edit([{ from, to, text }])` |
| `editor.setDoc(doc, { path, language, state })` | edit another document; `getState()` keeps carets, folds and scroll |
| `editor.selections`, `editor.select(...)` | the carets, as `{ anchor, head }` offsets |
| `editor.edit(edits, { select })` | change the text as one step of undo |
| `editor.run('commentLine')` | do a command; their names are VS Code's |
| `editor.on('change', fn)` | also `select`, `state`, `save`, `focus`, `blur`, `scroll`, `fold`, `gutter`, `contextmenu`, `language`, `error`; returns what ends it |
| `editor.setMarks(name, [{ from, to, fill, box, underline, ruler, message }])` | colour ranges, underline them, show them on the scrollbar; a `message` under `'problems'` shows when hovered |
| `editor.addLineStyle(line => ({ fill, bar, sign, number }))` | colour lines, and mark them in the gutter |
| `editor.setColumn({ width, text(line) })` | a column of text before the numbers, `width` characters wide; `null` takes it away |
| `editor.on('gutter', e => ...)` | a click beside the lines: `e.line`, and `e.x` from the numbers' side, less than 0 in that column; `e.handled = true` keeps the line from being selected |
| `editor.addBlock({ pos, rows, el })` | an element between lines |
| `editor.setInlays(name, [{ pos, text, kind }])` | text in a line that is not in the document |
| `editor.completion.setGhost(text)` | a suggestion ahead of the caret that Tab takes |
| `editor.completion.sources.push(fn)` | more suggestions while typing (`complete.js`) |
| `insertSnippet(editor, text)` | text with places that Tab goes through, in VS Code's form: `$1`, `${1:text}`, `$0`, variables (`$TM_FILENAME`, `$TM_SELECTED_TEXT`, `$CLIPBOARD`, `$CURRENT_YEAR`, `$UUID`; all are in `snippets.js`) and `${NAME/expression/format/flags}`; the options `path` and `folder` say what the file's are |
| `editor.hover.sources.push(fn)` | more to say about what the pointer rests on (`hover.js`) |
| `editor.dispose()` | take it off the page |

Positions are offsets in JavaScript string units; a line end is one, whatever the file has
(`doc.eol`; `doc.fileText()` is the text as the file has it).

## Keys

`keymap.js` has VS Code's defaults. `keys: [{ key: 'ctrl+k ctrl+j', command: 'joinLines' }]` adds,
`{ key: 'ctrl+d', command: '-addSelectionToNextFindMatch' }` takes away, `mod` is Ctrl or Cmd,
`when` is one or more of `suggest find snippet ghost selection writable`, joined by `&&`,
each with `!` for not. An app's own `commands: { name(editor) {} }` can be bound the same way.
bro keeps F8 for itself, so the next problem is also on Alt+F8.

## Languages

JavaScript, TypeScript, JSX, C, C++, Python, Rust, Go, Java, C#, HTML, CSS, JSON, YAML, TOML,
Markdown, shell, SQL, GLSL, WGSL, brokernel, CMake and diffs. A language is a table of rules
(`lexer.js` says how, `languages/` has them): `defineLanguage({ name, extensions, comments, modes, outline })`.
Scripts and styles in HTML and fences in Markdown are coloured as what they are.

## Language servers

```js
import { Client, spawnServer, attachServer, toUri } from '/lib/code/index.js';
const client = new Client(spawnServer('clangd', [], { cwd: root }), { root });
const detach = attachServer(editor, client, { uri: toUri(file), openAt: (path, position) => { ... } });
```

Completion, hover, signatures, problems, definitions, references, rename, formatting, code
actions, colours by meaning and inlay hints. `showReferences(list, name)` gets the references
to show them somewhere; without it one is chosen beside the caret. Edits go to
`applyEdit(edit)`, or without it are done when they are all in the shown text. A `Client` made
with `files: true` tells its server that `applyEdit` makes, renames and deletes files too
(`workspaceEdits(edit)` lists the parts). The app needs the `spawn` permission; any object with
`send`, `onMessage`, `onClose` and `close` can stand in for the process. Call `detach()`
before the editor gets another document.

### JavaScript, with nothing installed

```js
import { Client, javascriptService } from '/lib/code/index.js';
const client = new Client(javascriptService({ files: async () => paths }), { root });   // then attachServer as above
```

`javascriptService()` is a transport too: behind it a Worker answers the same protocol for `.js`, `.mjs` and `.cjs` files. `files()`
gives the folder's files, whole paths; without it the disk is gone through.

- **Problems**: errors of syntax (what is around one is still understood), names that nothing defines, imports of files and exports that
  do not exist, a const or an import that is given a value, a name declared twice; and as hints imports and locals that are not used. Of the
  whole folder, also of files that are not open. It says nothing where it is not sure.
- **Definitions, uses, renaming** go over all files, and follow names through imports, `export … from` and `import * as`. Members are told
  apart by what they are of: what something was made from, returns, is given by its callers, or a comment says (`@param`, `@returns`, `@type`,
  `@typedef`). A use on something that nobody knows is given as `maybe: true`, after the others, and never renamed.
- **Completion** knows what is in reach, members, the keys an object is to have, files and exports in an import, and names that other files
  export, which come with their import. **Hover** and **signature help** show how a thing is called and its comment.
- **Paths** are found as bro finds them: relative ones with their ending, `/app/`, `/lib/` and the mounts of the `bro.json` above the file,
  and the node modules that bro has. In a folder that has no `bro.json` an ending may be missing.
- **bro's API** and the page's names are those of the bro that runs it. What they are for and return comes from bro's docs (`docs/*-api.js`),
  which are looked for beside the program and beside the folder; without them, from the `bro.d.ts` that `bro --init` puts in a project.

A file with JSX or decorators gets no problems. TypeScript is not read. `code/renamePlan`, a request of its own, is `rename` as a plan of `js/refactor.js`, with
what could not be told. `scripts/check-js.js` prints the problems of a whole folder.

## Diff and merge

```js
import { diffView, mergeView, showConflicts } from '/lib/code/index.js';
const view = diffView('#place', { original, modified, mode: 'side' });   // or 'inline'
const merge = mergeView('#place', { base, ours, theirs });               // merge.value
showConflicts(editor);     // the conflict marks git leaves in a file, with what settles them
```

`modified` may be a document that another editor shows. A click on the arrow in the gutter takes a
change back. `view.hideSame(true)` folds away what did not change, and what is folded on one side is
folded on the other. With `wrap`, or `view.setWrap(true)`, both sides wrap at the same column.

`mergeCode(base, ours, theirs, { file })` of `merge/index.js` merges JavaScript, TypeScript, JSON, CSS, C, C++ and Markdown by what is in them, and
`mergeView` shows what it made. Functions, members, imports, cases, keys, elements, rules and sections are found by their names wherever they stand: both sides
may add some at one place, and one may move or rename what the other changes. Inside a body it goes by lines, and where those clash by words. What both changed
the same way is there once; what they changed differently is a conflict whose marks name it and have all three versions. In JavaScript a name that one side changed is changed where the
other began to use it, and `broken` has names that no longer mean anything or are declared twice. Other files, and JSX, go by lines.

For git on a command line, `merge/git-driver.js`; `bronze` runs it, and it ends with 0 when nothing is left to settle:

```
git config --global merge.structure.driver "bronze run D:/broworkshop/lib/code/merge/git-driver.js -- %O %A %B %P"
echo "*.js merge=structure" >> .gitattributes
```

## Debugging

```js
import { DapSession, DevToolsSession, launchApp, pageOf, spawnServer } from '/lib/code/index.js';
const breakpoints = new Map([[file, [{ line: 12, condition: 'n > 3' }]]]);
const session = new DapSession(spawnServer('lldb-dap'), { type: 'lldb', request: 'launch', program }, { breakpoints });
session.on('frames', async () => { const [scope] = await session.scopes(session.frames[0]); console.log(await session.children(scope.ref)); });
await session.go('next');       // or 'continue', 'stepIn', 'stepOut'
```

`DapSession` speaks the Debug Adapter Protocol; `startServer` starts an adapter that listens on a port, `connectServer`
is for one that does already. `DevToolsSession(await pageOf(port), ...)` is the same for a bro app run with
`--remote-debugging-port`, which `launchApp` starts. `debug/dap.js` lists what a session has; `session.can` says what
this one is able to do. bro stops only in scripts that were loaded while a debugger was attached: `session.reload()`
loads an app again. The app needs the `spawn` and `net` permissions.

## Names in many files

```js
import { Names } from '/lib/code/index.js';
const names = new Names({ read: (file) => text });     // or a promise of it; null when it cannot be read
names.setFiles(files);
await names.whole();
await names.calls('load(_, null)');     // { places: [{ file, line, column, text, in, args, given, why }], more }
```

`find(letters)` and `definitions(name)` say where names are defined, `uses(name)` where they are used, `calls` who calls one with
what. It is built between frames; `touch(files)` says that some have another text. It goes by names and not by types, and reads the
languages in `SKIMMED` (`skim.js`). Words in a Python f-string are not seen, and a C function that is only declared is not a definition.

## Refactoring JavaScript

```js
import { projectOf, rename } from '/lib/code/index.js';
await names.whole();
const plan = await rename(projectOf(names, { root }), file, { at: offset, to: 'fetchIt' });
// { title, changes: [{ file, edits, before, after, fresh }], unsure: [{ file, line, column, text, why }], refused }
```

`extractVariable` and `extractFunction` (`{ from, to, name }`), `inline` (`{ at }`), `rename`, `changeSignature`
(`{ at, params: 'b, a, size', given: { size: '10' } }`) and `moveSymbol` (`{ at, to: file }`) answer a plan and change nothing. A plan
that might change what the program does is `refused`, with the reason. What the text cannot tell, a file loaded while the program
runs, a name in a comment, is in `unsure`. They read JavaScript modules; a file with types, JSX, decorators or `eval` is refused,
and so are methods and properties, since which objects have them is not known. Pages and `require` are only looked at for `unsure`.

- `toAsync` (`{ at, promises: { 'fs.readFile': 'fs.promises.readFile' } }`) writes callbacks as `async` and `await`.
- `groupsOf(project, file)` says what belongs together in a file, and `splitFile(project, file, { parts: [{ to, names }] })` puts such parts into files of their own.
- `patchOf(plan)` is a plan as a patch that git reads.

## Finding and replacing by form

```js
import { findCode, replaceCode } from '/lib/code/index.js';
await findCode(project, 'foo($a, $b)', { where: { a: 'string' } });      // { places: [{ file, line, column, end, text, names }], unread, more }
await replaceCode(project, 'foo($a, $b)', 'bar({ $a, $b })', { imports: { bar: 'lib/bar.js' } });   // a plan
```

`$a` is any one thing, and the same one where it is written again; `$_` is anything, `$...rest` a list of things. Code fits by what it
means and not by its spaces, quotes or comments, and what stands for a name keeps its own text. `where` takes a kind (`string number literal name member
call function object array await constant calm`, with `!` for not), a RegExp, a number of things, a function, or a list of these of which one has to hold.
`inside` and `outside` are patterns that it is or is not in; `from: { foo: file }` is whose `foo` it has to be. `''` in place of the replacement takes statements out.

## C and C++

| Call | What |
|------|------|
| `renameCpp(project, file, { at, to })` | another name in every file: locals by scope, the rest by what each place says it is of |
| `includesOf(project, file)`, `tidyIncludes(project, file, { all })` | what each `#include` is used for; take out the unused ones and put in the missing |
| `counterpart(project, file, { at })` | from a function's declaration to its definition and back |
| `toDefinition`, `toDeclaration` (`{ at, to }`) | make the one from the other, move a body out of its class, or make the two agree |

They answer plans too, and read the text alone: the preprocessor is not run, and of an `#if` whose sides open different brackets the first is read. A
place whose meaning takes a compiler, a method called on what a function returns say, is in `unsure` and not changed. An `#include` is unused
when no name it declares is written in the file; headers with operators or specialisations are only told of. Where clangd runs, its rename knows more.

## Python and Go

| Call | What |
|------|------|
| `renamePython`, `renameGo` (`project, file, { at, to }`) | another name in every file: locals by scope, members by the class or type that a place is told to have |
| `importsOfPython`, `importsOfGo` (`project, file`) | what a file imports, and what of it is used |
| `tidyPython`, `tidyGo` (`project, file`) | take out what is not used, put in what is missing: as other files import it, else from the standard library, else from the one file that declares it |
| `searchForm(project, pattern, { language })`, `replaceForm(project, pattern, to, { language })` | code by its form, in `python`, `go`, `c` and `cpp`, with `where`, `inside` and `outside` as in JavaScript |

These too read the text alone and answer plans. What an object is, is told by what it is made from, by the types that are written and by what functions are
said to return; where that is not known the place is in `unsure`. A Go method goes together with the interfaces it makes its type fit. `readPython(text)` and
`readGo(text)` give the tokens, scopes and declarations.

`source.js` asks the same of any of the languages, by the name of the file: `outlineOf(text, file)`, `renameIn`, `tidyImports`, `importsOf`, `findForm`, `changeForm`.

## Formatting

`format(text, { language, file, indent })` of `format/index.js` answers the edits that make JavaScript, TypeScript, JSON, CSS, HTML or Markdown tidy, null
for another language, and throws where the text cannot be read. `edited(text, edits)` does them. Only spaces change, never what is on which line:

- A line that begins a statement, a member or an element goes where its bracket says; one that goes on with an expression keeps its place
  beside the line it began on, so that what was aligned by hand stays. Lines in template strings are not touched, nor are the cases of a `switch` moved against it.
- Spaces that are missing around `=`, `=>`, `===`, `&&` and the like, after commas and before `{` are put in. Those that are there stay, however many.
- One empty line at most, no spaces at the ends of lines, one line end at the end.
- HTML: tags by what they are in, when every tag that is opened is closed; scripts and styles by their own rules; `pre` and `textarea` stay. Where CSS makes other
  elements keep their spaces, that is not known. Markdown: code, breaks of two spaces and tables stay.

## Running a piece

`prepare(text, { from, to, given })` of `js/scratch.js` makes a piece of a JavaScript file a program: the piece with a look at the value of each
declaration, assignment, statement, `return` and `if`, and the declarations of the file that it needs, every line where it was. `gather` collects what it
imports, `readRun` reads what the program printed. How it is run is the app's: apps/code does it with `bronze run --explain`.

## Reading a change

```js
import { reviewChange } from '/lib/code/index.js';
const r = await reviewChange({ files: [{ file, before, after, from }], names, root });   // names: the index of the files after it
console.log(r.text);     // a few lines, to be read before the change itself
```

`reviewChange` compares what the files declare and not their lines, in JavaScript, Python, Go, C and C++, and in the other languages of the index by names and lines. It says what
moved, what has another name, what asks its callers for something else and which calls do not fit, what acts differently and in what way, what is new, gone or
no longer exported, and `stale`: who still uses what is no longer so. There `sure` is what the text shows; the rest goes by a name alone. Functions that only follow another name,
or only give what is asked for now, are counted and not listed. That something acts differently means that its code differs, not that it is wrong.

Of one file, `await review({ file, before, after, names })` says which functions a change touches, who calls them, which tests use them, and
`risks`: checks that are gone or ask less, defaults and values that became others, operators turned round, errors that nobody hears of, an
`await` that is gone, calls that no longer fit, tests turned off. `risksIn(before, after, { file })` is the part that needs no index. It goes by names
and by how lines look: a risk is a question, and none is no proof.

## Finding faults

```js
import { why, firstBad, guilty, shrink, holes, sayHoles } from '/lib/code/index.js';
(await why(stack, { open })).text;                              // open(file) answers { file, text }, or null
await firstBad(commits, bad, async (hash) => 'good');           // or 'bad', 'skip'; commits are [{ hash, parents }]
await guilty(files, async (texts) => fails(texts));             // which declarations of a change make it fail
await shrink(text, async (t) => fails(t), { file: 'a.js' });    // { text, runs, done, from, to }
sayHoles(await holes(text, 'a.js', async (t) => 'noticed'), 'a.js');   // or 'passed', 'broken'
```

None of these runs anything: what is to be tried is asked of the function they are given, and apps/code does it apart from the user's files.

- `why` reads stacks of JavaScript, Python, Go, Rust, and of C++ from gdb, lldb, cdb and sanitizers. It follows each value of the line that failed to its last assignment
  or to the caller that gave it, frame by frame, by the text: what an object was given elsewhere it does not know. `history` and `tests` are asked when they are given.
- `shrink` takes JavaScript and JSON apart by their tree, languages with braces by those, Python by indentation, the rest by lines. What it answers can be read again as
  JavaScript or JSON; in the other languages only `fails` knows.
- `holes` changes JavaScript by its tree, and C, C++, Python and Go by their words. `changesTo(text, file)` lists the changes.
- `traceOf(text, "load('a')")` makes what `prepare` takes to run a call and look into the function, `readTrace` reads what came of it, and `sayTrace` writes the function with its values beside it.

## For an agent

[AGENT.md](AGENT.md) is what `apps/code` offers an agent through `bro-ctl`. `agent.js` has the parts for another app: a table of
calls with their help, jobs that outlast a call, questions to the user, edits and hunks as data. `testreport.js` reads what test
runners and compilers print.

## How it works

| File | What |
|------|------|
| `rope.js`, `document.js` | the text as a tree that shares what an edit left alone; edits, undo |
| `linelist.js`, `layout.js` | rows per line with sums over chunks of lines; wrapping, folds, where a column is |
| `bidi.js`, `visual.js` | right-to-left text: the order it is seen in, and the caret among it |
| `lexer.js`, `structure.js` | tokens a line at a time, lexed again only until a line ends as it did before; brackets, folds, outline, indentation |
| `view.js`, `minimap.js` | the canvas: the rows that can be seen, once a frame |
| `input.js`, `typing.js`, `commands.js`, `motion.js`, `folding.js`, `keymap.js` | what keys and the mouse do |
| `find.js`, `complete.js`, `snippets.js`, `hover.js`, `popup.js` | what lies over the text |
| `scan.js` | searching the text a stretch at a time; after an edit only the lines it touched are searched again |
| `diff.js`, `diffview.js`, `lsp/`, `debug/` | comparing, merging, language servers, debuggers |
| `merge/three.js`, `merge/items.js` | the merge by structure, and texts as lists of things |
| `merge/script.js`, `css.js`, `cpp.js`, `markdown.js` | what the things of each language are |
| `merge/driver.js`, `merge/git-driver.js` | the merge as git asks for it |
| `skim.js`, `names.js` | a file read quickly for its names, and an index of many |
| `js/parse.js`, `js/scope.js` | JavaScript as a tree, and what each name in it means |
| `js/service/` | the language service for JavaScript: `server.js` answers, `connect.js` starts it in a Worker, `workspace.js` has the files, `tolerant.js` their trees, `types.js` what is known of a value, `world.js`, `api.js` and `std.js` what every script has |
| `js/refactor.js`, `js/modules.js`, `js/project.js` | refactorings in one file and over many, and which file imports which |
| `js/pattern.js`, `js/awaited.js`, `js/split.js` | finding and replacing by form, callbacks to `await`, a file taken apart |
| `cpp/read.js`, `cpp/project.js` | C++ read for its scopes and declarations, and which file an `#include` means |
| `cpp/rename.js`, `cpp/includes.js`, `cpp/declare.js` | the changes to C++ |
| `reader/base.js`, `reader/form.js` | what reading Python and Go has in common; finding by form in them and in C++ |
| `python/`, `go/` | `read.js` scopes and declarations, `project.js` files, packages and types, `rename.js`, `imports.js` |
| `source.js` | the same questions to every language |
| `patch.js` | texts and plans as patches |
| `format/index.js`, `tokens.js`, `layout.js`, `markup.js` | formatting: the languages, their tokens, the rules for braces, those for HTML and Markdown |
| `review.js` | the change of one file read as a reviewer |
| `changes/facts.js`, `compare.js`, `stale.js`, `index.js` | a whole change: what files declare, which became which, who was left behind, and it all in words |
| `js/scratch.js`, `js/look.js` | a piece of a file as a program of its own, and what tells its values |
| `why/stack.js`, `why/cause.js`, `why/index.js` | stacks read, values followed back, and both in words |
| `why/bisect.js`, `why/shrink.js`, `why/fewer.js`, `why/fault.js` | the first bad commit and what in it, small inputs, the fewest things that still fail, whether two runs failed of the same |
| `why/trace.js`, `why/holes.js`, `why/words.js` | a call line by line, changes that no test notices, the words of a text that these go by |
| `agent.js`, `testreport.js` | calls for an agent, and what tests print |

The text is drawn on a canvas and not as elements: a canvas is a layer of its own in bro, so
scrolling and typing draw it again and restyle, lay out and record nothing of the page. The first
20,000 characters of a line are coloured, the rest is plain. Every line goes left to right; right-to-left letters in it are ordered token by
token, so two such strings with a `+` between them do not change places. The left and right keys go by
what is seen; Home, End and deleting go by the order of the characters. A match of several lines is
found again after an edit when it is within 200 lines of it.

Tests: `tests/test_*.js`, run by `bash scripts/validate.sh --tests`.
