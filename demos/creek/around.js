// around.js — laying things over the creek's land (lib/nature/around.js), by
// the rules of lay.bk.
import { layOver } from "/lib/nature/around.js";
import * as land from "/app/land.js";

export const laying = await layOver(land, 'lay');
export const { landOf, eachSite, layAbout } = laying;
