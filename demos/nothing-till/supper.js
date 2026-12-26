// supper.js — an invented supper for two: lemon chicken on potatoes, beans, a mustard sauce, and pears that take the oven when the chicken leaves it.
export const SUPPER = {
    name: 'Lemon chicken on potatoes, and pears',
    steps: [
        { id: 'oven', do: 'Oven on', how: '200 degrees. An empty tin in it, to get hot.', hands: 0.7, then: 12, thing: 'dial' },
        { id: 'slice', do: 'Slice potatoes', how: 'Four big ones, thin as a coin. One onion.', hands: 7, thing: 'board' },
        { id: 'tin', do: 'Potatoes in', how: 'Into the hot tin with oil, salt and a cup of stock.', hands: 2, then: 20, hold: 6, after: ['oven', 'slice'], thing: 'tin', shows: 'potatoes' },
        { id: 'lemon', do: 'Lemon the chicken', how: 'Six legs. Salt, a lemon, oil. Then wash your hands.', hands: 4, thing: 'bowl' },
        { id: 'chicken', do: 'Chicken on top', how: 'On the potatoes, not touching. Back in it goes.', hands: 1.5, then: 34, hold: 5, after: ['tin', 'lemon'], thing: 'tin', shows: 'roast' },
        { id: 'trim', do: 'Trim the beans', how: 'Two big handfuls.', hands: 5, thing: 'beans' },
        { id: 'chop', do: 'Chop two shallots', how: 'Small.', hands: 3, thing: 'shallots' },
        { id: 'halve', do: 'Halve three pears', how: 'Cut side down in a dish, honey over.', hands: 3, thing: 'pears', shows: 'halves' },
        { id: 'lay', do: 'Lay the table', how: 'For two. And the candle.', hands: 3, thing: 'plates', lays: true },
        { id: 'water', do: 'Water on', how: 'The big pot, half full, salt, lid.', hands: 0.7, then: 9, hold: 20, thing: 'pot', shows: 'lid' },
        { id: 'soft', do: 'Shallots in butter', how: 'The little pan, low. No colour.', hands: 1, then: 5, hold: 8, after: ['chop'], thing: 'pan', shows: 'shallots' },
        { id: 'rest', do: 'Chicken out', how: 'Somewhere warm. Leave it alone.', hands: 1, then: 8, hold: 14, after: ['chicken'], thing: 'tin' },
        { id: 'sauce', do: 'Mustard and cream', how: 'A spoon of one, a cup of the other. Heat off.', hands: 2, hold: 12, after: ['soft'], thing: 'pan' },
        { id: 'beans', do: 'Beans in', how: 'Lid off. Four minutes.', hands: 0.5, then: 4, hold: 1.5, after: ['water', 'trim'], thing: 'pot', shows: 'beans' },
        { id: 'drain', do: 'Drain the beans', how: 'Butter, salt, back in the hot pot.', hands: 1, hold: 7, after: ['beans'], thing: 'pot' },
        { id: 'pears', do: 'Pears in', how: 'The oven is theirs now.', hands: 0.6, then: 28, hold: 25, after: ['rest', 'halve'], thing: 'pears', shows: 'baked' },
        { id: 'out', do: 'Pears out', how: 'Five minutes before anybody gets one.', hands: 0.6, after: ['pears'], late: 32, thing: 'pears' },
    ],
};
