// where.js — where things stand along the line (z, m).
import { laneAt } from "/app/land.js";

export const CROSSING = { z: laneAt(0) };
/** The signals: the north one faces cars that come down from the north, the south one those that come up from the south. */
export const SIGNALS = { north: -42, south: 38 };
