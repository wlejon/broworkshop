// What we hear: every person's sound through a volume of its own, into the
// output. A person who is quiet by nature is turned up by what their own
// machine says their voice needs.

export class Listen {
    /** @param {function(string): number} volumeOf the volume a person was last given */
    constructor(volumeOf = () => 1) {
        this.volumeOf = volumeOf;
        this.context = new AudioContext();
        this.people = new Map();   // id -> { track, stream, source, gain, volume, need }
        this.deaf = false;
    }

    of(id) {
        let one = this.people.get(id);
        if (!one) {
            one = { track: null, stream: null, source: null, volume: this.volumeOf(id), need: 1, gain: this.context.createGain() };
            one.gain.connect(this.context.destination);
            this.people.set(id, one);
            this.apply(one);
        }
        return one;
    }

    /** Hear this track as that person, or nothing with null. */
    hear(id, track) {
        const one = this.of(id);
        if (one.track === track) return;
        if (one.source) one.source.disconnect();
        one.track = track;
        one.stream = track ? new MediaStream([track]) : null;
        one.source = track ? this.context.createMediaStreamSource(one.stream) : null;
        if (one.source) one.source.connect(one.gain);
    }

    apply(one) { one.gain.gain.value = this.deaf ? 0 : one.volume * one.need; }

    /** @param {number} volume 0..2, what the listener chose */
    setVolume(id, volume) {
        const one = this.of(id);
        one.volume = volume;
        this.apply(one);
    }

    setNeed(id, need) {
        const one = this.of(id);
        if (one.need === need) return;
        one.need = need;
        this.apply(one);
    }

    setDeaf(deaf) {
        this.deaf = deaf;
        for (const one of this.people.values()) this.apply(one);
    }

    forget(id) {
        const one = this.people.get(id);
        if (!one) return;
        this.hear(id, null);
        one.gain.disconnect();
        this.people.delete(id);
    }
}
