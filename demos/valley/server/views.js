// views.js — where to stand to see a thing: the pictures its maker is shown.
import { offOf } from "/app/world/trial.js";

/** The place `off` m from (x, z) toward `way` (radians, a thing's yaw), a person's eye over the ground or the water there. */
const stand = (land, x, z, off, way, up = 1.6) => { const ex = x + off * Math.sin(way), ez = z + off * Math.cos(way); return [ex, Math.max(0, land.landAt(ex, ez)) + up, ez]; };

/**
 * The shots (paint.js) of a thing `size` m, [x, y, z], after its trial: `looks`
 * are the trial's (world/trial.js), `visitor` is who asked for it, or null.
 * `seen` is whether it has looks of its own. Each has `says`, what it is of.
 */
export function shotsOf(id, { land, size, looks, sky, visitor, alive, seen = true }) {
    const of = (when) => looks.find((l) => l.when === when) ?? looks[0], shots = [];
    const off = offOf(size), apart = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
    const shoot = (when, want, far, says, up) => {
        // (A trial in short has seen no noon: it is as it was then, in noon's light.)
        const { clear = [], world: then, when: was } = of(when), world = { ...then, ...(was === when ? {} : { time: (Math.floor(then.time / 86400) + 0.52) * 86400 }), sky }, me = world.things[id];
        // (From where nothing is in between, as near to the way that is wanted as may be.)
        const way = clear.some((w) => apart(w, want) < 0.2) || !clear.length ? want : clear.reduce((a, b) => (apart(b, want) < apart(a, want) ? b : a));
        const target = [me.x, me.y + Math.min(size[1] * 0.45, 8), me.z], eye = stand(land, me.x, me.z, far, way, up);
        // (What flies is looked at from the air, a little under it.)
        if (me.air) eye[1] = Math.max(eye[1], me.y - 0.25 * far);
        shots.push({ says, world, eye, target, fov: 52 });
    };
    const day = of('noon').world.things[id];
    if (!seen) return [{ says: 'the place it is about, at noon', world: { ...of('noon').world, sky }, eye: stand(land, day.x, day.z, 14, visitor?.at ? Math.atan2(visitor.at[0] - day.x, visitor.at[1] - day.z) : 0.6, 2), target: [day.x, day.y + 0.8, day.z], fov: 60 }];
    // From the visitor's side, then its front, if that is another side of it, or from over the other shoulder.
    const way = visitor?.at ? Math.atan2(visitor.at[0] - day.x, visitor.at[1] - day.z) : day.yaw + 0.6;
    if (day.shown !== false) {
        shoot('noon', way, off, "by day, from the visitor's side");
        if (apart(way, day.yaw) > 0.9 && size[1] > 1.5) shoot('noon', day.yaw + 0.3, off, "by day, its front (own +z), which is not the side the visitor sees");
        else shoot('noon', way + 2.2, off, 'by day, from the other side', off > 4 ? 2.6 : 1.2);
    }
    if (alive || day.shown === false) {
        const night = of('midnight').world.things[id];
        if (night.shown !== false) shoot('midnight', size[1] > 1.5 && Math.hypot(night.x - day.x, night.z - day.z) < 0.2 ? way : night.yaw + 0.5, off, 'at midnight');
        else if (day.shown === false) shots.push({ says: 'the place at noon: it was not to be seen', world: { ...of('noon').world, sky }, eye: stand(land, day.x, day.z, off, way), target: [day.x, day.y + 0.5, day.z], fov: 52 });
    }
    return shots;
}
