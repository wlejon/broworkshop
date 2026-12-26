// names.js — what plants, kinds and stages are called on the page.

const PLANTS = {
    tree: ['Tree', 'trees'], conifer: ['Conifer', 'conifers'], shrub: ['Shrub', 'shrubs'], rosebush: ['Rose', 'roses'],
    flower: ['Flower', 'flowers'], cactus: ['Cactus', 'cacti'], palm: ['Palm', 'palms'], vine: ['Vine', 'vines'],
    fern: ['Fern', 'ferns'], grassTuft: ['Grass', 'tufts of grass'], succulent: ['Succulent', 'succulents'],
};
export const plantName = (archetype) => PLANTS[archetype][0];
export const plantsName = (archetype) => PLANTS[archetype][1];

/** 'pricklyPear' -> 'Prickly pear'. */
export const words = (key) => {
    const s = key.replace(/([A-Z])/g, (c) => ' ' + c.toLowerCase());
    return s[0].toUpperCase() + s.slice(1);
};

export const STAGE_NAMES = {
    seed: 'Seed', sprout: 'Sprout', seedling: 'Seedling', juvenile: 'Young',
    mature: 'Grown', flowering: 'In flower', fruiting: 'In fruit', senescent: 'Old',
};
