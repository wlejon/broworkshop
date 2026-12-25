# Code

An editor for a folder of code, made of [`lib/code`](../../lib/code/README.md). Run it with
`bro apps/code`, or `bro apps/code <folder or file>`.

- **The bar at the top**: the folder's name opens the menu (new, open, save, settings, folders opened before), the box goes to a file, *Run*
  runs a JavaScript file and shows its values, *Terminal* a shell. The strip at the left chooses what stands beside the text; a second press puts it away.
- **Files**: the folder as a tree. Click looks at a file (its tab gives way to the next one),
  a double click keeps it; the right button makes, renames and deletes.
- **Ctrl+P** goes to a file by a few letters of it, `>` before them to a command, `@` to a name in
  this file, `#` (or **Ctrl+T**) to one in the folder, `:120` to a line. **Ctrl+Shift+F** searches the folder, by what its `.gitignore` lets through.
- **Ctrl+Shift+H** replaces in the folder: the list shows what each place would become, and a button
  replaces one, those of a file, or all. Files that are open are changed in their tabs and not saved, the
  others are written; Undo takes it back where nothing else has changed since. A line that is no longer as
  it was found is left alone, and so is a file that is not UTF-8.
- **JavaScript** needs nothing installed: a folder with scripts is looked through as soon as it is open, and *Problems* lists syntax errors, names
  that nothing defines and imports that lead nowhere. F12 goes to a definition, Shift+F12 lists the uses (*maybe* where only the name is
  known to be the same), F2 renames in every file, also methods and properties, Ctrl+. offers a missing import or takes out one that is not used. It
  knows bro's API when bro's docs are there. [More on it](../../lib/code/README.md#javascript-with-nothing-installed).
- **Language servers** for other languages start with the first file of their language, when they are installed: clangd,
  rust-analyzer, gopls, pyright, typescript-language-server and the vscode json, css and html ones. One that `settings.json` names for
  `javascript` takes the place of what is here. A server's edits may make, rename and delete files; before one is deleted or written over the
  app asks.
- **Names in the folder** are indexed in the background and kept as files change. F12 and Shift+F12 use the index where no language
  server answers. The box above the uses (Ctrl+K F12) takes a name, or a call: `load(null)` lists who calls `load` with null,
  `load(_, null)` with null second, `load(..., null)` anywhere. It goes by names and not by types.
- **Refactor** (Ctrl+Shift+R). JavaScript: rename in every file (F2), extract a function or a
  variable, inline, change the parameters of a function and its callers, move something to another file, turn callbacks into `await`, split a
  file by what belongs together, and replace code by its form in the whole folder (`foo($a, $b)`). C and C++: rename, go from a declaration to the
  definition and back, make the one from the other, tidy the `#include`s, and replace by form. Python and Go: rename, tidy the imports, and
  replace by form. What would change is shown
  first, with the places to look at yourself, unless it is all in the shown file and nothing is open; what might change what the program does is
  refused, with the reason. Files that are open are changed in their tabs and not saved.
- **An agent** can do all this through `bro-ctl`: [lib/code/AGENT.md](../../lib/code/AGENT.md). It also has calls to find faults, which have no
  place in the window: why something failed, which commit did it, the smallest input that fails, a call line by line, and what no test notices. What would lose work or
  send something is asked in a bar at the top, and waits for your answer.
- **Terminals** (Ctrl+`): shells in the folder. The ▾ button offers the others that are here, Ctrl+F finds in
  what was printed, Ctrl+click on a path opens it at its line, and Ctrl+K Ctrl+Enter runs what is selected
  in the text. A shell goes on when the page is loaded again, and one that failed stays to be read.
- **Git** (Ctrl+Shift+G): what is changed and what is staged, the commit (of all that is changed, when nothing is staged), and below it the commits with their files.
  Lines that differ from what is staged are marked beside them. Ctrl+K Ctrl+Alt+S stages the selected
  lines, or unstages them where what is staged is shown; Ctrl+K Ctrl+R takes them back, as an edit that undo
  knows. Ctrl+K B names who wrote each line, and a click there shows the commit; Ctrl+K G compares with the last
  one. Losing changes, deleting a file and writing a commit again are asked about first. Lines can be staged one by one only in files that are
  all UTF-8 and have no conflicts.
- **Branches and remotes**: the branch at the top of the Git panel goes to another, makes, merges, rebases onto or deletes one. Fetch
  sends nothing; Pull asks whether to merge or rebase when both sides have commits; Push shows the address and the commits and
  sends them only after a yes, never by force and without tags. A remote that wants a password needs a credential helper or an SSH agent:
  git cannot ask here.
- **Conflicts** are listed first. The right button settles a file with both sides above and the result below, or takes one side
  whole. Ctrl+S saves and stages the result once no conflict is left in it; closed before that, it is kept until the
  app ends. Continue and Give up are beside the branch. Code is merged by its functions, imports and keys and not by lines, so that
  less is left to settle than git says; the bar names what is, with all three versions in the text.
- **Review** (Ctrl+K R, or the button over a comparison): beside the changes stands what is worth a second look, a check that is gone, another
  default, an error nobody hears of, and each function that changed with its callers and the tests that use it. Ctrl+K R says in a few lines what the whole
  change does (moved, renamed, called in another way, acting differently, still used though gone) and lists its files; what is staged and the last commit are commands of their own.
- **Values** (*Run*, or Alt+Enter, JavaScript): runs what is selected, or the whole file, with bronze and shows beside each line what it held, until the text is
  changed. A piece brings along the declarations of the file that it uses, and asks what the names are that only exist inside a function. The line in
  the panel tries something at the end of the file. It runs outside bro, so without `document` and `bro`, does not find packages of
  `node_modules`, and is ended after 30 seconds. TypeScript and JSX run too, but show only what they print.
- **Debugger** (Ctrl+Shift+D, F5): a click beside a line number, or F9, puts a breakpoint there; the right button gives it a
  condition or a message to print. F10, F11 and Shift+F11 step, F6 pauses, Shift+F5 ends. While the program is
  stopped the panel shows its stack and variables (a double click changes one), and the pointer over a name its
  value. F5 offers what `.vscode/launch.json` lists and what the shown file is: a bro app, over the DevTools
  protocol it serves; Python with debugpy, C, C++ and Rust with lldb-dap, Go with dlv, over the Debug Adapter
  Protocol. These have to be installed. Adapters that start sessions of their own, as VS Code's JavaScript one does, are not supported.
- **The disk**: a file that something else changes is read again, or, when it was changed here
  too, a bar offers to compare, take or keep.

Settings (Ctrl+,) are a JSON file, in force when saved: the editor's options, `trimOnSave`, `finalNewline` and these:

```json
{
    "wrap": true,
    "keys": [{ "key": "ctrl+alt+d", "command": "copyLinesDown" }],
    "servers": { "python": { "command": "pylsp", "args": [] }, "cpp": false },
    "formatOnSave": ["python", "cpp"],
    "formatters": { "python": { "command": "black", "args": ["-q", "-"] } },
    "terminals": [{ "name": "Node", "command": "node", "first": false }],
    "debuggers": { "lldb": { "command": "C:/llvm/bin/lldb-dap.exe" } },
    "bro": "C:/bro/bro.exe",
    "test": { "command": "npm", "args": ["test"], "shell": true },
    "index": true
}
```

`formatOnSave` is `true` for every language. A formatter reads the text and prints it formatted
(`${file}` in an argument is its path); without one the language server formats, and where none does, JavaScript, TypeScript, JSON, CSS, HTML and
Markdown are formatted by [rules](../../lib/code/README.md#formatting) that only change spaces. `false` in its place leaves a language alone. A file that could not be
formatted is saved as it is. The first terminal with `"first": true` is what a new one is. `debuggers` go by the
`type` of a configuration, with `"listens": true` for one that prints the port it listens on; `stopOnThrow` is a list of the
adapter's exception filters. `bro` is what a bro app is run with and `bronze` what a scratch run is, else those beside this one. `test` is what an agent's
`code.test()` runs, and `"index": false` turns the index of names off.

| File | What |
|------|------|
| `main.js` | the app: tabs, the folder, what is around the text |
| `actions.js` | its commands, their keys, and the box that finds things |
| `disk.js` | open files, saving, watching, running a program |
| `git.js`, `gitlines.js`, `gitpanel.js` | the repository, git beside the lines, its panel |
| `debug.js`, `debugpanel.js` | breakpoints and what can be run; the panel |
| `servers.js`, `format.js`, `terminals.js` | language servers, formatting, shells |
| `gitsync.js` | branches, remotes, and what waits for conflicts |
| `project.js`, `search.js` | the index of names, and searching the folder |
| `review.js` | the review beside a comparison |
| `scratch.js` | running a piece and showing its values |
| `refactor.js` | refactorings: asking, showing, doing and taking back |
| `reach.js` | which tests a change can reach |
| `agent.js`, `agentrefactor.js`, `agentfaults.js`, `asks.js` | the calls for an agent, and its questions to the user |
| `apart.js` | a copy or a commit of the folder in a temporary place, to try things in |
| `results.js` | places in files as a list, and changing them |
| `tree.js`, `panels.js`, `palette.js`, `settings.js` | the parts of the page |

Tests: `bash scripts/validate.sh --tests apps/code`. They make a folder of their own in the
system's temporary one.
