# The editor, for an agent

`apps/code` does by calls what a person does in it with keys. Prefer them over grep and sed:

- `uses` and `callers` leave out comments and strings, and say which function each place is in. `callers('load(null)')` answers
  "who calls this with null", which no pattern does.
- `edit` fails when the old text is not there, or is there twice, and never writes over what the user is typing.
- `rename` goes by what a name is, not by the word, and in JavaScript also for methods and properties; `test` gives failures as files and lines; `stage` takes one hunk and your reason for it.

## Start

```bash
BRO_CONTROL=code bro apps/code /path/to/project &
bro-ctl -s code eval 'code.help()'
bro-ctl -s code eval 'code.callers("load(null)")'
bro-ctl -s code eval --timeout=20000 -f call.js      # a longer script, from a file
```

Everything is on the global `code`. An answer is JSON; what goes wrong is an error that says what to do. Paths are from the
folder that is open, lines and columns from 1.

## Calls

`code.help()` lists them all with what they are given; `code.help('edit')` one.

| For | Calls |
|-----|-------|
| Where things are | `state` `openFolder` `files` `symbols` `outline` `definition` `uses` `callers` `hover` `search` |
| Text | `read` `edit` `create` `move` `remove` `replace` `rename` `takeBack` `undo` `save` `format` `show` |
| JavaScript, C, C++, Python, Go | `rename` `findCode` `replaceCode` |
| JavaScript | `extract` `inline` `moveSymbol` `signature` `toAsync` `groups` `split` |
| C, C++, Python, Go | `imports` `tidyImports` |
| C and C++ | `counterpart` `toDefinition` `toDeclaration` |
| Problems | `diagnostics` `fixes` `test` |
| Trying | `scratch` `trace` |
| Finding a fault | `why` `bisect` `shrink` `holes` |
| Debugger | `breakpoint` `debugChoices` `debug` `step` `pause` `where` `variables` `evaluate` `output` `stopDebugging` |
| Git | `status` `changes` `review` `reviewFile` `stage` `unstage` `commit` `log` `blame` `discard` |
| Branches | `branches` `switchTo` `branch` `deleteBranch` `merge` `conflict` `settle` `goOn` `abort` `fetch` `pull` `push` |

```js
code.uses({ file: 'src/a.js', line: 12, name: 'load' })          // the one that is meant there
code.edit('src/a.js', [{ old: 'load(null)', new: 'load("")' }])   // or { from: 3, to: 5, text }
code.signature('load', 'how, url, size', { given: { size: '10' } })   // and every caller with it
code.moveSymbol('load', 'src/load.js', { dry: true })             // only shows what would change
code.findCode('load($url, $...rest)', { where: { url: '!string' } })   // by form, not by text
code.replaceCode('load($a, $b)', 'load({ url: $a, how: $b })', { files: 'src', dry: true })
code.replaceCode('$a == None', '$a is None', { language: 'python' })
code.split('src/a.js', (await code.groups('src/a.js')).groups.slice(1))   // the first group stays
code.toDefinition({ file: 'src/pile.h', line: 7, name: 'add' })   // in pile.cpp, after its neighbour
code.diagnostics(['src/a.js'])                                    // { problems, unsure, none }
code.test({ command: 'npm', args: ['test'], shell: true })        // { ok, failures: [{ name, message, places }] }
code.scratch('parse("a=1")', { file: 'src/a.js' })                // { values: [{ line, name, value }], printed, error }
(await code.why(stack)).text                                      // the values that could be the cause, and where they came from
(await code.trace("load('a')")).text                              // the function with what each line held
(await code.bisect({ good: 'v1.2', test: { command: 'node', args: ['check.js'] } })).text   // the commit, and what in it
(await code.shrink({ file: 'big.json' }, { command: 'node', args: ['read.js', '${file}'] })).text   // the smallest that fails
(await code.holes('src/a.js', 'tests/test_a.js')).text            // what could be changed there and no test would say so
(await code.review('main')).text                                  // what this branch and your work do, in a few lines
code.changes('src/a.js')                                          // [{ id, line, removed, added }]
code.stage('src/a.js', { hunks: ['k3x9'], reason: 'null is no url' })
```

## What to know

- **`by`** says who answered: `'server'` knows types, `'name'` goes by the word alone, so that two things of one name are
  mixed. JavaScript always has a server: `diagnostics()` without files lists what is wrong in the whole folder. A use with a `why` is one of which only the name is
  known to be the same. The index reads JavaScript, TypeScript, C, C++, C#, Java, Go, Rust, Python and shaders, files up to 1 MB. It is kept as
  files change, and a call waits until it is up to date.
- **Refactorings** answer `changes`, the `patch`, `unsure`, `tests` and `takeBack`, or `refused` with the reason, and then nothing was changed. Look at each
  place in `unsure` yourself: it may need a change that the text alone did not tell. `rename` with `by: 'scopes'` is one of them. A patch
  over 100,000 characters leaves out the files in `patchLeft`.
- **`tests`** are the test files that the change can reach, the nearest first: run those. `by: 'calls'` follows who calls what was changed,
  `'imports'` only who imports its file, `'name'` (in folders of more than 4000 files) who has its name. None is no proof that nothing tests it: `testsWhy` says when it is not known.
- **`conflict(file).merged`** is the file merged by its functions, imports and keys. With `conflicts: 0` and nothing in `broken` read it and give its `text` to
  `settle`; else settle what `places` names, where the marks have ours, base and theirs.
- **`review()`** before a commit, or `review('main')` for a branch, shows what you changed as somebody else would read it. Read its `text` first, and settle what is in
  `stale` with `sure: true`; the others there go by a name alone. Who uses what is told by the files as they are now, also between two commits. `reviewFile(file)` lists callers. Its risks are questions, and none of them is no
  proof: it knows how lines look, and names. A `line` with `side: 'old'` is one of the text before.
- **`given: 'maybe'`** in `callers`: one side of a choice, a variable that is given the value above, or an argument left out; `why` says which.
- **`unsure`** in `diagnostics`: the server had not answered in time, so no problems there means nothing. `none`: no server for the file.
- **Jobs.** What takes longer than 8 seconds answers `{ job, state: 'running' }`; `code.job(id, { wait: 8000 })` asks again,
  `{ cancel: true }` gives it up. Keep `wait` below bro-ctl's `--timeout`.
- **The user decides** about `push`, `discard`, `remove`, `abort`, `deleteBranch`, and `settle` with `take`. These answer
  `{ job, state: 'waiting', question }` while a bar in the app asks. Tell the user, and ask the job later. Nothing in the app
  can stop you from pressing Yes in that bar, or from changing `confirm`, so this is a rule for you to keep: do neither. The
  answer is the user's.
- **Files the user has changes in** are edited in their tab and not saved; the answer says so.
- `commit` is made here and not asked about: do it when you were told to. `evaluate`, `test`, `scratch`, `trace`, `bisect`, `shrink` and `holes` run code.
- **`why(error)`** takes all that was printed. It runs nothing: a suspect is a value that the text allows as the cause. `moved` on a frame means that the stack is of
  another version of the file. `outside` counts the frames that are in no file of the folder.
- **`bisect`** and **`holes`** work in a place of their own in the system's temporary folder, `bisect` in a worktree of the repository, `holes` in a copy, and take it away after. What `.gitignore`
  names is not there: give `setup` when the tests need it. What a test does outside of its folder is done. For `bisect`, a commit that fails of something else is passed over; those that
  could not be told from the one it names are in `others`. `by` is what in the commit does it by itself, when `sure`. Give a test that is newer than the commits by `with`.
- **`shrink`** keeps what fails in the same way: by the same tests, else by the same message without its numbers. With a function of yours, look for the one error you mean, or it
  ends with another. `done: false` is the best that `most` runs gave.
- **`holes`** tells changes that passed. Some make no difference to what the code does; look at each before you write a test for it. `untested` are functions of which nothing was noticed.
- **`trace`** has the limits of `scratch`. Values are as they were when the line ran; of many turns the first and the last are kept.
- **`scratch`** runs in bronze, not in bro: there is no `document` and no `bro`, and packages of `node_modules` are not found. `taken` are the
  declarations that came along from the file; what other lines do to them did not happen. A value that is seen often is listed for some of its turns, `n` is which.
