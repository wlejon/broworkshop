# Plan

Plans of `lib/plan` that one changes and sees follow. Run it with `bro apps/plan`. It begins with a new project or
roster, the plans opened last, and examples.

The plan stands on paper, and at the right how it stands (when it is finished against the deadline, shifts not
filled), what the last change moved, and the people. The name at the top opens the menu: a new project or roster by
a form, open, save, examples. *+ Add* has a form for a task, a person or a shift. A plan is changed:

- **At the right.** A click on a task, a day of a roster or a person shows it with a control for all that can be
  changed of it: how long it takes, what it waits for, who does it, days off, a shift, a wish.
- **By a sentence** in *Change or ask*. For projects: `add Paint 2 days after Plaster needs Tom`,
  `Paint takes 1 day longer`, `Tom is off on 5 March to 7 March`, `done by 2026-04-17`. For rosters:
  `3 on Early mon-fri`, `Ann is off on 5 March`, `Ann wants off on 8 March`, `at most 5 days in a row`.
  `new project Kitchen from 2026-03-02` and `new roster Ward from 2026-03-02 for 14 days` begin one. These are
  fixed forms (`words.js`): what fits none is refused, with examples. A question (`asks.js`) is answered in the
  status line, and what it is about is picked out: `what is the longest task?`, `can Paint slip?`,
  `who works Early on 5 March?`.
- **By dragging** a task along the days, or a shift to another day or person; Escape lets it go where it was. With
  the keyboard: Tab to it, then the arrow keys. A task taken later gets a `notBefore`; taken earlier, it
  begins as near to that day as what it waits for allows. A shift is `fixed` at both ends of its way; on one day the two people
  change places.
- **In the text** (*Show as text* in the menu), for every kind of problem.

Each change is solved in a Worker for a second and keeps what it can of the plan before; one made while the last is
still being planned is added to it. The menu can look longer, or plan again keeping nothing. Undo and Redo go
through all changes. *Save* writes the problem (.json), *Export* a report (.pdf, .html), a workbook, a calendar or
a picture.

A page or an agent drives it through `plan`: `await plan.say('Paint takes 1 day longer')` answers with what it cost,
`await plan.set(problem)`, `plan.problem`, `plan.answer`, `plan.undo()`, `plan.save(path)`.

`bash scripts/validate.sh apps/plan` runs the tests.
