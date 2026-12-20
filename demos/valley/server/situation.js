// situation.js — the world in words, for one who cannot see it: what the hour
// and the weather are, where the visitor stands and what they look at, how the
// land lies there, what stands in the valley, and what has just come about.
import { streamAt } from "/app/world/acts.js";

const n = (v, d = 1) => { const s = v.toFixed(d); return Number(s) === 0 ? '0' : s.includes('.') ? s.replace(/\.?0+$/, '') : s; };
const at = (x, z) => `x ${n(x)}, z ${n(z)}`;
const WAYS = ['north (-z)', 'north-east', 'east (+x)', 'south-east', 'south (+z)', 'south-west', 'west (-x)', 'north-west'];
/** A way over the ground, (dx, dz), by name. */
const wayOf = (dx, dz) => WAYS[((Math.round(Math.atan2(dx, -dz) / (Math.PI / 4)) % 8) + 8) % 8];

export const hourOf = (time) => { const h = time / 3600 % 24; return `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor(h % 1 * 60)).padStart(2, '0')}`; };

/** The sky, in words. */
export function skyOf({ grey, rain, snow = 0, lying = 0, asked }) {
    const says = [snow > 0.1 ? 'snowing' : rain > 0.1 ? 'raining' : grey > 0.5 ? 'overcast' : 'clear'];
    if (lying > 0.03) says.push(`snow lying ${lying > 0.6 ? 'deep' : lying > 0.25 ? 'over everything' : 'thinly'}`);
    if (asked) says.push(`(${asked.fall} was asked for)`);
    return says.join(', ');
}

/** How the land lies about (x, z): the stream there and its banks, and how to lay a thing across it or along it. */
export function landAbout(land, x, z) {
    const mid = land.middle(z), half = land.halfWidth(z), edge = land.pastEdge(x, z), lines = [], h = land.landAt(x, z);
    if (edge < 12) {
        const { x: x0, z: z0, yaw } = streamAt(land, x, z), c = Math.cos(yaw), s = Math.sin(yaw), over = (u) => land.landAt(x0 + u * c, z0 - u * s);
        lines.push(`${edge < 0 ? 'It is in the stream' : `It is ${n(edge)} m from the stream's edge, on the ${x > mid ? 'east' : 'west'} bank`}. The stream there is ${n(2 * half)} m wide and ${n(-land.landAt(mid, z))} m deep; its surface is at y 0.`);
        lines.push(`To lay something across the stream there, put it at ${at(x0, z0)} with yaw ${n(yaw, 2)}: its own x then runs from bank to bank (west to east) and its own z along the stream. The ground along its own x, from the middle of the water: ${[-7, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 7].map((u) => `${u}: ${n(over(u), 2)}`).join(', ')}.`);
    } else lines.push(`The ground there is at y ${n(h, 2)}, ${land.slopeAt(x, z, 1) > 0.35 ? 'steep' : land.slopeAt(x, z, 1) > 0.12 ? 'sloping' : 'nearly level'}; the stream's nearest edge is ${n(edge)} m off.`);
    return lines.join(' ');
}

/** One thing of the world in a line. */
const lineOf = (id, { name, x, z, yaw, kind, does }, me, recipe) => `- ${id}: ${name}${kind ? ` (kind ${kind})` : ''}, put at ${at(x, z)}, yaw ${n(yaw, 2)}${me && Math.hypot(me.x - x, me.z - z) > 1 ? `, now at ${at(me.x, me.z)}` : ''}${me?.shown === false ? ', out of sight now' : ''}${does && Object.keys(does).length ? `; does ${Object.entries(does).map(([role, o]) => `${role}${o.by ?? o.on ?? o.who ?? o.what ? ` ${o.by ?? o.on ?? o.who ?? o.what}` : ''}`).join(', ')}` : ''}${recipe?.makes.length && !kind ? `; ${recipe.makes.length} pieces` : ''}${recipe?.spots ? `; places on it: ${Object.keys(recipe.spots).join(', ')}` : ''}`;

/** All of it: `visitor` is { at, yaw, gaze } (hands.js) or null; `since` is the world's time from which the tale is told; `shop` (world/shop.js) is what goes between it and the other room, if there is one. */
export function situation(host, land, visitor, since, shop = null) {
    const { world } = host, lines = [...(shop?.chamber === host ? ['The visitor is in the chamber now, the level testing range beside the valley where things are made and tried: what is made, put or changed now is so there, and what is made goes into their satchel. Nothing in the valley changes.'] : []), `It is ${hourOf(world.time)} on day ${1 + Math.floor(world.time / 86400)}. The sky: ${skyOf(world.sky)}.`];
    if (visitor?.at) {
        const [x, z] = visitor.at, dx = Math.sin(visitor.yaw), dz = -Math.cos(visitor.yaw);
        lines.push(`The visitor stands at ${at(x, z)} (the ground there at y ${n(land.landAt(x, z), 2)}) and looks ${wayOf(dx, dz)}.${host.things[visitor.self?.as] ? ` They are ${host.things[visitor.self.as].name} (${visitor.self.as}) now, and see with its eyes.` : host.things[visitor.self?.on] ? ` They are on ${host.things[visitor.self.on].name} (${visitor.self.on}).` : ''}`);
        // (Looked at the sky, "here" is what is before one.)
        const g = visitor.gaze ?? [x + 8 * dx, 0, z + 8 * dz], far = Math.hypot(g[0] - x, g[2] - z), near = Object.entries(world.things ?? {}).map(([id, me]) => [id, Math.hypot(me.x - g[0], me.z - g[2])]).sort((a, b) => a[1] - b[1])[0];
        const hand = (visitor.hand ?? []).filter((id) => host.things[id]);
        if (hand.length) lines.push(`They have in hand (that is "this", "it" or "these"): ${hand.join(', ')}.`);
        lines.push(`"Here" and "there" mean the place they point at: ${at(g[0], g[2])}, ${n(far)} m from them${host.things[visitor.on] ? `, on ${visitor.on}` : near && near[1] < 6 ? `, ${near[1] < 2.5 ? 'at' : 'near'} ${near[0]}` : ''}. A thing put there has its front to the visitor with yaw ${n(Math.atan2(x - g[0], z - g[2]), 2)}. ${landAbout(land, g[0], g[2])}`);
    }
    const things = Object.entries(host.things);
    const room = shop?.chamber === host ? 'chamber' : 'valley';
    lines.push(things.length ? `In the ${room} stand:\n${things.map(([id, t]) => lineOf(id, t, world.things?.[id], host.recipes[id])).join('\n')}` : `Nothing has been put in the ${room} yet.`);
    if (shop?.list.length) lines.push(`In their satchel, made and not all of it put anywhere: ${shop.list.slice(0, 20).map((i) => `${i.id} (${i.name})`).join(', ')}.`);
    if (world.herd) {
        const { each, home, called } = world.herd;
        lines.push(`The ${each.length} deer (${each.map((d) => d.name).join(', ')}) are about ${at(home[0], home[1])}${called ? ', called there' : ''}.`);
    }
    const tale = world.tale.filter((t) => t.time > since).slice(-5);
    if (tale.length) lines.push(`Lately: ${tale.map((t) => t.says).join(' ')}`);
    return lines.join('\n');
}
