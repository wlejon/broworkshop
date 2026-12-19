// views.js — where to stand to see a thing: the pictures its maker is shown.

/** The place `off` m from (x, z) toward `way` (radians, a thing's yaw), a person's eye over the ground or the water there. */
const stand = (land, x, z, off, way, up = 1.6) => { const ex = x + off * Math.sin(way), ez = z + off * Math.cos(way); return [ex, Math.max(0, land.landAt(ex, ez)) + up, ez]; };

/**
 * The shots (paint.js) of a thing `size` m, [x, y, z], after its trial: `looks`
 * are the trial's (world/trial.js), `visitor` is who asked for it, or null.
 * `seen` is whether it has looks of its own. Each has `says`, what it is of.
 */
export function shotsOf(id, { land, size, looks, sky, visitor, alive, seen = true }) {
    const of = (when) => looks.find((l) => l.when === when) ?? looks[0], shots = [];
    const reach = Math.max(size[0], size[2], size[1] * 1.4), off = Math.min(45, Math.max(1.6, 0.95 * reach + 1.2));
    const shoot = (when, way, far, says, up) => {
        const world = { ...of(when).world, sky }, me = world.things[id];
        const target = [me.x, me.y + Math.min(size[1] * 0.45, 8), me.z];
        shots.push({ says, world, eye: stand(land, me.x, me.z, far, way, up), target, fov: 52 });
    };
    const day = of('noon').world.things[id];
    if (!seen) return [{ says: 'the place it is about, at noon', world: { ...of('noon').world, sky }, eye: stand(land, day.x, day.z, 14, visitor?.at ? Math.atan2(visitor.at[0] - day.x, visitor.at[1] - day.z) : 0.6, 2), target: [day.x, day.y + 0.8, day.z], fov: 60 }];
    // From the visitor's side, then from over the other shoulder.
    const way = visitor?.at ? Math.atan2(visitor.at[0] - day.x, visitor.at[1] - day.z) : day.yaw + 0.6;
    if (day.shown !== false) {
        shoot('noon', way, off, "by day, from the visitor's side");
        shoot('noon', way + 2.2, off * 0.8, 'by day, from the other side', reach > 3 ? 2.6 : 1.2);
    }
    if (alive || day.shown === false) {
        const night = of('midnight').world.things[id];
        if (night.shown !== false) shoot('midnight', night.yaw + 0.5, off * 0.8, 'at midnight');
        else if (day.shown === false) shots.push({ says: 'the place at noon: it was not to be seen', world: { ...of('noon').world, sky }, eye: stand(land, day.x, day.z, off, way), target: [day.x, day.y + 0.5, day.z], fov: 52 });
    }
    return shots;
}
