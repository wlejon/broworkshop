// Headless integration tests for Desktop HUD (click-through transparent hit-region lab)
import { test, check, frames, clickOn, shot, done } from "/lib/kit/test.js";

frames(15);

test('boots with the mock desktop off, so a real desktop shows through', () => {
    const hud = window.__DESKTOP_HUD;
    check(hud.getState().simDesktop === false, 'Sim Desktop starts OFF');
    // Headless has no desktop behind the window: the rest of this test drives the mock.
    hud.setSimDesktop(true);
    frames(3);
    check(hud.getState().simDesktop === true, 'Sim Desktop turned ON for the headless run');
});

test('boots transparent HUD with clean bro.eye.audit() and valid hit-region split', () => {
    const hud = window.__DESKTOP_HUD;
    check(hud && typeof hud.getState === 'function', '__DESKTOP_HUD API exposed');
    const st = hud.getState();
    check(bro.window.transparent === true, 'transparent window enabled via bro.json');
    check(st.islands.length === 3, '3 glass companion islands present');
    check(st.coverage.capturedPct > 5 && st.coverage.capturedPct < 60,
        'captured coverage in sane HUD range: ' + st.coverage.capturedPct + '%');
    check(st.coverage.passThroughPct > 40,
        'majority of viewport is OS pass-through: ' + st.coverage.passThroughPct + '%');

    const rep = bro.eye.audit();
    check(rep.ok === true, 'Desktop HUD passes bro.eye.audit(): ' + JSON.stringify(rep.issues));
    shot('initial-corners');
});

test('takesPointerAt() and inputRegion() accurately separate islands from pass-through void', () => {
    const hud = window.__DESKTOP_HUD;
    const st = hud.getState();
    const pulse = st.islands.find((i) => i.id === 'pulse-island');
    check(pulse && pulse.width > 100 && pulse.height > 100, 'pulse island laid out');

    // Inside pulse island -> captured by engine hit-test
    const inX = Math.round(pulse.x + pulse.width / 2);
    const inY = Math.round(pulse.y + pulse.height / 2);
    check(takesPointerAt(inX, inY) === true, 'takesPointerAt is true inside #pulse-island');

    // Center pass-through void (over Simulated Desktop Mock IDE) -> passes through!
    check(takesPointerAt(580, 260) === false,
        'takesPointerAt is false in pass-through void even with Sim Desktop + X-Ray enabled');

    const rects = inputRegion();
    check(Array.isArray(rects) && rects.length >= 3,
        'inputRegion() returned hit rectangles for islands: ' + rects.length);
});

test('toggling bro.window.clickThrough and alwaysOnTop updates live window properties', () => {
    const hud = window.__DESKTOP_HUD;
    clickOn('#btn-click-through');
    frames(4);
    check(bro.window.clickThrough === true, 'bro.window.clickThrough toggled ON');
    check(hud.getState().clickThrough === true, 'HUD state reflects clickThrough ON');

    clickOn('#btn-always-on-top');
    frames(4);
    check(bro.window.alwaysOnTop === true, 'bro.window.alwaysOnTop toggled ON');

    // Toggle clickThrough back OFF for simulated desktop click testing
    clickOn('#btn-click-through');
    frames(4);
    check(bro.window.clickThrough === false, 'bro.window.clickThrough toggled OFF');
});

test('expanding Quick-Pod dynamically expands the live CSS hit-region footprint', () => {
    const hud = window.__DESKTOP_HUD;
    const before = hud.getState();
    const beforePod = before.islands.find((i) => i.id === 'quickpod-island');
    const probeY = Math.round(beforePod.y + beforePod.height + 60);
    const probeX = Math.round(beforePod.x + beforePod.width / 2);
    check(takesPointerAt(probeX, probeY) === false, 'below collapsed Quick-Pod is pass-through');

    clickOn('#btn-toggle-drawer');
    frames(6);
    const after = hud.getState();
    const afterPod = after.islands.find((i) => i.id === 'quickpod-island');
    check(after.quickPodExpanded === true, 'Quick-Pod drawer expanded');
    check(afterPod.height > beforePod.height + 100, 'Quick-Pod grew taller when expanded');
    check(after.coverage.capturedPct > before.coverage.capturedPct, 'captured coverage increased');
    check(takesPointerAt(probeX, probeY) === true, 'expanded drawer region now takes pointer input');
    shot('quickpod-expanded');

    // Play ambient synth chime & collapse back
    clickOn('#btn-beep');
    frames(2);
    check(hud.getState().beepsPlayed >= 1, 'AudioContext chime triggered');

    clickOn('#btn-toggle-drawer');
    frames(4);
    check(takesPointerAt(probeX, probeY) === false, 'collapsing Quick-Pod restores pass-through');
});

test('Simulated Desktop pass-through clicks drive Mock IDE tabs, Run console, OS tiles, and ticker', () => {
    const hud = window.__DESKTOP_HUD;
    const beforeClicks = hud.getState().passThroughClicks;

    // 1. Click through to Mock IDE tab #2 (overlay.js)
    const tab2 = hud.getState().mockTargets.find((t) => t.id === 'ide-tab-2');
    check(tab2, 'Mock IDE tab #2 target exposed');
    click(Math.round(tab2.x + tab2.w / 2), Math.round(tab2.y + tab2.h / 2), 0);
    frames(3);
    check(hud.getState().activeIdeTab === 2, 'pass-through click switched Mock IDE active tab to overlay.js');
    check(hud.getState().lastTicker.includes('PASS-THROUGH') && hud.getState().lastTicker.includes('overlay.js'),
        'ticker logged tab switch: ' + hud.getState().lastTicker);

    // 2. Click through to Mock IDE Run button -> increments buildRuns & appends console line
    const runBtn = hud.getState().mockTargets.find((t) => t.id === 'ide-run');
    check(runBtn, 'Mock IDE Run button target exposed');
    click(Math.round(runBtn.x + runBtn.w / 2), Math.round(runBtn.y + runBtn.h / 2), 0);
    frames(3);
    check(hud.getState().ideBuildRuns === 1, 'pass-through click triggered Mock IDE Run #1');
    check(hud.getState().ideConsoleLines.some((l) => l.includes('[build #1]')),
        'Mock IDE console logged build #1: ' + JSON.stringify(hud.getState().ideConsoleLines));

    // 3. Click through to Mock OS Terminal icon -> highlights active tile & updates ticker
    const term = hud.getState().mockTargets.find((t) => t.id === 'icon-terminal');
    check(term, 'Mock Terminal target exposed');
    click(Math.round(term.x + term.w / 2), Math.round(term.y + term.h / 2), 0);
    frames(4);
    const st = hud.getState();
    check(st.passThroughClicks === beforeClicks + 3, 'all 3 pass-through clicks counted');
    check(st.activeIconId === 'icon-terminal', 'Terminal OS icon highlighted active');
    check(st.lastMockAction && st.lastMockAction.includes('Terminal'),
        'click passed through to Mock OS Terminal icon: ' + st.lastMockAction);
    check(st.lastTicker.includes('PASS-THROUGH') && st.lastTicker.includes('Terminal'),
        'live ticker updated for OS tile: ' + st.lastTicker);
    shot('passthrough-active');

    // Cycle snap layout presets
    clickOn('#preset-strip');
    frames(5);
    check(hud.getState().layout === 'strip', 'Docked Strip layout applied');
    const stripAudit = bro.eye.audit();
    check(stripAudit.ok === true, 'Docked Strip passes bro.eye.audit(): ' + JSON.stringify(stripAudit.issues));
    shot('docked-strip');

    clickOn('#preset-pills');
    frames(5);
    check(hud.getState().layout === 'pills', 'Corner Pills layout applied');

    // Verify disabling Simulated Desktop gives true transparent alpha pixels in void
    clickOn('#btn-sim-desktop');
    clickOn('#btn-xray');
    frames(5);
    const px = getPixel(580, 260);
    check(px.a === 0, 'void pixel has alpha 0 when Sim Desktop & X-Ray are off, got a=' + px.a);
});

done('desktop-hud');
