// Wears the hills anew (country.js) and writes them down as world/hills.gz.
// Run, with a GPU, when what they begin from or lib/nature/carve.bk is another:
//   bro-headless --grant files demos/valley demos/valley/tests/carve_hills.js -- world
import { carved } from "/app/country.js";
import { packHills } from "/app/world/hills.js";

const { worn } = await carved(), heights = new Float32Array(1024 * 1024);
worn.read(heights);
const bytes = await packHills(heights);
require('fs').writeFileSync(bro.resolvePath('/app/world/hills.gz'), bytes);
console.log(`hills.gz: ${bytes.length} bytes`);
process.exit(0);
