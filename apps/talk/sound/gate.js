// Telling a voice from the room, and how much that voice needs turning up.
// Both listen to nothing but the loudness of short pieces (10 ms) of sound.

const dB = (level) => 20 * Math.log10(Math.max(level, 1e-6));
const HOLD = 350;            // ms the way stays open after the last loud piece
const QUIETEST = -58;        // below this it is never a voice
const ABOVE_ROOM = 9;        // dB a voice is above the room

export class Gate {
    constructor() {
        this.room = -60;     // the loudness of the room without a voice
        this.until = 0;
        this.open = false;
    }

    /**
     * @param {number} rms of the piece, 0..1
     * @param {number} now ms
     * @returns {boolean} whether there is a voice
     */
    push(rms, now) {
        const level = dB(rms);
        // The room is followed down at once and up slowly: about 3 dB a second.
        this.room = level < this.room ? this.room + (level - this.room) * 0.2 : Math.min(level, this.room + 0.03);
        if (level > Math.max(QUIETEST, this.room + ABOVE_ROOM)) this.until = now + HOLD;
        this.open = now < this.until;
        return this.open;
    }
}

const GOOD = -23;            // dB, a voice at a comfortable loudness
const LEAST = 0.5, MOST = 6;
const STEP = 1.5;            // dB; smaller changes are not worth telling

/** What a voice should be multiplied by, learnt slowly while somebody speaks. */
export class Loudness {
    constructor() {
        this.energy = 0;
        this.weight = 0;
        this.told = 1;
    }

    /** @returns {number|null} a new gain when it has changed enough to tell */
    push(rms, voice) {
        if (!voice || rms < 0.0015) return null;
        this.energy += (rms * rms - this.energy) * Math.max(0.002, 1 / (this.weight + 1));
        this.weight++;
        if (this.weight < 100 || this.weight % 100) return null;   // once a second of speech
        const gain = Math.min(MOST, Math.max(LEAST, 10 ** ((GOOD - dB(Math.sqrt(this.energy))) / 20)));
        if (Math.abs(dB(gain) - dB(this.told)) < STEP) return null;
        this.told = gain;
        return gain;
    }
}

/** A loudness as the length of a bar, 0..1: what is half as loud is about a third shorter. */
export function barLength(rms) {
    return Math.min(1, Math.max(0, (dB(rms) + 60) / 50));
}
