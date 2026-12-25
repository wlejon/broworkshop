# What a medical test says

A test comes back positive. The leaflet says that it finds 90 % of the ill and clears 91 % of the healthy. How likely is it that you are ill? Many people say about 90 %, and when doctors were asked, so did many of them.

```slider {}
ill = 1 from 0.01 to 50 log unit % -- Ill, among those tested
finds = 90 from 50 to 99.9 step 0.1 unit % -- Of the ill, found positive
clears = 91 from 50 to 99.9 step 0.1 unit % -- Of the healthy, found negative
```

With these numbers it is **{=(100 * chance).toFixed(1)} %**.

## Count people, not chances

Of 1000 people tested, about {=people.ill} are ill, and {=people.found} of them are found. But of the {=1000 - people.ill} healthy ones, {=people.alarmed} test positive as well. A positive result is one of these {=people.found + people.alarmed}, and only {=people.found} of them are ill.

```js {.folded}
const people = (() => {
    const sick = Math.round(10 * ill), found = Math.round(sick * finds / 100), alarmed = Math.round((1000 - sick) * (1 - clears / 100));
    return { ill: sick, found, missed: sick - found, alarmed, fine: 1000 - sick - alarmed };
})();
canvas(672, 316, (g, w) => {
    const kinds = [['found', 'ill, positive', '#b3261e'], ['missed', 'ill, missed', '#f0a8a0'], ['alarmed', 'healthy, positive', '#e0a100'], ['fine', 'healthy, negative', '#d8dbe0']];
    const each = kinds.flatMap(([key, , ink]) => Array(people[key]).fill(ink)), step = w / 50;
    each.forEach((ink, i) => { g.fillStyle = ink; g.beginPath(); g.arc((Math.floor(i / 20) + 0.5) * step, (i % 20 + 0.5) * step, step * 0.36, 0, 2 * Math.PI); g.fill(); });
    g.font = '13px "Segoe UI", system-ui, sans-serif'; g.textBaseline = 'middle';
    let x = 4;
    for (const [key, said, ink] of kinds) {
        g.fillStyle = ink; g.beginPath(); g.arc(x + 5, 300, 5, 0, 2 * Math.PI); g.fill();
        g.fillStyle = '#1d1d1f'; const words = `${people[key]} ${said}`;
        g.fillText(words, x + 16, 300); x += 16 + g.measureText(words).width + 26;
    }
})
```

## Bayes' rule

Let $p$ be the share of the ill, $s$ the share of the ill that is found, and $c$ the share of the healthy that is cleared. Positive are $s p$ who are ill and $(1 - c)(1 - p)$ who are not:

```math {}
bayes(p, s, c) := s p/(s p + (1 - c)(1 - p))
```

Written as odds, the rule is a single multiplication. The test does not say how likely it is that you are ill. It says by how much to multiply the odds that you had before:

```math {}
bayes(p, s, c)/(1 - bayes(p, s, c)) = p/(1 - p) * s/(1 - c)
```

When does a positive result mean that you are more likely ill than not? Even odds need

```math {}
steps solve(s p = (1 - c)(1 - p), p)
```

```js {}
const chance = bayes(ill / 100, finds / 100, clears / 100);
const even = (100 - clears) / (finds + 100 - clears);   // from the line above
```

For this test that takes {=(100 * even).toFixed(1)} % of ill people among those tested. The same test can be nearly worthless for screening everybody and excellent for patients who already have symptoms.

```js {.folded}
const shares = Array.from({ length: 161 }, (_, i) => 0.0001 * 5000 ** (i / 160));
const read = shares.flatMap((p) => [
    { p: 100 * p, sure: 100 * bayes(p, finds / 100, clears / 100), after: 'positive' },
    { p: 100 * p, sure: 100 * p * (1 - finds / 100) / (p * (1 - finds / 100) + (1 - p) * clears / 100), after: 'negative' },
]);
figure(read, {
    title: 'What a result means depends on who is tested',
    marks: [marks.line({ x: 'p', y: 'sure', color: 'after' }), marks.rule({ x: ill, label: 'this group' })],
    x: { type: 'log', label: 'Ill among those tested (%)' }, y: { label: 'Chance of being ill after the result (%)', domain: [0, 100] }, height: 340,
})
```

## Test again

If a second test errs independently of the first, its odds multiply too. That is often not so: whatever confused the test the first time may still be there.

```js {}
const again = [];
for (let n = 0, p = ill / 100; n <= 4; n++, p = bayes(p, finds / 100, clears / 100)) again.push({ positives: n, 'chance of being ill (%)': 100 * p });
again
```
