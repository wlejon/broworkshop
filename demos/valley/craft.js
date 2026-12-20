// craft.js — casting spells oneself: F casts the one that is ready where the
// cursor points, and the longer it is held the stronger; what one carries or
// is, if it casts, casts its own. Q opens the book they are chosen from.
import { SPELLS } from "/app/world/spells.js";

/** s F is held before what is cast grows stronger, s till it is as strong as it gets, and how strong that is. */
const HOLDS = 0.25, GROWS = 1.3, MOST = 2.5;
/** How far off one casts at the sky, m. */
const FAR = 45;
const named = (name) => name.replace(/^./, (c) => c.toUpperCase());

/** The craft of who is in `place`: `self` (self.js), `hand` (select.js), their `panels` and what they are told, `say`. */
export function createCraft(place, { self, hand, panels, say }) {
    let ready = null, since = null, open = false;
    const show = () => panels.own('spells', !open ? null : {
        title: 'Spells', side: 'left', text: ready ? `${named(ready)}: ${SPELLS[ready].says}.\nF casts it where you point; held, it is stronger.` : 'Choose one. F casts it where you point.',
        buttons: [...Object.keys(SPELLS).map((spell) => [spell === ready ? `[ ${named(spell)} ]` : named(spell), () => craft.choose(spell)]), ['Close', () => craft.toggle(false)]],
    });
    /** The spell that F casts now: { spell, id: what casts it, from, color, size, ... }, or null. */
    const now = () => { const { id, casts, from } = self.caster; if (!casts && !ready) return null; const { every, to, near, ...how } = casts ?? { spell: ready }; return { ...how, id, from }; };
    const held = () => Math.min(1, Math.max(0, (performance.now() - since) / 1000 - HOLDS) / GROWS);
    const craft = {
        get ready() { return ready; },
        get open() { return open; },
        toggle(to = !open) { open = to; show(); },
        /** F casts `spell` from now on. */
        choose(spell) { ready = spell; show(); say(`F casts ${spell} where you point.`, 4); },
        /** F is held down: one drinks of what one carries, if it is to be drunk. */
        begin() {
            if (since !== null) return;
            const { draught } = self;
            if (draught) {
                say(`${named(self.drink())}, for ${Math.round(draught.lasts)} seconds.`, 5);
                const { eye, feet, yaw } = place.cam, from = [eye[0] + 0.5 * Math.sin(yaw), eye[1] - 0.35, eye[2] - 0.5 * Math.cos(yaw)];
                place.spells.cast({ spell: 'charm', from, to: [eye[0] + 1.6 * Math.sin(yaw), feet + 0.5, eye[2] - 1.6 * Math.cos(yaw)], power: 0.7, by: draught.id });
                return;
            }
            if (now()) since = performance.now(); else craft.toggle(true);
        },
        /** F is let go: what was held is cast. */
        end() {
            if (since === null) return;
            const it = now(), strong = 1 + (MOST - 1) * held();
            since = null;
            if (!it) return;
            const { id, from, spell, ...how } = it, is = SPELLS[spell], at = hand.aim(FAR), me = self.other || !is.about ? null : place.cam;
            // (A dome is cast about oneself.)
            const to = is.about ? (self.other ? id : [me.eye[0], me.feet + 0.9, me.eye[2]]) : at.id ?? at.at;
            place.spells.cast({ spell, ...how, power: Math.min(4, (how.power ?? 1) * strong), from, to, ...(id ? { by: id } : {}) });
            self.thrust();
        },
        /** It is let be. */
        drop() { since = null; },
        /** dt s on: what is held gathers in one's hand. */
        update(dt) {
            if (since === null) return;
            const it = now();
            if (it) place.spells.gather(it.from, it.color ?? SPELLS[it.spell].color, dt, held()); else since = null;
        },
        /** What F does now, in a line, or ''. */
        get hint() {
            if (self.works) return '';
            const left = Object.entries(self.drunk).map(([gives, s]) => `${named(gives)} for ${Math.ceil(s)} s${gives === 'flight' && !self.other ? ': Space up, X down' : ''}`).join('   ');
            return [left, self.draught ? 'F to drink of it' : spells()].filter(Boolean).join('   ');
        },
    };
    const spells = () => { const it = now(); return it ? `F to cast ${it.spell}${self.caster.casts ? '' : '   Q for others'}` : ''; };
    return craft;
}
