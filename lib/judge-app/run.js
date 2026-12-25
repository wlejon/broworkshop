// run.js — judges whatever app it is run in, with no states of its own.
//
// Run: bro-headless <app> lib/judge-app/run.js
import { judgeApp, report } from '/lib/judge-app/index.js';

report(await judgeApp());
