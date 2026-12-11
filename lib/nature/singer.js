// singer.js — a worker that makes voices.js's sounds for choir.js:
// { id, voice, sr, args } -> { id, samples }.
import * as voices from "./voices.js";

self.onmessage = ({ data: { id, voice, sr, args } }) => {
    const samples = voices[voice](sr, ...args);
    postMessage({ id, samples }, [samples.buffer]);
};
