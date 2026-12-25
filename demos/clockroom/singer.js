// singer.js — the worker the room's sounds are made by (lib/nature's sings.js).
import { sings } from "/lib/nature/sings.js";
import * as own from "./voices.js";
import * as movement from "/lib/clockwork/sounds.js";

sings({ ...own, ...movement });
