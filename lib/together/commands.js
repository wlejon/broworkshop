// commands.js — "do this" inside the one int32 a player has per frame in a game
// played over timeline.createMatch.
//
// An input that is missing is guessed to be the last one again, and one that
// comes too late is dropped. So each word of a command carries a number, the game
// counts the words it has taken in its state, and the sender always sends the word
// after that count. A repeated word is then taken once, and a lost one is sent
// again by itself, because the state it was taken in is gone too.
//
// The int32: bits 0-9 held keys (may be guessed freely), 10-25 two bytes of the
// command, 26-31 the word's number, 1-63, or 0 for no word.

const HELD = 10, CYCLE = 63;
export const HELD_MASK = (1 << HELD) - 1;
const numberFor = (count) => count % CYCLE + 1;

/** What a game keeps for each player in its state. Plain data. */
export const inbox = () => ({ count: 0, need: 0, bytes: [] });

/**
 * In tick(): one player's input. Gives the held keys, and the command when its
 * last word has come.
 * @param {{ count: number, need: number, bytes: number[] }} box from inbox(), in the state
 * @param {number} input
 * @returns {{ held: number, command: number[]|null }}
 */
export function take(box, input) {
    const held = input & HELD_MASK, word = input >>> 26;
    if (!word || word !== numberFor(box.count)) return { held, command: null };
    box.count++;
    const a = input >>> HELD & 255, b = input >>> HELD + 8 & 255;
    if (!box.need) { box.need = a; box.bytes = [b]; } else box.bytes.push(a, b);
    if (box.bytes.length < box.need) return { held, command: null };
    const command = box.bytes.slice(0, box.need);
    box.need = 0;
    box.bytes = [];
    return { held, command };
}

/** At the player's own computer; not part of the state. */
export class Outbox {
    /** @param {number} count the player's box.count in the state when they take their seat */
    constructor(count = 0) { this.first = count; this.words = []; }

    /** @param {number[]} bytes 1 to 255 numbers of 0-255 */
    send(bytes) {
        if (!bytes.length || bytes.length > 255) throw new RangeError('a command has 1 to 255 bytes');
        this.words.push(bytes.length | bytes[0] << 8);
        for (let i = 1; i < bytes.length; i += 2) this.words.push(bytes[i] | (bytes[i + 1] || 0) << 8);
    }

    /**
     * The input for the next frame.
     * @param {{ count: number }} box this player's, in the state as it is now
     * @param {number} [held]
     */
    input(box, held = 0) {
        const word = this.words[box.count - this.first];
        // Words long taken cannot be asked for again: a game goes back 128 frames at the most.
        if (box.count - this.first > 1024) { this.words.splice(0, 512); this.first += 512; }
        return (held & HELD_MASK) | (word === undefined ? 0 : word << HELD | numberFor(box.count) << 26);
    }

    /** Whether everything sent has been taken, in this state. */
    done(box) { return box.count - this.first >= this.words.length; }
}

/** A plan of table.js as bytes: for each set how many, then its pieces. */
export const planToBytes = (plan) => plan.filter((s) => s.length).flatMap((s) => [s.length, ...s]);
/** And back; null when the bytes make no sense. */
export function planFromBytes(bytes) {
    const plan = [];
    for (let i = 0; i < bytes.length; i += bytes[i] + 1) {
        if (!bytes[i] || i + bytes[i] >= bytes.length) return null;
        plan.push(bytes.slice(i + 1, i + 1 + bytes[i]));
    }
    return plan;
}

/** A plan of landAt() as bytes: for each set its place and how many, then its pieces. */
export const spotsToBytes = (plan) => plan.flatMap((s) => [s.place, s.ids.length, ...s.ids]);
/** And back; null when the bytes make no sense. */
export function spotsFromBytes(bytes) {
    const plan = [];
    for (let i = 0; i < bytes.length; i += bytes[i + 1] + 2) {
        if (!(i + 1 + bytes[i + 1] < bytes.length)) return null;
        plan.push({ place: bytes[i], ids: bytes.slice(i + 2, i + 2 + bytes[i + 1]) });
    }
    return plan;
}
