// sings.js — what a worker of choir.js's does: { id, voice, sr, args } ->
// { id, samples }, in the voices of voices.js and waters.js and the `own` ones
// it is given. A place with voices of its own has a worker that is
//   import { sings } from "/lib/nature/sings.js";
//   import * as own from "./voices.js";
//   sings(own);
import * as voices from "./voices.js";
import * as waters from "./waters.js";

export function sings(own = {}) {
    self.onmessage = ({ data: { id, voice, sr, args } }) => {
        const samples = (own[voice] ?? waters[voice] ?? voices[voice])(sr, ...args);
        postMessage({ id, samples }, [samples.buffer]);
    };
}
