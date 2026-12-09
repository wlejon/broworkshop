// Headless integration tests for Agent Studio (<appview> + bro.eye closed-loop repair)
import { test, check, frames, waitFor, clickOn, shot, done } from "/lib/kit/test.js";

frames(15);

test('boots with isolated <appview> compartment and host bro.eye audit passes', () => {
    const studio = window.__AGENT_STUDIO;
    check(studio && typeof studio.getState === 'function', '__AGENT_STUDIO API exposed');
    const st = studio.getState();
    check(st.running === true, 'initial guest compartment is running');
    check(st.contentDocument === null, 'membrane sealed: contentDocument is null');
    check(st.appId === 'studio.guest.dashboard', 'guest appId matches manifest: ' + st.appId);
    check(st.pulseFrames >= 10, 'host pulse oscillator ticking (' + st.pulseFrames + ' frames)');

    const hostAudit = bro.eye.audit();
    check(hostAudit.ok === true, 'host studio passes bro.eye.audit(): ' + JSON.stringify(hostAudit.issues));
});

test('Scenario 1: detects all 3 intentional bro.eye defects in dashboard-buggy', () => {
    const studio = window.__AGENT_STUDIO;
    waitFor(() => {
        const a = studio.getState().audit;
        return a && a.slug === 'dashboard-buggy' && Array.isArray(a.issues) && a.issues.length >= 3;
    }, 'initial buggy dashboard audit', 8000);

    const a = studio.getState().audit;
    check(a.ok === false, 'buggy dashboard fails bro.eye.audit()');
    const kinds = new Set(a.issues.map((i) => i.kind));
    check(kinds.has('text-contrast'), 'detected text-contrast defect: ' + JSON.stringify([...kinds]));
    check(kinds.has('overlap'), 'detected overlap defect: ' + JSON.stringify([...kinds]));
    check(kinds.has('overflow-clip') || kinds.has('text-truncated'),
        'detected clipped CTA defect: ' + JSON.stringify([...kinds]));
    shot('dashboard-defects');
});

test('Scenario 1: closed-loop Auto-Repair patches CSS, reloads, and reaches 0 defects (AUDIT PASS)', () => {
    const studio = window.__AGENT_STUDIO;
    clickOn('#btn-auto-repair');
    waitFor(() => {
        const a = studio.getState().audit;
        return a && a.slug === 'dashboard-buggy' && a.ok === true && a.issues.length === 0;
    }, 'closed-loop auto-repair audit pass', 8000);

    const st = studio.getState();
    check(st.audit.ok === true, 'repaired guest passes bro.eye.audit()');
    check(st.audit.errorCount === 0 && st.audit.warningCount === 0,
        'zero defects remain: ' + JSON.stringify(st.audit.issues));
    check(st.audit.score === 100, 'repaired score is 100, got ' + st.audit.score);
    check(st.diffText.includes('--- a/style.css') && st.diffText.includes('-  color: #525866;'),
        'unified patch diff populated');
    check(st.statusText.includes('Closed-loop repair verified') && st.statusText.includes('100/100'),
        'status bar updated after repair: ' + st.statusText);
    const deltaCard = document.getElementById('repair-delta-card');
    check(deltaCard && deltaCard.textContent.includes('55 → 100') && deltaCard.textContent.includes('3 → 0'),
        'inline Applied CSS Patch & Before->After Delta Card rendered');
    shot('dashboard-repaired');
});

test('Scenario 2: Host-triggered Capability RPC and inline permissionrequest gate (Allow)', () => {
    const studio = window.__AGENT_STUDIO;
    clickOn('#sc-capability-notes');
    waitFor(() => String(studio.getState().appId || '').startsWith('studio.guest.notes') && studio.getState().running,
        'capability-notes loaded', 8000);

    const rpcBefore = studio.getState().rpcCount;
    clickOn('#btn-host-rpc');
    waitFor(() => studio.getState().rpcCount > rpcBefore, 'bro.app.host.notify RPC via host trigger', 5000);

    // Trigger host file read via host-side button -> intercepted by Agent Studio permissionrequest gate
    clickOn('#btn-host-perm');
    waitFor(() => studio.getState().pendingPermission !== null, 'inline permissionrequest gate', 5000);
    const perm = studio.getState().pendingPermission;
    check(perm.capability === 'files', 'intercepted files capability: ' + JSON.stringify(perm));
    shot('permission-gate');

    // Operator clicks Allow -> guest retries read and reports file-read-ok via RPC
    clickOn('#btn-perm-allow');
    waitFor(() => studio.getState().pendingPermission === null, 'permission gate closed', 5000);
    waitFor(() => studio.getState().events.some((e) => e.message.includes('file-read-ok')),
        'guest successfully read host file after Allow', 5000);
});

test('Scenario 3: Host-triggered Fiber burst yields slices, contains apperror, and stop/start works', () => {
    const studio = window.__AGENT_STUDIO;
    clickOn('#sc-fiber-stress');
    waitFor(() => studio.getState().appId === 'studio.guest.stress' && studio.getState().running,
        'fiber-stress loaded', 8000);

    const pulseBefore = studio.getState().pulseFrames;
    clickOn('#btn-host-burst');
    waitFor(() => studio.getState().events.some((e) => e.message.includes('stress-done')),
        'heavy compute completed across fiber slices', 15000);
    check(studio.getState().pulseFrames > pulseBefore, 'host pulse oscillator kept advancing during heavy compute');

    const errBefore = studio.getState().appErrorCount;
    clickOn('#btn-host-error');
    waitFor(() => studio.getState().appErrorCount > errBefore, 'apperror contained', 5000);
    check(studio.getState().running === true, 'guest stays alive after uncaught apperror');

    clickOn('#btn-stop');
    frames(4);
    check(studio.getState().running === false, 'Stop button halted guest compartment');

    clickOn('#btn-start');
    waitFor(() => studio.getState().running === true, 'Start button resumed guest compartment', 5000);
});

done('agent-studio');
