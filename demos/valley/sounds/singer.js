// singer.js — the worker the valley's sounds are made by (lib/nature's sings.js).
import { sings } from "/lib/nature/sings.js";
import * as engines from "./engines.js";
import * as knocks from "./knocks.js";
import * as spells from "./spells.js";
import * as tunes from "./tunes.js";

sings({ ...tunes, ...engines, ...spells, ...knocks });
