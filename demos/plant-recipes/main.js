// Grow a Plant entry: boot the kit and mount the page. Everything else is
// in lab.js, which tests import.
import { boot } from "/lib/kit/app.js";
import { mountPanel } from "/app/lab.js";

const app = boot();
mountPanel((text, kind) => app.status.set(text, kind));
