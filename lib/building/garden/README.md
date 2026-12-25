# lib/building/garden

The ground round a house: its plot and how it falls, terraces, paths, fences, hedges, trees, beds and a rain garden; drawn, checked,
listed to buy, and in 3D by season. All of it is exported by `/lib/building/index.js` too.

```js
import { Grounds, sayGarden, gardenSheet, shopping, checkGarden, Stage } from '/lib/building/index.js';

sayGarden(house, 'a terrace of 20 m2 to the south, a hedge along the street, an apple tree, a rain garden');
const g = Grounds.of(house);
console.log(g.describe());
checkGarden(g).forEach((f) => console.log(f.says, f.remedy));
gardenSheet(house, { year: 20, month: 5 }).canvas();
new Stage(scene, house, { year: 5, month: 10 }).setSeason({ year: 20, month: 1 });
```

The garden is plain JSON in `building.grounds`, saved and cloned with the building, in the plan's axes. `new Grounds(building)` begins one
with a plot about the house: 5 m to the street, 12 m behind, 4 m beside. `layGarden(building)` lays a whole one.

- `slope(0.04, 'south')` lets the land fall. The house, terraces and the rain garden lie level, with banks of one in three about them;
  `earth` is what is dug and put for that, `heightAt(p)` the land as it is then.
- `terrace`, `path`, `hedge`, `fence`, `tree`, `bed` and `rainGarden` look for a place of their own, clear of the house, its doors and
  what is there, and throw when there is none. A path goes round what is in its way, and through hedges and fences.
- Trees (`TREES`) have their size after 1, 5 and 20 years; a tree is put where it has room for the last.
  `windowShade(g, { year, month })` says how many hours of sun each window loses to the garden, and to what.
- A bed's light is its sun on 21 May past the house. Its plants (`FLOWERS`) are chosen for that light and so that something
  flowers in as many months as can be. `flowering(g)` is the calendar.
- A rain garden is as large as the roof and the soil want, for the rain that falls about once in five years (`STORMS`, for the middle
  of Europe; give your own to `rainGardenFor`).
- `shopping(g)` counts plants, paving, fences, soil and earth. `GARDEN_PRICES` are rounded guesses in euros, without work.
- `sayGarden(building, sentence)` changes the garden and gives words for it, or null when the sentence is about something else; a word it does
  not know is refused. It changes the building it is given, also when a later part throws: give it a copy. `askGarden(building, question)` answers.

Sizes, months and prices are rounded, usual ones for a temperate climate. Banks are earth: walls that hold land back are not reckoned, nor
the distances a law asks from a neighbour.
