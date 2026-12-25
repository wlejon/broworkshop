// apps/site/samples.js: two projects to begin with: a site as text, and an old page of HTML that has
// what such pages have.

const BOAT = '<svg viewBox="0 0 800 600"><rect width="800" height="600" fill="#cfe3e6"/><circle cx="610" cy="150" r="52" fill="#f6e2a8"/><path d="M0 390H800V600H0Z" fill="#4d8591"/><path d="M0 430Q50 418 100 430T200 430T300 430T400 430T500 430T600 430T700 430T800 430" fill="none" stroke="#a9cdd2" stroke-width="5"/><path d="M190 372H610L548 452H262Z" fill="#7a3b26"/><path d="M190 372H610L598 388H202Z" fill="#e9d7b8"/><path d="M392 90V372" stroke="#4a2a1c" stroke-width="12"/><path d="M406 104L570 340H406Z" fill="#fbf6ea"/><path d="M378 140L240 340H378Z" fill="#e8b75a"/></svg>\n';

export const SAMPLES = {
    'A boatyard': [
        ['site.json', `{
  "name": "Lowmoor Boatyard",
  "url": "https://lowmoor.example",
  "description": "Wooden boats mended, kept over winter and lent by the day.",
  "design": { "look": "crisp", "hue": 215 },
  "menu": [["Work", "/work/"], ["Notes", "/notes/"]],
  "action": ["Ask us", "/ask/"],
  "footer": { "last": "Lowmoor Boatyard, Quay Road, Lowmoor. Open on weekdays from 8 to 16." },
  "collections": { "notes": { "title": "Notes from the yard", "feed": true } },
  "redirects": { "/repairs/": "/work/" }
}
`],
        ['index.md', `---
title: Wooden boats, kept afloat
description: We mend wooden boats, keep them dry over winter and lend four of our own by the day.
---

::: hero
title: Wooden boats, kept afloat
picture: boat
alt: A small sailing boat with a brown hull and a yellow foresail
Two boatbuilders, one slipway, and a shed that is dry all winter.
[See what we do](/work/)
[Ask about your boat](/ask/)
:::

::: features
title: What we do
### [Mending](/work/)
Planks, ribs, decks and masts, in the wood the boat was built of.
### Winter berths
Out of the water in October, looked at, aired, and back by Easter.
### Boats for a day
Four open boats of our own, for people who can sail one.
:::

::: questions
title: Before you call
### Do you work on plastic boats?
No. We know good people who do, and will give you their number.
### How long is the wait?
For small work two weeks. For a deck, ask in summer for the winter.
### Can I help with my own boat?
Yes, and it makes the bill smaller. We lend the tools and take the last look.
:::

::: listing
title: Lately in the yard
from: notes
count: 2
:::
`],
        ['work.md', `---
title: Work and what it costs
description: Mending by the hour, winter berths by the foot, and boats to sail by the day.
---

::: prices
title: Three ways to pay
### Mending
price: 48
per: an hour
The first look costs nothing.
- An estimate in writing
- The old wood shown to you
[Ask for a look](/ask/)
### Winter berth
price: 22
per: a foot
chosen: Until 1 September
October to Easter, under a roof.
- Washed and looked over
- Aired once a week
[Keep a place](/ask/)
### A boat for a day
price: 65
per: a day
For people who have sailed before.
- Life jackets for four
- A chart, and where not to go
[Choose a day](/ask/)
:::

## How a repair goes

1. We look at the boat where it lies, and tap it. A sound plank rings.
2. You get a list: what must be done, what can wait, and what it costs.
3. We start when you say so, and send a picture each Friday.
`],
        ['ask.md', `---
title: Ask us
description: Tell us about your boat and you hear from us within two days.
---

::: contact
title: About your boat
action: https://forms.lowmoor.example/ask
button: Send it
You hear from us within two days.
### Your name
name: name
### Your email
name: email
type: email
### What is it about?
name: about
type: select
options: Mending, A winter berth, A boat for a day
### Tell us about the boat
name: boat
type: textarea
hint: How long it is, how old, and where it lies.
:::
`],
        ['notes/2026-10-12-out-of-the-water.md', `---
title: Out of the water
description: Twenty-three boats in four days, and what we found under them.
---

The slipway takes one boat an hour, if nobody talks. We had twenty-three on the list and four dry days.

## What was under them

- Barnacles, less than last year
- One plank that a thumb went into
- A fishing line of forty metres round a propeller, neatly wound

The plank belongs to a boat that was painted in spring. Paint hides rot well, and keeps it damp.
`],
        ['notes/2026-08-30-steaming-a-rib.md', `---
title: Steaming a rib
description: How oak is bent, and why there are only ninety seconds for it.
---

Green oak goes into the steam box for an hour for each inch it is thick. Then two people have about a minute and a half to bend it into the hull and clamp it, before it is stiff again.

It is not the water that softens the wood but the heat. The steam only keeps it from drying while it gets hot.
`],
        ['images/boat.svg', BOAT],
    ],
    'An old page': [
        ['index.html', `<!DOCTYPE html>
<html>
<head>
<title>Allotments</title>
<link rel="stylesheet" href="old.css">
</head>
<body>
<h1>Mill Lane Allotments</h1>
<p class="grey">Forty plots between the railway and the brook. The waiting list is open.</p>
<img src="plots.svg">
<h3>Opening hours of the hut</h3>
<p>Saturdays from ten to twelve. We sell seed potatoes, string and <a href="prices" tabindex="2">compost</a>.</p>
<div class="board">Next work day: 14 March, nine o'clock, bring gloves</div>
<h2>Join us</h2>
<form action="/join"><input name="email" placeholder="Your email"> <button class="go">OK</button></form>
</body>
</html>
`],
        ['prices/index.html', `<!DOCTYPE html>
<html>
<head><title>Prices</title><link rel="stylesheet" href="../old.css"></head>
<body>
<h1>Prices</h1>
<p>Compost 6, string 2, a bag of seed potatoes 4. <a href="../">Back to the first page</a> or <a href="../rules/">the rules</a>.</p>
</body>
</html>
`],
        ['old.css', `body { margin: 20px; font: 16px Georgia, serif; color: #222; background: #fff; }
.grey { color: #a5a5a5; }
.board { width: 620px; padding: 16px; background: #e4efd9; }
.go:focus { outline: none; }
.banner { background: url(banner.gif); }
#counter { font-size: 9px; }
`],
        ['plots.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><rect width="320" height="180" fill="#dfe8c8"/><g fill="#7d9a4e"><rect x="16" y="16" width="84" height="66"/><rect x="116" y="16" width="84" height="66"/><rect x="216" y="16" width="88" height="66"/></g><g fill="#9b7447"><rect x="16" y="98" width="84" height="66"/><rect x="116" y="98" width="84" height="66"/><rect x="216" y="98" width="88" height="66"/></g></svg>\n'],
    ],
};
