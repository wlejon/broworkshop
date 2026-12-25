// materials.js: what walls, slabs and roofs are built of, and how each is hatched, coloured and priced in heat.
//
// `lambda` is in W/(m K) as a designer may use it before a product is chosen, `density` in kg/m3.

export const MATERIALS = {
    'render': { lambda: 0.87, density: 1600, hatch: 'none', paper: '#e9e6df' },
    'plaster': { lambda: 0.51, density: 1200, hatch: 'none', paper: '#f1efe9' },
    'plasterboard': { lambda: 0.25, density: 800, hatch: 'none', paper: '#f1efe9' },
    'brick': { lambda: 0.77, density: 1800, hatch: 'brick', paper: '#e3c9ba' },
    'clay block': { lambda: 0.39, density: 1100, hatch: 'brick', paper: '#e6cfc0' },
    'calcium silicate': { lambda: 0.99, density: 1800, hatch: 'brick', paper: '#dcdcd6' },
    'concrete': { lambda: 2.3, density: 2400, hatch: 'concrete', paper: '#d5d7d8' },
    'timber': { lambda: 0.13, density: 480, hatch: 'timber', paper: '#e7d3ae' },
    'timber frame, insulated': { lambda: 0.045, density: 90, hatch: 'insulation', paper: '#f4ecca' },
    'insulation': { lambda: 0.035, density: 40, hatch: 'insulation', paper: '#f7efc8' },
    'air': { lambda: 0.28, density: 1.2, hatch: 'none', paper: '#ffffff' },
    'screed': { lambda: 1.4, density: 2000, hatch: 'dots', paper: '#e4e4e0' },
    'floor finish': { lambda: 0.16, density: 650, hatch: 'none', paper: '#d9b98c' },
    'tiles': { lambda: 1, density: 2000, hatch: 'none', paper: '#c98b6b' },
    'gravel': { lambda: 1.4, density: 1800, hatch: 'dots', paper: '#dedbd2' },
};
const l = (material, thickness) => ({ material, thickness });

/** Walls, their layers from the outside in. `inner` ones are the same from either side. */
export const WALLS = {
    exterior: { name: 'Exterior wall', layers: [l('render', 0.02), l('insulation', 0.16), l('clay block', 0.175), l('plaster', 0.015)] },
    'timber exterior': { name: 'Exterior wall, timber', layers: [l('timber', 0.024), l('air', 0.03), l('timber frame, insulated', 0.24), l('insulation', 0.05), l('plasterboard', 0.016)] },
    'brick cavity': { name: 'Exterior wall, brick', layers: [l('brick', 0.115), l('air', 0.02), l('insulation', 0.14), l('calcium silicate', 0.175), l('plaster', 0.01)] },
    interior: { name: 'Partition', inner: true, layers: [l('plaster', 0.01), l('clay block', 0.1), l('plaster', 0.01)] },
    bearing: { name: 'Bearing wall', inner: true, layers: [l('plaster', 0.015), l('calcium silicate', 0.175), l('plaster', 0.015)] },
    stud: { name: 'Stud wall', inner: true, layers: [l('plasterboard', 0.0125), l('timber frame, insulated', 0.075), l('plasterboard', 0.0125)] },
};

/** What lies flat, its layers from the top down. */
export const SLABS = {
    ground: { name: 'Ground slab', layers: [l('floor finish', 0.015), l('screed', 0.065), l('insulation', 0.14), l('concrete', 0.2)] },
    floor: { name: 'Floor', layers: [l('floor finish', 0.015), l('screed', 0.055), l('insulation', 0.03), l('concrete', 0.18), l('plaster', 0.01)] },
    ceiling: { name: 'Top ceiling', layers: [l('insulation', 0.26), l('timber', 0.022), l('plasterboard', 0.0125)] },
    'flat roof': { name: 'Flat roof', layers: [l('gravel', 0.05), l('insulation', 0.22), l('concrete', 0.18), l('plaster', 0.01)] },
    tiles: { name: 'Pitched roof', layers: [l('tiles', 0.04), l('timber', 0.12)] },
};

export const thicknessOf = (type) => type.layers.reduce((n, s) => n + s.thickness, 0);
export const materialOf = (name) => {
    const m = MATERIALS[name];
    if (!m) throw new RangeError(`building: there is no material '${name}': ${Object.keys(MATERIALS).join(', ')}`);
    return m;
};

// Still air at the two sides (EN ISO 6946), m2 K/W.
const SIDES = { wall: [0.13, 0.04], roof: [0.1, 0.04], ceiling: [0.1, 0.1], ground: [0.17, 0] };
/** The U-value of layers in W/(m2 K); `as` is 'wall', 'roof', 'ceiling' (under an attic) or 'ground'. */
export function uValue(type, as = 'wall') {
    const [inner, outer] = SIDES[as] || SIDES.wall;
    return 1 / (inner + outer + type.layers.reduce((n, s) => n + s.thickness / materialOf(s.material).lambda, 0));
}
/** How much thicker insulation has to be for a U-value, in metres to the centimetre. */
export function insulationFor(type, target, as = 'wall') {
    const more = (1 / target - 1 / uValue(type, as)) * MATERIALS.insulation.lambda;
    return more > 0 ? Math.ceil(more * 100 - 1e-9) / 100 : 0;
}

/** Glazing: W/(m2 K) of the whole window, and the share of the sun it lets in. */
export const GLASS = { u: 0.95, g: 0.53, frame: 0.7 };
export const DOOR_U = 1.3;
