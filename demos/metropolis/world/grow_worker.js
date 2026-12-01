// The city grown off the main thread (lib/city/city_worker.js), for the seed the page asks.
import { makeSite } from "./site.js";
import { serveGrow } from "/lib/city/city_worker.js";
serveGrow((p) => makeSite(p.seed));
