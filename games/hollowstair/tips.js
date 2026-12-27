// tips.js — what is shown to somebody new, one thing at a time, at the side of the stair,
// until they have done it: drawings (signs.js), and which part of the page they are about.
export const TIPS = [
    { shows: ['3▲ 4▲ 5▲', '8▲ 8● 8■'], drags: true, done: (s, me, n) => n.laid > 0 },
    { shows: ['▲ > K♥−', '■ > ⛨', '● > ☀+', '◆ > ▲+'], done: (s, me, n) => n.turns > 1 },
    { word: 'Right-click: show it', shows: ['P > 8■ > Q'], done: (s, me, n) => !s.seats.some((p) => p.in && !p.mate && p !== me) || n.shown > 0 || n.turns > 9 },
    { shows: ['⚔9 > ☀−9', '⚔9 5■ > ☀−4'], done: (s, me, n) => n.turns > 2 },
    { shows: ['3▲ 4▲ 5▲ + 6▲ > ▲+', '3▲ 4▲ 5▲ | 6▲ 7▲ 8▲'], done: (s, me, n) => n.laid > 3 || n.turns > 2 },
    { shows: ['2◆ > ⇄ > ?'], at: '#bag', done: (s, me, n) => me.swapped || n.turns > 5 },
    { shows: ['7▲ > K♥−'], at: '#out', done: (s, me, n) => me.out >= 0 || n.turns > 7 },
];
export const SLEEP = { shows: ['3▲ 4▲ 5▲ z + 6▲ > K♥−'] };
export const ABOUT = [['Ember', 'strikes for'], ['Tide', 'gives light'], ['Stone', 'guards'], ['Dusk', 'makes every ▲ after it stronger by']];
