// One key that turns the microphone on and off from any window. Tapped, it
// switches. Held, it is on only while held: the system reports a held key as
// the same key again and again and never says when it is let go, so the key
// counts as held while those reports keep coming, and as let go when they stop.

const FIRST_REPEAT = 1100;   // ms until a held key is reported again, at the slowest setting
const STOPPED = 250;         // ms without a report: it was let go

export class TalkKey {
    /** @param {function(): boolean} isOn @param {function(boolean)} set */
    constructor(isOn, set) {
        Object.assign(this, { isOn, set });
        this.last = -Infinity;
        this.did = '';       // what the last press did: 'on' or 'off'
        this.timer = 0;
    }

    pressed(now = Date.now()) {
        const again = now - this.last < FIRST_REPEAT;
        this.last = now;
        if (this.timer) {                       // held, and still so
            clearTimeout(this.timer);
            this.hold();
        } else if (again && this.did === 'on') {
            this.hold();
        } else if (again && this.did === 'off') {
            // The press that switched it off, still held.
        } else {
            this.did = this.isOn() ? 'off' : 'on';
            this.set(this.did === 'on');
        }
    }

    hold() {
        this.timer = setTimeout(() => {
            this.timer = 0;
            this.did = '';
            this.last = -Infinity;
            this.set(false);
        }, STOPPED);
    }
}
