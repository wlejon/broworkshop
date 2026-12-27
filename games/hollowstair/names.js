// names.js — the keepers' names, one for each of the hundred floors.
const FIRST = ['Dorrun', 'Veshka', 'Ombry', 'Tallow', 'Quern', 'Isk', 'Marrowin', 'Fennel', 'Cadge', 'Hesper', 'Ullage', 'Bryn', 'Sorrow', 'Nettle', 'Pell', 'Anvil', 'Lathe', 'Wend', 'Gorse', 'Thrum'];
const LAST = ['of the Step', 'the Patient', 'Under-Lintel', 'the Crowded', 'Nine-Knuckle', 'the Unlit', 'of Wet Stone', 'the Listening', 'Half-Awake', 'the Weigher'];
const GREAT = ['The Doorward', 'The Twice-Seen', 'The Closed Hand', 'The Long Hunger', 'The Hive in the Wall', 'The Two-Faced Tide', 'The Hollow Bell-Maker', 'The Scales', 'The Last But One', 'The Stair Itself'];
export const nameOf = (floor) => (floor % 10 ? FIRST[(floor * 7) % 20] + ' ' + LAST[Math.floor(floor * 3 / 7 + floor) % 10] : GREAT[floor / 10 - 1]);
