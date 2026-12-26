// Finding the Way — bro.ai.game's navigation in two places. Building: the
// navmesh, grid, links, obstacles, crowd and steering on one multi-storey
// level (lab.js, hud.js). Yard: a tiled navmesh carved at runtime by a gate,
// a barricade and a bridge, with routes over ladder, jump and lift
// (yard/lab.js, yard/hud.js), started the first time it is shown. Both labs
// are importable by tests; this only boots them and wires the switch.
import { boot } from "/lib/kit/app.js";
import { tabs } from "/lib/kit/ui.js";
import { menu } from "/lib/kit/float.js";
import { startLab } from "/app/lab.js";
import { wireHud, showing } from "/app/hud.js";
import { startLab as startYard } from "/app/yard/lab.js";
import { wireHud as wireYardHud, showing as yardShowing } from "/app/yard/hud.js";

boot();
startLab(document.getElementById('stage'));
wireHud();

let yardStarted = false;
const places = tabs('#scenarios', {
    onChange(name) {
        if (name !== 'yard' || yardStarted) return;
        yardStarted = true;
        startYard(document.getElementById('yardStage'));
        wireYardHud();
    },
});
document.getElementById('btn-show').addEventListener('click', (e) => menu(e.currentTarget, places.current === 'yard' ? yardShowing() : showing()));
