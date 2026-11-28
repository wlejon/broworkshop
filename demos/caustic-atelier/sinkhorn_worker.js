// sinkhorn_worker.js — the transport half of the exact solver off the page's thread (seconds of
// float64 Sinkhorn per target). Message { id, target: Float32Array(4096) } -> { id, height, ms }:
// the height field of the transport map (crystal, lamp centred), before traced refinement.

import { sinkhornMap, heightFromMap, REF_D } from "./transport.js";

self.onmessage = (e) => {
    const { id, target } = e.data;
    const t0 = Date.now();
    const { mapX, mapY } = sinkhornMap(target);
    const height = heightFromMap(mapX, mapY, REF_D);
    self.postMessage({ id, height, ms: Date.now() - t0 }, [height.buffer]);
};
