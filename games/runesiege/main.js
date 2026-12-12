// main.js — RuneSiege entry point.
import { bootScene } from '/lib/arcade/scene3d.js';
import { exposeHooks } from '/lib/arcade/hooks.js';
import { game, getRuneSiegeHooks } from '/app/game.js';
import * as parts from '/app/parts.js';
import * as compiler from '/app/compiler.js';

const shell = bootScene(game, { width: 1360, height: 840 });
exposeHooks(game.id, shell, Object.assign({ parts, compiler }, getRuneSiegeHooks()));
