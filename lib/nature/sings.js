// sings.js — what a worker of choir.js's does: { id, voice, sr, args } ->
// { id, samples }, in voices.js's voices and the `own` ones it is given. A
// place with voices of its own has a worker that is
//   import { sings } from "/lib/nature/sings.js";
//   import * as own from "./voices.js";
//   sings(own);
import * as voices from "./voices.js";

export function sings(own = {}) {
    self.onmessage = ({ data: { id, voice, sr, args } }) => {
        const samples = (own[voice] ?? voices[voice])(sr, ...args);
        postMessage({ id, samples }, [samples.buffer]);
    };
}
