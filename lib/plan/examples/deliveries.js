// Forty deliveries about a town with four vans; a third of them within certain hours, two with a lift.
// The places are made up, from one seed.

import { dice } from '../common.js';

const roll = dice(40), windows = [['8:00', '10:00'], ['9:00', '12:00'], ['13:00', '15:00'], ['14:00', '17:00']];

export const problem = {
    kind: 'routes', name: 'Deliveries on Monday', date: '2026-03-02', speed: 28,
    depot: { id: 'depot', name: 'Warehouse', at: [5.07, 52.11] },
    vehicles: [1, 2, 3, 4].map((n) => ({ id: `van${n}`, name: `Van ${n}`, capacity: { crates: 40, kg: 800 }, from: '7:30', to: n === 4 ? '13:00' : '16:30', ...(n === 1 ? { skills: 'lift' } : {}) })),
    stops: Array.from({ length: 40 }, (_, i) => {
        const far = 0.01 + 0.055 * Math.sqrt(roll()), turn = roll() * 2 * Math.PI, crates = 1 + Math.floor(roll() * 5), w = roll();
        return {
            id: `s${i + 1}`, name: `Customer ${i + 1}`, at: [+(5.12 + (far * Math.cos(turn)) / 0.614).toFixed(5), +(52.09 + far * Math.sin(turn)).toFixed(5)],
            load: { crates, kg: crates * (6 + Math.floor(roll() * 20)) }, service: 6 + crates, ...(w < 0.33 ? { window: windows[Math.floor(w * 12)] } : {}), ...(i === 7 || i === 23 ? { skills: 'lift' } : {}),
        };
    }),
};
