# lib/judge-app: an app looked over before a person sees it

`judgeApp()` runs in bro-headless, in the page of the app itself. It brings the app into its states as a person would, measures
each with the judge of [`lib/site`](../site/README.md), and says in sentences what is wrong and where.

```js
// <app>/tests/judge.js
import { judgeApp, report } from '/lib/judge-app/index.js';

report(await judgeApp({
    states: {
        'five hundred rows': () => app.fill(500),
        'the filter': { go: () => app.openFilter(), of: '#filter', back: () => app.closeFilter() },
    },
    fine: [{ fault: 'small', selector: '.ruler *' }],
}));
```

```bash
bro-headless <app> lib/judge-app/run.js        # one app, without states of its own
bash scripts/judge-apps.sh 'apps/*'            # each app of launcher/apps.json in turn, as a table
```

## The states it finds by itself

| State | How |
|---|---|
| start | as the app comes up, at 1280 by 720, 1920 by 1080 and 2560 by 1440 |
| example | the first entry of a list called examples, samples, presets or demos, or a button of that name; at the same sizes |
| keyboard | Tab from the first control to the last |
| how to play, playing, paused | the menu of a game on `lib/arcade` |
| open ... | each button that has `aria-haspopup` or `popovertarget`, a name ending in dots, or one such as Settings or Help; only what comes up is looked at, then it is closed, by Escape if that does it |
| tab ... | each tab |
| left, right panel narrow | strips between panels dragged as far as they go |
| longer words | the words of buttons, labels and headings two fifths longer; what only that breaks is a note |

All but the first three are looked at in the smallest window. What is called delete, send, save, publish and the like is never pressed,
and questions the app asks after its example is loaded are answered with no.

## What it finds

| Fault | |
|---|---|
| `cut` | text cut off by its box or by the window, lines hidden where nothing scrolls, dots without a title, controls out of reach |
| `spill`, `over` | text out of its box; text over text, a control under something else |
| `contrast`, `small`, `target` | under 4.5 to 1 (3 for large text), over a picture by its pixels; letters under 11 px; under 24 px to press with another close by |
| `label` | controls, editors and large canvases without a name, or with only a sign for one |
| `keys`, `focus` | what the mouse can press and Tab does not come to; what keeps the focus; what does not show it |
| `dialog` | a dialog that does not take the focus, or is not closed by Escape |
| `scroll` | a list that scrolls and fills one that scrolls; one that shows next to nothing |
| `status` | a status that speaks where nobody sees it, or that a screen reader is not told of |
| `error` | what the app threw meanwhile |

The answer is `{ app, ok, faults, looked, left, seconds, text }`. `ok` is false with any error or warning. Findings that are alike (the
rows of a list, the buttons of a bar) are one, with `more` saying how many there are. `left` names the states that were not seen, and why:
no new one is begun after `budget` seconds (90). What a canvas draws is not looked at, but for its pixels behind text.
