// apps/data/worker.js — reads files away from the page, which stays free.
import { serveWorker } from '/lib/kit/worker-rpc.js';
import { openSource, packTable } from './sources.js';

serveWorker({ open: ({ source, options, root }) => ({ type: 'open:ok', ...packTable(openSource(source, options, { root })) }) });
