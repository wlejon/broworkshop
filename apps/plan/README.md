# Plan

Plans of `lib/plan` that one changes and sees follow. Run it with `bro apps/plan`.

The problem stands as JSON at the bottom, the plan above it on paper, and at the right how good it is, what the
last change cost and why the plan is as it is. A problem is changed in three ways:

- **By a sentence** in the field at the top. For projects: `add Paint 2 days after Plaster needs Tom`,
  `Paint takes 1 day longer`, `Tom is off on 5 March to 7 March`, `done by 2026-04-17`. For rosters:
  `3 on Early mon-fri`, `Ann is off on 5 March`, `Ann wants off on 8 March`, `at most 5 days in a row`.
  `new project Kitchen from 2026-03-02` and `new roster Ward from 2026-03-02 for 14 days` begin one. These are
  fixed forms (`words.js`): what fits none is refused, with examples.
- **By dragging** a task along the days, or a shift to another day or person; Escape lets it go where it was. With
  the keyboard: Tab to it, then the arrow keys. A task taken later gets a `notBefore`; taken earlier, it
  begins as near to that day as what it waits for allows. A shift is `fixed` at both ends of its way; on one day the two people
  change places.
- **In the text**, for every kind of problem.

Each change is solved in a Worker for as long as is chosen at the top, and keeps what it can of the plan before.
*Plan anew* keeps nothing. Undo and Redo go through all changes. *Save as* writes the problem (.json), a report
(.pdf, .html), a workbook, a calendar or a picture.

A page or an agent drives it through `plan`: `await plan.say('Paint takes 1 day longer')` answers with what it cost,
`await plan.set(problem)`, `plan.problem`, `plan.answer`, `plan.undo()`, `plan.save(path)`.

`bash scripts/validate.sh apps/plan` runs the tests.
