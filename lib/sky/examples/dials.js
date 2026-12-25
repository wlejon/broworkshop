// lib/sky/examples/dials.js: two sundials for one house: one for the garden table, printed on a 3D printer, and one for a wall, on paper or cut from sheet.
import { sundial, sundialOutlines, sundialPlan, sundialSolid } from '../index.js';
import { print } from '../../print3d/index.js';

/** { table, wall, text, plans, solid(), outlines() }; `facing` is where the wall looks, in degrees from north by east. */
export function dials(place, { facing = 195 } = {}) {
    const table = sundial(place, { width: 160, height: 160 }), wall = sundial(place, { kind: 'vertical', facing, width: 300, height: 260 });
    return { table, wall, text: `${table.describe()}\n\n${wall.describe()}`, plans: { table: sundialPlan(table), wall: sundialPlan(wall) }, solid: () => sundialSolid(table), outlines: () => sundialOutlines(wall) };
}
/** What a 3D printer says to the table's dial, lying as it is used. */
export const printed = (d) => print(d.solid(), { down: [0, 0, -1] });
