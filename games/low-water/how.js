// how.js — the page behind the question mark: every sign of the game once, each with what it means in a few words.
import { signs } from './signs.js';
const LEFT = [['{3▲}{3●}{3■}', 'one number, different colours'], ['{1▲}{2▲}{3▲}', 'a row in one colour'], ['17 / 27', 'stands / needed'], ['−◍', 'broken: lamps go out'], ['▲ ✕', 'this colour does not count here'], ['{1▲}{2▲}{3▲} ½', 'rows count half here'], ['again', 'the sea comes back against what stood'], ['×2', 'sea twice as high, score too'], ['clamp', 'the set loses no piece to the wave']];
const RIGHT = [['[Space]', 'take; stay on a chest to open it'], ['yellow line', 'the next wave comes this far'], ['red ring', 'heron: stand still while it looks'], ['string', 'a lure: leave it'], ['post  +1', 'touch it when it burns, bring 3 pieces'], ['[Shift]', 'Runner: dash'], ['', 'Hauler: throw the load home'], ['', 'Whistler: herons look at you'], ['', 'Planker: a bridge over water']];
export function drawHow(canvas) {
    const x = canvas.getContext('2d'); x.clearRect(0, 0, canvas.width, canvas.height);
    [LEFT, RIGHT].forEach((list, side) => list.forEach(([sign, means], i) => { const a = side * 660, b = 40 + i * 80; if (sign) signs(x, sign, a + 170, b, 30, '#ffd166', 'right'); signs(x, means, a + 200, b, 23, '#eef3f5', 'left'); }));
}
