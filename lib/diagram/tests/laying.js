// The Worker of test_diagram_laid.js: lays out what it is sent and gives it back laid out.

import { serveWorker } from '/lib/kit/worker-rpc.js';
import { diagram } from '/lib/diagram/index.js';

serveWorker({ lay({ spec, options }) { return { type: 'laid', it: diagram(spec, options).laid() }; } });
