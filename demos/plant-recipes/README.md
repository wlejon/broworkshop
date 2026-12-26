# Grow a Plant

Procedural plant viewer with full life-cycle stages and species presets.
Composes bromesh primitives in JS to build eleven archetypes:

| Archetype  | Sub-categories (species) |
|------------|--------------------------|
| **tree**       | oak, maple, birch, willow, cherry, ginkgo, poplar, baobab, magnolia, jacaranda |
| **conifer**    | pine, spruce, fir, cedar, juniper, redwood, cypress |
| **shrub**      | boxwood, lavender, hydrangea, holly, hibiscus |
| **rosebush**   | tea, climbing, shrub, miniature, wild |
| **flower**     | daisy, sunflower, tulip, lily, poppy, daffodil, cosmos |
| **cactus**     | barrel, pricklyPear, saguaro, hedgehog |
| **palm**       | coconut, date, fan |
| **vine**       | ivy, grape, morningGlory, wisteria |
| **fern**       | sword, lady, ostrich, maidenhair |
| **grassTuft**  | fescue, ryegrass, pampas, sedge |
| **succulent**  | echeveria, agave, sedum, aloe |

## Life cycle

The age slider [0..1] maps onto a per-archetype list of stages:

```
seed → sprout → seedling → juvenile → mature → flowering → fruiting → senescent
```

Each stage produces morphologically distinct geometry: a seed is a small
displaced sphere on the ground, a sprout a tiny stem with cotyledons, a
juvenile a small fractal of the mature form; flowering and fruiting layer
reproductive structures on top of mature, and senescent tints and thins.

The timeline along the bottom shows the stages the current archetype +
species supports (a species opts out of flowering / fruiting by having no
bloom / fruit colour); click a stage to jump to it. **Grow** goes from seed to
old age in 12 s and stops there.

## UI

- The header picks the plant and its kind, **One** or **Many** (many plants of
  one archetype with Voronoi canopy packing and per-instance species mixing),
  and the light, the shared `daylight()` rig from `lib/kit/sky.js`.
  **Another** draws a new seed.
- **Shape** opens the parameters in folding groups; picking a kind loads its
  preset into them, and **As it was** goes back to that.
- Left-drag orbits, right-drag pans, the wheel zooms.

## Files

```
index.html, main.js   page + entry (thin)
lab.js                viewport, sky, ground, state, regenerate, the page
names.js              what plants, kinds and stages are called on the page
schema.js             per-archetype parameter rows and groups
forest.js             forest layout (deterministic per seed)
recipes/
  lifecycle.js        STAGES, resolveStage, defineArchetype
  core.js             math, palette, morphological primitives
  species.js          species presets, applySpecies
  cactus.js ... vine.js  one archetype each (grass.js exports grassTuft): stage builders + defineArchetype
  index.js            ARCHETYPES and the public names
tests/test_lifecycle.js
```

An archetype is its stage builders plus the stages it supports:

```js
export const rosebush = defineArchetype('rosebush', BUILDERS, stagesOf);
rosebush(opts)          // species preset applied, stage resolved from opts.age01
rosebush.stages(opts)   // what the stage bar shows
```

Stage builders share the primitives in `core.js` (`seedShape`,
`cotyledonPair`, `firstTrueLeaves`, `bloomCluster`, `fruitCluster`,
`thornCluster`, `spineCluster`, `autumnTint`), so a new archetype is mostly
composition.

## Validation

```
bash scripts/validate.sh demos/plant-recipes
```

Builds every archetype × species × stage combination (non-empty, under 1.5M
triangles), drives the panel, and saves screenshots.
