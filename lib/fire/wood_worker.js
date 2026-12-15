// wood_worker.js — Dedicated Web Worker for off-main-thread wood thermal,
// pyrolysis, and radiative ember-exchange simulation.
import { stepWoodBatch, SEG_OUT_STRIDE } from "./wood_sim.js";

let outBuf = new Float32Array(0);

self.onmessage = (e) => {
    const { id, dt, segCount, segIn, segGas, fireCount, fireIn, wind } = e.data;
    const need = segCount * SEG_OUT_STRIDE;
    if (outBuf.length < need) outBuf = new Float32Array(Math.max(need, 256 * SEG_OUT_STRIDE));
    stepWoodBatch(dt, segCount, segIn, segGas, fireCount, fireIn, outBuf, wind);
    // Send tight slice back (structured clone / transfer of compact buffer)
    const reply = outBuf.slice(0, need);
    self.postMessage({ id, segCount, segOut: reply }, [reply.buffer]);
};
