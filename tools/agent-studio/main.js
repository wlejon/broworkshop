// Agent Studio — Self-Seeing <appview> + bro.eye Live Agent Workbench
import { boot, ids, fpsMeter, frameLoop } from "/lib/kit/index.js";
import { SCENARIOS, GUEST_TEMPLATES, DASHBOARD_FIXED_CSS, buildUnifiedDiff } from "./guests.js";

const fs = require('fs');

const app = boot();
const el = ids(
    'guestView', 'overlay-canvas', 'host-pulse-canvas', 'host-fps',
    'guest-title', 'comp-state', 'slice-pill', 'btn-toggle-overlay', 'btn-run-audit',
    'btn-reload', 'btn-stop', 'btn-start', 'btn-clear-events',
    'perm-gate', 'perm-gate-title', 'perm-gate-desc', 'btn-perm-allow', 'btn-perm-deny',
    'event-list', 'score-box', 'score-num', 'audit-verdict', 'audit-counts',
    'btn-auto-repair', 'btn-reset-guest', 'meta-appid', 'meta-doc', 'meta-perms', 'meta-eye',
    'host-actions-notes', 'btn-host-rpc', 'btn-host-perm',
    'host-actions-stress', 'btn-host-burst', 'btn-host-error',
    'defect-list', 'code-editor', 'btn-save-reload', 'diff-view', 'diff-title',
    'pane-audit', 'pane-code', 'pane-diff', 'foot-root', 'foot-rpc', 'foot-errors'
);

const cacheBase = String(bro.app.cacheDir).replace(/\\/g, '/');
const guestsRoot = cacheBase + '/agent-studio-guests';
const probeFilePath = cacheBase + '/agent-studio-host-secret.txt';

const state = {
    activeSlug: 'dashboard-buggy',
    activeFile: 'style.css',
    activeTab: 'audit',
    overlayVisible: true,
    selectedIssueIdx: -1,
    audit: null,
    pendingPermEvent: null,
    pendingPermDetail: null,
    rpcCount: 0,
    appErrorCount: 0,
    unresponsiveCount: 0,
    terminatedCount: 0,
    lastTerminated: null,
    diffText: '',
    events: [],
    pulseFrames: 0,
    hostFps: 60,
    pulsePhase: 0,
    pulseHistory: new Float32Array(56),
    beforeRepairFrame: null,
    repairInFlight: false,
    preRepairScore: null,
    preRepairIssues: null,
    lastRepairSummary: null,
    lastEyeMeasure: null,
    lastEyeCompare: null,
};

// --- Filesystem materialization inside bro.app.cacheDir (zero 'files' grant needed) ---

let notesSessionId = Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e6).toString(36);

function guestDir(slug) {
    if (slug === 'capability-notes') {
        return guestsRoot + '/capability-notes-' + notesSessionId;
    }
    return guestsRoot + '/' + slug;
}

function cleanupOldNotesDirs() {
    try {
        for (const name of fs.readdirSync(guestsRoot)) {
            if (name.startsWith('capability-notes-') && name !== 'capability-notes-' + notesSessionId) {
                fs.rmSync(guestsRoot + '/' + name, { recursive: true, force: true });
            }
        }
    } catch (_) {}
}

function materializeGuest(slug) {
    if (slug === 'capability-notes') {
        notesSessionId = Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e6).toString(36);
        cleanupOldNotesDirs();
    }
    const dir = guestDir(slug);
    fs.mkdirSync(dir, { recursive: true });
    const files = GUEST_TEMPLATES[slug];
    for (const [name, content] of Object.entries(files)) {
        fs.writeFileSync(dir + '/' + name, content, 'utf8');
    }
}

function materializeAllGuests() {
    fs.mkdirSync(guestsRoot, { recursive: true });
    for (const sc of SCENARIOS) {
        materializeGuest(sc.slug);
    }
    fs.writeFileSync(
        probeFilePath,
        'AGENT-STUDIO-HOST-SECRET: verified cross-compartment capability grant.\n',
        'utf8'
    );
}

function readGuestFile(slug, filename) {
    try {
        return fs.readFileSync(guestDir(slug) + '/' + filename, 'utf8');
    } catch (_) {
        return '';
    }
}

function writeGuestFile(slug, filename, content) {
    fs.writeFileSync(guestDir(slug) + '/' + filename, content, 'utf8');
}

// --- Event Stream ---

function pad2(n) { return n < 10 ? '0' + n : String(n); }

function pushEvent(kind, tag, message) {
    const d = new Date();
    const ts = pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
    const entry = { ts, kind, tag, message };
    state.events.push(entry);
    if (state.events.length > 80) state.events.shift();

    const row = document.createElement('div');
    row.className = 'event-row';
    const tsSpan = document.createElement('span');
    tsSpan.className = 'event-ts';
    tsSpan.textContent = ts;
    const tagSpan = document.createElement('span');
    tagSpan.className = 'event-tag ' + kind;
    tagSpan.textContent = tag;
    const msgSpan = document.createElement('span');
    msgSpan.className = 'event-msg';
    msgSpan.textContent = message;
    row.append(tsSpan, tagSpan, msgSpan);
    // Newest-first at top prevents fractional bottom-scroll clipping on the first visible line
    el.eventList.prepend(row);
    while (el.eventList.children.length > 60) {
        el.eventList.removeChild(el.eventList.lastElementChild);
    }
    el.eventList.scrollTop = 0;
}

// --- Visual Defect Overlay Canvas ---

function drawDefectOverlay() {
    const canvas = el.overlayCanvas;
    const w = canvas.clientWidth | 0;
    const h = canvas.clientHeight | 0;
    if (w <= 0 || h <= 0) return;
    if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, w, h);

    if (!state.overlayVisible || !state.audit || !state.audit.issues || state.audit.issues.length === 0) {
        return;
    }
    const vp = state.audit.viewport || { width: w, height: h };
    const sx = vp.width > 0 ? w / vp.width : 1;
    const sy = vp.height > 0 ? h / vp.height : 1;

    const placedPills = [];
    const rectsOverlap = (a, b) =>
        a.x < b.x + b.w + 4 && a.x + a.w + 4 > b.x &&
        a.y < b.y + b.h + 4 && a.y + a.h + 4 > b.y;

    ctx.font = 'bold 11px ui-monospace, Menlo, Consolas, monospace';
    state.audit.issues.forEach((issue, idx) => {
        if (!issue.rect) return;
        const x = Math.round(issue.rect.x * sx);
        const y = Math.round(issue.rect.y * sy);
        const rw = Math.max(8, Math.round(issue.rect.width * sx));
        const rh = Math.max(8, Math.round(issue.rect.height * sy));
        const isSel = idx === state.selectedIssueIdx;
        const isWarn = issue.severity === 'warning';
        const stroke = isSel ? '#60a5fa' : (isWarn ? '#f59e0b' : '#ef4444');
        const fill = isSel ? 'rgba(59, 130, 246, 0.22)' : (isWarn ? 'rgba(245, 158, 11, 0.16)' : 'rgba(239, 68, 68, 0.18)');

        ctx.fillStyle = fill;
        ctx.fillRect(x, y, rw, rh);
        ctx.lineWidth = isSel ? 3 : 2;
        ctx.strokeStyle = stroke;
        ctx.strokeRect(x + 0.5, y + 0.5, rw - 1, rh - 1);

        const label = '#' + (idx + 1) + ' ' + issue.kind;
        const tw = Math.ceil(ctx.measureText(label).width) + 12;
        const th = 18;
        const clampX = (px) => Math.max(4, Math.min(w - tw - 4, px));
        const clampY = (py) => Math.max(4, Math.min(h - th - 4, py));

        // Prefer bottom-right for wide elements (e.g. KPI subtext) so hero numbers above stay clear;
        // prefer top-right / top-left for compact badges & clipped CTAs.
        const candidates = rw > 220
            ? [
                { x: clampX(x + rw - tw), y: clampY(y + rh + 4) },
                { x: clampX(x),           y: clampY(y + rh + 4) },
                { x: clampX(x + rw - tw), y: clampY(y - th - 4) },
                { x: clampX(x),           y: clampY(y - th - 4) },
            ]
            : [
                { x: clampX(x + rw - tw), y: clampY(y - th - 4) },
                { x: clampX(x),           y: clampY(y - th - 4) },
                { x: clampX(x + rw + 6),  y: clampY(y) },
                { x: clampX(x + rw - tw), y: clampY(y + rh + 4) },
            ];

        let chosen = candidates[0];
        for (const cand of candidates) {
            const box = { x: cand.x, y: cand.y, w: tw, h: th };
            if (!placedPills.some((p) => rectsOverlap(p, box))) {
                chosen = cand;
                break;
            }
        }
        placedPills.push({ x: chosen.x, y: chosen.y, w: tw, h: th });

        ctx.fillStyle = isSel ? '#1d4ed8' : (isWarn ? '#92400e' : '#991b1b');
        ctx.fillRect(chosen.x, chosen.y, tw, th);
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1;
        ctx.strokeRect(chosen.x + 0.5, chosen.y + 0.5, tw - 1, th - 1);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(label, chosen.x + 6, chosen.y + 13);
    });
}

// --- Host 60 FPS Pulse Oscillator Canvas ---

const fps = fpsMeter();

function drawHostPulse(dt) {
    state.pulseFrames++;
    state.pulsePhase += Math.max(0.01, dt) * 7.5;
    const rawFps = fps.tick();
    if (rawFps > 0 && isFinite(rawFps)) {
        state.hostFps = Math.round(rawFps);
        el.hostFps.textContent = state.hostFps + ' FPS';
    }

    const hist = state.pulseHistory;
    for (let i = 0; i < hist.length - 1; i++) hist[i] = hist[i + 1];
    hist[hist.length - 1] = Math.sin(state.pulsePhase) * 0.72 + Math.sin(state.pulsePhase * 2.3) * 0.24;

    const canvas = el.hostPulseCanvas;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.strokeStyle = '#1b2b44';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    const len = hist.length;
    if (len < 2) return;
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    for (let i = 0; i < len; i++) {
        const px = (i / (len - 1)) * w;
        const py = h / 2 - hist[i] * (h * 0.36);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
    }
    ctx.stroke();
}

// --- Audit & Inspector Rendering ---

function renderDiff(filename, beforeText, afterText) {
    const diff = buildUnifiedDiff(filename, beforeText, afterText);
    state.diffText = diff.lines.map((l) => l.text).join('\n');
    el.diffTitle.textContent = 'Unified Patch Diff (' + filename + ' · ' + diff.changes + ' changed lines)';
    const box = el.diffView;
    box.innerHTML = '';
    for (const line of diff.lines) {
        const div = document.createElement('div');
        div.className = 'diff-line diff-' + line.type;
        div.textContent = line.text;
        box.appendChild(div);
    }
}

function renderAuditResult(rep) {
    state.audit = rep;
    state.selectedIssueIdx = -1;

    const scoreBox = el.scoreBox;
    scoreBox.classList.remove('pass', 'fail');
    if (!rep) {
        el.scoreNum.textContent = '--';
        el.auditVerdict.textContent = 'Waiting for guest bro.eye.audit()';
        el.auditCounts.textContent = '0 errors · 0 warnings · 0 elements';
        el.defectList.innerHTML = '';
        drawDefectOverlay();
        return;
    }

    const score = Math.round(rep.score != null ? rep.score : 0);
    el.scoreNum.textContent = String(score);
    scoreBox.classList.add(rep.ok ? 'pass' : 'fail');
    el.auditVerdict.textContent = rep.ok
        ? 'AUDIT PASS — Zero Visual Defects'
        : 'AUDIT FAILED — ' + rep.issues.length + ' Defect(s) Detected';
    el.auditCounts.textContent =
        rep.errorCount + ' error(s) · ' + rep.warningCount + ' warning(s) · ' +
        (rep.checkedElements || 0) + ' elements checked';

    const list = el.defectList;
    list.innerHTML = '';
    if (!rep.issues || rep.issues.length === 0) {
        const passBox = document.createElement('div');
        passBox.className = 'audit-empty';
        passBox.textContent = 'AUDIT PASS: verified contrast, overlap, clipping, and hit targets inside the isolated <appview> compartment with 0 remaining defects.';
        list.appendChild(passBox);

        if (state.lastRepairSummary && state.activeSlug === 'dashboard-buggy') {
            const s = state.lastRepairSummary;
            const deltaCard = document.createElement('div');
            deltaCard.className = 'repair-delta-card';
            deltaCard.id = 'repair-delta-card';

            const head = document.createElement('div');
            head.className = 'delta-head';
            const headTitle = document.createElement('span');
            headTitle.textContent = 'Applied CSS Patch & Before→After Delta';
            const openBtn = document.createElement('button');
            openBtn.className = 'bezel-btn';
            openBtn.textContent = 'Full Diff';
            openBtn.addEventListener('click', () => setTab('diff'));
            head.append(headTitle, openBtn);

            const grid = document.createElement('div');
            grid.className = 'delta-grid';
            const metrics = [
                ['Audit Score', s.beforeScore + ' → ' + s.afterScore + ' (+' + (s.afterScore - s.beforeScore) + ')'],
                ['Findings', s.beforeIssues + ' → 0 resolved'],
                ['Visual SSIM', s.ssim != null ? s.ssim.toFixed(4) : 'verified'],
                ['Oklab ΔE', s.deltaE != null ? s.deltaE.toFixed(2) : '0.00'],
            ];
            for (const [label, val] of metrics) {
                const m = document.createElement('div');
                m.className = 'delta-metric';
                const sp = document.createElement('span');
                sp.textContent = label;
                const b = document.createElement('b');
                b.textContent = val;
                m.append(sp, b);
                grid.appendChild(m);
            }

            const diffSnippet = document.createElement('div');
            diffSnippet.className = 'inline-diff';
            const snippetLines = [
                { cls: 'diff-hdr', text: '@@ style.css — 3 closed-loop repairs @@' },
                { cls: 'diff-del', text: '- #live-badge { position: absolute; left: 34px; }' },
                { cls: 'diff-add', text: '+ #live-badge { position: static; background: #14532d; }' },
                { cls: 'diff-del', text: '- #metric-sub { color: #525866; } /* 1.85:1 */' },
                { cls: 'diff-add', text: '+ #metric-sub { color: #d8e1ee; } /* >9:1 AAA */' },
                { cls: 'diff-del', text: '- #cta-wrap   { width: 96px; overflow: hidden; }' },
                { cls: 'diff-add', text: '+ #cta-wrap   { width: auto; overflow: visible; }' },
            ];
            for (const sl of snippetLines) {
                const d = document.createElement('div');
                d.className = 'diff-line ' + sl.cls;
                d.textContent = sl.text;
                diffSnippet.appendChild(d);
            }

            deltaCard.append(head, grid, diffSnippet);
            list.appendChild(deltaCard);
        } else {
            const infoCard = document.createElement('div');
            infoCard.className = 'repair-delta-card';
            const head = document.createElement('div');
            head.className = 'delta-head';
            head.textContent = 'Compartment Inspection Summary';
            const grid = document.createElement('div');
            grid.className = 'delta-grid';
            const m = state.lastEyeMeasure;
            const rows = [
                ['Elements Checked', String(rep.checkedElements || 0)],
                ['Text Leaves', String(rep.checkedTextNodes || 0)],
                ['Oklab Luma', m ? String(m.lumaMean) : '--'],
                ['Sharpness', m ? String(m.sharpness) : '--'],
            ];
            for (const [label, val] of rows) {
                const box = document.createElement('div');
                box.className = 'delta-metric';
                const sp = document.createElement('span'); sp.textContent = label;
                const b = document.createElement('b'); b.textContent = val;
                box.append(sp, b);
                grid.appendChild(box);
            }
            infoCard.append(head, grid);
            list.appendChild(infoCard);
        }
    } else {
        rep.issues.forEach((issue, idx) => {
            const card = document.createElement('div');
            card.className = 'defect-card' + (issue.severity === 'warning' ? ' warning' : '');
            card.dataset.idx = String(idx);

            const top = document.createElement('div');
            top.className = 'defect-top';
            const kindEl = document.createElement('span');
            kindEl.className = 'defect-kind';
            kindEl.textContent = '#' + (idx + 1) + ' ' + issue.kind.toUpperCase();
            const selEl = document.createElement('span');
            selEl.className = 'defect-sel';
            selEl.textContent = issue.selector || '(document)';
            top.append(kindEl, selEl);

            const msgEl = document.createElement('div');
            msgEl.className = 'defect-msg';
            msgEl.textContent = issue.message;

            const rectEl = document.createElement('div');
            rectEl.className = 'defect-rect';
            const bits = [];
            if (issue.rect) {
                bits.push('box: ' + Math.round(issue.rect.x) + ',' + Math.round(issue.rect.y) +
                    ' ' + Math.round(issue.rect.width) + '×' + Math.round(issue.rect.height));
            }
            if (issue.wcag != null) bits.push('WCAG ' + Number(issue.wcag).toFixed(2) + ':1');
            if (issue.overflowX != null && issue.overflowX > 0) bits.push('overflowX +' + Math.round(issue.overflowX) + 'px');
            if (issue.otherSelector) bits.push('vs ' + issue.otherSelector);
            rectEl.textContent = bits.join(' · ');

            card.append(top, msgEl, rectEl);
            card.addEventListener('click', () => {
                state.selectedIssueIdx = state.selectedIssueIdx === idx ? -1 : idx;
                for (const c of list.querySelectorAll('.defect-card')) {
                    c.classList.toggle('selected', Number(c.dataset.idx) === state.selectedIssueIdx);
                }
                drawDefectOverlay();
            });
            list.appendChild(card);
        });
    }
    drawDefectOverlay();
}

function syncCompartmentTelemetry() {
    const view = el.guestView;
    const running = !!view.running;
    const responding = view.responding;
    const stats = view.stats;
    const perms = view.permissions;

    const pill = el.compState;
    pill.classList.remove('ok', 'warn', 'err');
    if (!running) {
        pill.textContent = state.lastTerminated ? 'TERMINATED' : 'STOPPED';
        pill.classList.add('err');
    } else if (responding === false) {
        pill.textContent = 'UNRESPONSIVE';
        pill.classList.add('warn');
    } else {
        pill.textContent = 'RUNNING';
        pill.classList.add('ok');
    }

    if (stats) {
        el.slicePill.textContent = 'slices: ' + stats.overruns + ' overruns (' +
            Number(stats.longestOverrunMs || 0).toFixed(1) + ' ms max)';
    } else {
        el.slicePill.textContent = 'slices: stopped';
    }

    el.metaAppid.textContent = view.appId || '(stopped)';
    el.metaDoc.textContent = view.contentDocument === null ? 'null (membrane sealed)' : 'exposed';

    if (perms && perms.declared && perms.declared.length > 0) {
        el.metaPerms.textContent =
            'declared=[' + perms.declared.join(',') + '] granted=[' + perms.granted.join(',') +
            '] denied=[' + perms.denied.join(',') + '] undecided=[' + perms.undecided.join(',') + ']';
    } else {
        el.metaPerms.textContent = 'none declared (zero-grant sandbox)';
    }
    el.footRpc.textContent = String(state.rpcCount);
    el.footErrors.textContent = String(state.appErrorCount);
}

// --- Tabs & Code Editor ---

function setTab(name) {
    state.activeTab = name;
    el.paneAudit.hidden = name !== 'audit';
    el.paneCode.hidden = name !== 'code';
    el.paneDiff.hidden = name !== 'diff';
    for (const btn of document.querySelectorAll('#inspector-tabs button')) {
        btn.classList.toggle('active', btn.dataset.tab === name);
    }
}

function loadEditorFile(filename) {
    state.activeFile = filename;
    el.codeEditor.value = readGuestFile(state.activeSlug, filename);
    for (const btn of document.querySelectorAll('.file-btn')) {
        btn.classList.toggle('active', btn.dataset.file === filename);
    }
}

// --- Permission Gate ---

function hidePermGate() {
    state.pendingPermEvent = null;
    state.pendingPermDetail = null;
    el.permGate.hidden = true;
}

function showPermGate(ev) {
    state.pendingPermEvent = ev;
    state.pendingPermDetail = ev.detail || {};
    const d = state.pendingPermDetail;
    el.permGateTitle.textContent = 'Permission Gate: ' + (d.app || 'Guest') + ' requests "' + (d.capability || 'unknown') + '"';
    el.permGateDesc.textContent = d.question || d.what || 'Allow this isolated <appview> compartment to access this capability?';
    el.permGate.hidden = false;
}

function decidePermission(allow) {
    const ev = state.pendingPermEvent;
    const cap = (state.pendingPermDetail && state.pendingPermDetail.capability) || 'files';
    if (!ev) return false;
    if (allow) {
        ev.allow();
        pushEvent('perm', 'ALLOW', 'Operator granted "' + cap + '" to ' + (el.guestView.appName || state.activeSlug));
        hidePermGate();
        syncCompartmentTelemetry();
        triggerGuestCommand('retry-read');
    } else {
        ev.deny();
        pushEvent('perm', 'DENY', 'Operator denied "' + cap + '" for ' + (el.guestView.appName || state.activeSlug));
        hidePermGate();
        syncCompartmentTelemetry();
        triggerGuestCommand('perm-denied');
    }
    return true;
}

// --- Compartment Wiring & Actions ---

function wireGuestView() {
    const view = el.guestView;

    view.expose('notify', (topic, message) => {
        state.rpcCount++;
        pushEvent('rpc', 'HOST-RPC', '[' + String(topic) + '] ' + String(message));
        syncCompartmentTelemetry();
        return { ok: true, receivedAt: Date.now(), hostRpcCount: state.rpcCount };
    });

    view.expose('reportAudit', (payload) => {
        state.rpcCount++;
        // Capture live <appview> pixels and run native bro.eye.measure() (+ bro.eye.compare after repair)
        try {
            const cap = typeof view.capture === 'function' ? view.capture() : null;
            if (cap && cap.width > 0 && cap.height > 0 && typeof bro !== 'undefined' && bro.eye) {
                const m = bro.eye.measure(cap);
                state.lastEyeMeasure = {
                    width: m.width, height: m.height,
                    lumaMean: Number(m.lumaMean.toFixed(3)),
                    sharpness: Number(m.sharpness.toFixed(3)),
                    whitespaceRatio: Number(m.whitespaceRatio.toFixed(3)),
                };
                if (state.beforeRepairFrame && payload && payload.ok) {
                    const cmp = bro.eye.compare(cap, state.beforeRepairFrame);
                    state.lastEyeCompare = {
                        ssim: Number(cmp.ssim.toFixed(4)),
                        deltaEMean: Number(cmp.deltaEMean.toFixed(2)),
                    };
                    state.beforeRepairFrame = null;
                    el.metaEye.textContent = 'L=' + state.lastEyeMeasure.lumaMean +
                        ' · SSIM=' + state.lastEyeCompare.ssim + ' · ΔE=' + state.lastEyeCompare.deltaEMean;
                } else {
                    el.metaEye.textContent = cap.width + '×' + cap.height +
                        ' · Oklab L=' + state.lastEyeMeasure.lumaMean +
                        ' · sharp=' + state.lastEyeMeasure.sharpness;
                }
            }
        } catch (_) {}

        if (state.repairInFlight && payload && payload.ok) {
            state.repairInFlight = false;
            const beforeScore = state.preRepairScore != null ? state.preRepairScore : 55;
            const beforeIssues = state.preRepairIssues != null ? state.preRepairIssues : 3;
            state.lastRepairSummary = {
                beforeScore,
                afterScore: Math.round(payload.score != null ? payload.score : 100),
                beforeIssues,
                afterIssues: payload.issues ? payload.issues.length : 0,
                ssim: state.lastEyeCompare ? state.lastEyeCompare.ssim : null,
                deltaE: state.lastEyeCompare ? state.lastEyeCompare.deltaEMean : null,
            };
            const eyeSuffix = state.lastEyeCompare
                ? ' (SSIM ' + state.lastEyeCompare.ssim.toFixed(4) + ' · ΔE ' + state.lastEyeCompare.deltaEMean.toFixed(2) + ')'
                : '';
            app.status.ok('Closed-loop repair verified: ' + beforeScore + '/100 → ' +
                state.lastRepairSummary.afterScore + '/100' + eyeSuffix);
        } else if (payload && payload.ok) {
            const sc = SCENARIOS.find((s) => s.slug === state.activeSlug);
            app.status.ok('Audit PASS (' + Math.round(payload.score) + '/100, 0 defects) — ' + (sc ? sc.shortTitle : state.activeSlug));
        } else if (payload) {
            app.status.warn('Audit found ' + payload.issues.length + ' defect(s) (' +
                Math.round(payload.score) + '/100) — click Auto-Repair');
        }

        renderAuditResult(payload);
        const verdict = payload && payload.ok
            ? 'PASS (' + payload.score + '/100, 0 issues)'
            : 'FAIL (' + (payload ? payload.issues.length : '?') + ' issues, score ' + (payload ? payload.score : 0) + ')';
        pushEvent('eye', 'BRO.EYE', 'Audit from ' + (payload && payload.appId ? payload.appId : state.activeSlug) + ': ' + verdict);
        syncCompartmentTelemetry();
        return { accepted: true };
    });

    view.expose('getProbeFilePath', () => {
        state.rpcCount++;
        pushEvent('rpc', 'HOST-RPC', 'Guest queried probe file path across membrane');
        syncCompartmentTelemetry();
        return probeFilePath;
    });

    view.addEventListener('permissionrequest', (e) => {
        e.preventDefault();
        const cap = e.detail ? e.detail.capability : 'unknown';
        pushEvent('perm', 'PERM-REQ', 'Intercepted permissionrequest for "' + cap + '" from ' + (e.detail && e.detail.app ? e.detail.app : 'guest'));
        showPermGate(e);
        syncCompartmentTelemetry();
    });

    view.addEventListener('apperror', (e) => {
        state.appErrorCount++;
        const msg = (e.detail && e.detail.error) ? e.detail.error : 'Uncaught guest error';
        pushEvent('err', 'APPERROR', 'Contained guest exception (host unaffected): ' + msg);
        syncCompartmentTelemetry();
    });

    view.addEventListener('unresponsive', () => {
        state.unresponsiveCount++;
        pushEvent('err', 'UNRESP', 'Guest job exceeded 5 s slice threshold (still yielding to host)');
        syncCompartmentTelemetry();
    });

    view.addEventListener('responsive', () => {
        pushEvent('life', 'RESP', 'Guest compartment finished long job and is responsive again');
        syncCompartmentTelemetry();
    });

    view.addEventListener('terminated', (e) => {
        state.terminatedCount++;
        state.lastTerminated = e.detail || { reason: 'terminated', site: '' };
        pushEvent('err', 'TERM', 'Guest terminated: ' + state.lastTerminated.reason);
        syncCompartmentTelemetry();
    });

    window.addEventListener('message', (e) => {
        const d = e.data;
        if (d && d.type === 'audit-result' && d.payload) {
            renderAuditResult(d.payload);
        }
    });
}

function triggerGuestCommand(cmd, extra) {
    const cw = el.guestView.contentWindow;
    if (!cw) return false;
    cw.postMessage(Object.assign({ cmd }, extra || {}), '*');
    return true;
}

function selectScenario(slug) {
    const sc = SCENARIOS.find((s) => s.slug === slug);
    if (!sc) return;
    state.activeSlug = slug;
    state.lastTerminated = null;
    hidePermGate();

    for (const btn of document.querySelectorAll('.scenario-btn')) {
        btn.classList.toggle('active', btn.dataset.slug === slug);
    }
    el.guestTitle.textContent = sc.shortTitle;
    el.btnAutoRepair.hidden = slug !== 'dashboard-buggy';
    el.hostActionsNotes.hidden = slug !== 'capability-notes';
    el.hostActionsStress.hidden = slug !== 'fiber-stress';
    if (slug !== 'dashboard-buggy') state.lastRepairSummary = null;

    renderAuditResult(null);
    loadEditorFile('style.css');
    const origCss = GUEST_TEMPLATES[slug]['style.css'];
    const curCss = readGuestFile(slug, 'style.css');
    renderDiff('style.css', origCss, curCss);

    el.guestView.src = guestDir(slug);
    pushEvent('life', 'LOAD', 'Mounted <appview> scenario "' + slug + '" from cacheDir');
    app.status.ok('Active guest: ' + sc.shortTitle);
    syncCompartmentTelemetry();
}

function reloadGuest() {
    state.lastTerminated = null;
    hidePermGate();
    if (typeof el.guestView.reload === 'function' && el.guestView.running) {
        el.guestView.reload();
    } else {
        el.guestView.src = guestDir(state.activeSlug);
    }
    pushEvent('life', 'RELOAD', 'Reloaded <appview> compartment "' + state.activeSlug + '"');
    syncCompartmentTelemetry();
}

function stopGuest() {
    hidePermGate();
    el.guestView.stop();
    pushEvent('life', 'STOP', 'Stopped <appview> compartment (realm torn down, timers released)');
    app.status.warn('Guest compartment stopped');
    syncCompartmentTelemetry();
}

function startGuest() {
    state.lastTerminated = null;
    el.guestView.start();
    pushEvent('life', 'START', 'Started <appview> compartment (exposed host RPCs preserved)');
    app.status.ok('Guest compartment running');
    syncCompartmentTelemetry();
}

function saveAndReload() {
    const orig = GUEST_TEMPLATES[state.activeSlug][state.activeFile] || '';
    const updated = el.codeEditor.value;
    writeGuestFile(state.activeSlug, state.activeFile, updated);
    renderDiff(state.activeFile, orig, updated);
    pushEvent('life', 'SAVE', 'Wrote ' + state.activeFile + ' (' + updated.length + ' B) to cacheDir and reloaded');
    reloadGuest();
}

function autoRepair() {
    if (state.activeSlug !== 'dashboard-buggy') {
        selectScenario('dashboard-buggy');
    }
    state.repairInFlight = true;
    state.preRepairScore = state.audit ? Math.round(state.audit.score) : 55;
    state.preRepairIssues = state.audit && state.audit.issues ? state.audit.issues.length : 3;
    try {
        state.beforeRepairFrame = typeof el.guestView.capture === 'function' ? el.guestView.capture() : null;
    } catch (_) {
        state.beforeRepairFrame = null;
    }
    const beforeCss = readGuestFile('dashboard-buggy', 'style.css');
    const afterCss = DASHBOARD_FIXED_CSS;
    writeGuestFile('dashboard-buggy', 'style.css', afterCss);
    renderDiff('style.css', beforeCss, afterCss);
    if (state.activeFile === 'style.css') {
        el.codeEditor.value = afterCss;
    }
    pushEvent('eye', 'REPAIR', 'Applied closed-loop CSS patch for contrast, overlap & CTA clipping');
    app.status.ok('Applied closed-loop CSS repair — reloading & re-auditing…');
    reloadGuest();
}

function resetGuest() {
    state.lastRepairSummary = null;
    state.repairInFlight = false;
    materializeGuest(state.activeSlug);
    loadEditorFile(state.activeFile);
    renderDiff('style.css', GUEST_TEMPLATES[state.activeSlug]['style.css'], GUEST_TEMPLATES[state.activeSlug]['style.css']);
    pushEvent('life', 'RESET', 'Restored original guest template for "' + state.activeSlug + '"');
    reloadGuest();
}

// --- UI Event Listeners ---

for (const btn of document.querySelectorAll('.scenario-btn')) {
    btn.addEventListener('click', () => selectScenario(btn.dataset.slug));
}
for (const btn of document.querySelectorAll('#inspector-tabs button')) {
    btn.addEventListener('click', () => setTab(btn.dataset.tab));
}
for (const btn of document.querySelectorAll('.file-btn')) {
    btn.addEventListener('click', () => loadEditorFile(btn.dataset.file));
}

el.btnRunAudit.addEventListener('click', () => {
    if (!triggerGuestCommand('audit')) {
        pushEvent('err', 'AUDIT', 'Cannot audit while guest compartment is stopped');
    }
});
el.btnToggleOverlay.addEventListener('click', () => {
    state.overlayVisible = !state.overlayVisible;
    el.btnToggleOverlay.textContent = state.overlayVisible ? 'Overlay: ON' : 'Overlay: OFF';
    el.btnToggleOverlay.classList.toggle('active', state.overlayVisible);
    drawDefectOverlay();
});
el.btnReload.addEventListener('click', reloadGuest);
el.btnStop.addEventListener('click', stopGuest);
el.btnStart.addEventListener('click', startGuest);
el.btnAutoRepair.addEventListener('click', autoRepair);
el.btnResetGuest.addEventListener('click', resetGuest);
el.btnHostRpc.addEventListener('click', () => triggerGuestCommand('send-rpc', { text: 'Host-triggered membrane RPC ping' }));
el.btnHostPerm.addEventListener('click', () => triggerGuestCommand('read-file'));
el.btnHostBurst.addEventListener('click', () => triggerGuestCommand('stress'));
el.btnHostError.addEventListener('click', () => triggerGuestCommand('throw'));
el.btnSaveReload.addEventListener('click', saveAndReload);
el.btnPermAllow.addEventListener('click', () => decidePermission(true));
el.btnPermDeny.addEventListener('click', () => decidePermission(false));
el.btnClearEvents.addEventListener('click', () => {
    state.events.length = 0;
    el.eventList.innerHTML = '';
});

// --- Boot ---

materializeAllGuests();
el.footRoot.textContent = guestsRoot;
wireGuestView();
selectScenario('dashboard-buggy');

let telemetryTick = 0;
frameLoop((dt) => {
    drawHostPulse(dt);
    telemetryTick++;
    if (telemetryTick % 12 === 0) {
        syncCompartmentTelemetry();
        drawDefectOverlay();
    }
});

// Expose programmatic API for tests & interactive UX inspection
window.__AGENT_STUDIO = {
    selectScenario,
    runAudit: () => triggerGuestCommand('audit'),
    autoRepair,
    resetGuest,
    saveAndReload,
    stopGuest,
    startGuest,
    reloadGuest,
    triggerGuestCommand,
    decidePermission,
    setTab,
    setOverlayVisible(on) {
        state.overlayVisible = !!on;
        el.btnToggleOverlay.textContent = state.overlayVisible ? 'Overlay: ON' : 'Overlay: OFF';
        el.btnToggleOverlay.classList.toggle('active', state.overlayVisible);
        drawDefectOverlay();
    },
    getState() {
        return {
            activeSlug: state.activeSlug,
            activeTab: state.activeTab,
            activeFile: state.activeFile,
            overlayVisible: state.overlayVisible,
            audit: state.audit,
            running: !!el.guestView.running,
            responding: el.guestView.responding,
            appId: el.guestView.appId,
            appName: el.guestView.appName,
            contentDocument: el.guestView.contentDocument,
            stats: el.guestView.stats,
            permissions: el.guestView.permissions,
            pendingPermission: state.pendingPermDetail,
            rpcCount: state.rpcCount,
            appErrorCount: state.appErrorCount,
            terminatedCount: state.terminatedCount,
            diffText: state.diffText,
            pulseFrames: state.pulseFrames,
            hostFps: state.hostFps,
            eyeMeasure: state.lastEyeMeasure,
            eyeCompare: state.lastEyeCompare,
            lastRepairSummary: state.lastRepairSummary,
            statusText: document.getElementById('status') ? document.getElementById('status').textContent : '',
            events: state.events.slice(-20),
            guestsRoot,
        };
    },
};
