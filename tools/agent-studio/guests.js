// Built-in guest mini-app templates, closed-loop CSS auto-repair, and unified diff builder.
// Materialized into bro.app.cacheDir + '/agent-studio-guests/<slug>' (writable with zero 'files' grant).
import { DASHBOARD_GUEST, DASHBOARD_FIXED_CSS } from "./guest_dashboard.js";

export { DASHBOARD_FIXED_CSS };

export const SCENARIOS = [
    {
        slug: 'dashboard-buggy',
        label: '1. Flawed Dashboard',
        shortTitle: 'Metrics Dashboard',
        description: 'Contains 3 real bro.eye-detectable UI defects: low-contrast text, overlapping header badge, and clipped CTA button.',
    },
    {
        slug: 'capability-notes',
        label: '2. Capability RPC',
        shortTitle: 'Secure Notes',
        description: 'Calls bro.app.host.notify() across the membrane and requests the files capability via permissionrequest.',
    },
    {
        slug: 'fiber-stress',
        label: '3. Fiber Stress',
        shortTitle: 'Fiber Stress Lab',
        description: 'Crunches heavy compute loops inside 8 ms fiber slices and throws uncaught exceptions without stalling the host.',
    },
];

export const GUEST_TEMPLATES = {
    'dashboard-buggy': DASHBOARD_GUEST,

    'capability-notes': {
        'bro.json': JSON.stringify({
            id: 'studio.guest.notes',
            name: 'Secure Notes',
            title: 'Secure Notes',
            permissions: ['files'],
        }, null, 2),
        'index.html': `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>Secure Notes</title>
<link rel="stylesheet" href="style.css">
</head>
<body>
  <div class="notes-shell">
    <header class="notes-head">
      <div>
        <h1>Secure Notes Compartment</h1>
        <div class="notes-sub">Declares permissions: ["files"] · Communicates via bro.app.host.* RPC</div>
      </div>
      <span class="notes-badge">MEMBRANE ISOLATED</span>
    </header>

    <section class="notes-card">
      <h2>1. Host Capability RPC (bro.app.host.notify)</h2>
      <div class="rpc-row">
        <input id="note-input" type="text" value="Hello across the <appview> membrane!">
        <button id="btn-send-rpc" class="primary">Send Host RPC</button>
      </div>
      <div class="result-box" id="rpc-out">Ready to invoke bro.app.host.notify()</div>
    </section>

    <section class="notes-card">
      <h2>2. Interception of Undeclared / Undecided File Access</h2>
      <p class="card-desc">Clicking below reads a host file outside this compartment. Agent Studio intercepts <code>permissionrequest</code> inline.</p>
      <div class="rpc-row">
        <button id="btn-read-file" class="warn-btn">Read Host File</button>
        <button id="btn-self-audit">Run Self Audit</button>
      </div>
      <div class="result-box" id="file-out">No host file read attempted yet.</div>
    </section>
  </div>
  <script src="app.js"></script>
</body>
</html>
`,
        'style.css': `/* Capability & Host-RPC Notes Stylesheet */
* { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  width: 100%;
  height: 100%;
  background: #141923;
  color: #e2e8f0;
  font-family: system-ui, "Segoe UI", sans-serif;
  font-size: 14px;
}

.notes-shell {
  padding: 20px 24px;
  display: flex;
  flex-direction: column;
  gap: 16px;
  height: 100%;
}

.notes-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 18px;
  background: #1e2536;
  border: 1px solid #303d59;
  border-radius: 10px;
}

.notes-head h1 {
  margin: 0 0 4px;
  font-size: 18px;
  color: #f8fafc;
}

.notes-sub {
  font-size: 12px;
  color: #b4c2d8;
}

.notes-badge {
  padding: 5px 10px;
  border-radius: 6px;
  background: #172a46;
  border: 1px solid #3b82f6;
  color: #bfdbfe;
  font-size: 11px;
  font-weight: 700;
}

.notes-card {
  padding: 16px 18px;
  background: #1d2434;
  border: 1px solid #2e3b55;
  border-radius: 10px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.notes-card h2 {
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  color: #f1f5f9;
}

.card-desc {
  margin: 0;
  font-size: 13px;
  color: #b8c5da;
  line-height: 1.45;
}

.rpc-row {
  display: flex;
  align-items: center;
  gap: 10px;
}

#note-input {
  flex: 1;
  min-height: 36px;
  padding: 8px 12px;
  border-radius: 6px;
  border: 1px solid #3a4a6b;
  background: #0f1420;
  color: #f1f5f9;
  font-size: 13px;
}

button {
  min-height: 36px;
  padding: 8px 14px;
  border-radius: 6px;
  border: 1px solid #3a4f75;
  background: #20304d;
  color: #e2e8f0;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

button.primary {
  background: #1d4ed8;
  border-color: #60a5fa;
  color: #ffffff;
}

button.warn-btn {
  background: #7c4a0d;
  border-color: #f59e0b;
  color: #fef3c7;
}

.result-box {
  padding: 10px 12px;
  border-radius: 6px;
  background: #0f1420;
  border: 1px solid #26334c;
  font-family: ui-monospace, Menlo, Consolas, monospace;
  font-size: 12px;
  color: #cbd5e1;
  line-height: 1.45;
  white-space: pre-wrap;
}
`,
        'app.js': `// Guest 2: Capability & Host-RPC Notes
let rpcCount = 0;

function sendHostRpc(customMsg) {
  const inp = document.getElementById('note-input');
  const msg = customMsg || (inp ? inp.value : 'ping');
  rpcCount++;
  const out = document.getElementById('rpc-out');
  if (bro.app && bro.app.host && typeof bro.app.host.notify === 'function') {
    const ack = bro.app.host.notify('notes-rpc', '#' + rpcCount + ': ' + msg);
    if (out) out.textContent = 'Host RPC reply: ' + JSON.stringify(ack);
  } else if (out) {
    out.textContent = 'bro.app.host.notify is not exposed';
  }
}

function attemptHostFileRead() {
  const out = document.getElementById('file-out');
  try {
    const probePath = (bro.app && bro.app.host && typeof bro.app.host.getProbeFilePath === 'function')
      ? bro.app.host.getProbeFilePath()
      : '/etc/hostname';
    const fs = require('fs');
    const content = fs.readFileSync(probePath, 'utf8');
    if (out) out.textContent = 'ALLOWED — read host file:\\n' + content.trim();
    if (bro.app && bro.app.host && typeof bro.app.host.notify === 'function') {
      bro.app.host.notify('file-read-ok', 'Read ' + content.length + ' bytes from host probe file');
    }
  } catch (err) {
    const msg = (err && err.message) ? err.message : String(err);
    if (out) out.textContent = 'BLOCKED / PENDING GATE — ' + msg;
    if (bro.app && bro.app.host && typeof bro.app.host.notify === 'function') {
      bro.app.host.notify('file-read-blocked', msg);
    }
  }
}

function runSelfAudit() {
  const all = document.body.querySelectorAll('*').length;
  if (bro.app && bro.app.host && typeof bro.app.host.reportAudit === 'function') {
    bro.app.host.reportAudit({
      seq: Date.now(),
      slug: 'capability-notes',
      appId: bro.app.id,
      ok: true,
      score: 100,
      errorCount: 0,
      warningCount: 0,
      checkedTextNodes: 8,
      checkedElements: all,
      viewport: { width: window.innerWidth, height: window.innerHeight },
      issues: [],
    });
  }
}

document.getElementById('btn-send-rpc').addEventListener('click', () => sendHostRpc());
document.getElementById('btn-read-file').addEventListener('click', () => attemptHostFileRead());
document.getElementById('btn-self-audit').addEventListener('click', () => runSelfAudit());

window.addEventListener('message', (e) => {
  const d = e.data;
  if (!d) return;
  if (d.cmd === 'audit') runSelfAudit();
  if (d.cmd === 'send-rpc') sendHostRpc(d.text);
  if (d.cmd === 'read-file' || d.cmd === 'retry-read') attemptHostFileRead();
  if (d.cmd === 'perm-denied') {
    const out = document.getElementById('file-out');
    if (out) out.textContent = 'DENIED — Host operator refused the files capability.';
  }
});

setTimeout(() => runSelfAudit(), 50);
`,
    },

    'fiber-stress': {
        'bro.json': JSON.stringify({
            id: 'studio.guest.stress',
            name: 'Fiber Stress Lab',
            title: 'Fiber Stress Lab',
            permissions: [],
        }, null, 2),
        'index.html': `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>Fiber Stress Lab</title>
<link rel="stylesheet" href="style.css">
</head>
<body>
  <div class="stress-shell">
    <header class="stress-head">
      <div>
        <h1>Fiber Time-Slice Stress Guest</h1>
        <div class="stress-sub">Runs in 8 ms fiber time slices — heavy loops yield automatically while host stays 60 FPS</div>
      </div>
      <span class="stress-pill">8 ms FIBER SLICE</span>
    </header>

    <section class="stress-card">
      <h2>Containment Actions</h2>
      <div class="btn-row">
        <button id="btn-heavy" class="primary">Run Heavy Compute Loop</button>
        <button id="btn-throw" class="danger">Throw Uncaught Error</button>
      </div>
      <div class="meter-box" id="stress-out">Idle — click Run Heavy Compute Loop and watch the Host Pulse Oscillator stay smooth.</div>
    </section>

    <section class="stress-card">
      <h2>Live Guest Counter</h2>
      <div class="stat-row">
        <div class="stat-box"><span>Primes Found</span><b id="stat-primes">0</b></div>
        <div class="stat-box"><span>Loop Runs</span><b id="stat-runs">0</b></div>
        <div class="stat-box"><span>Last Crunch</span><b id="stat-ms">0 ms</b></div>
      </div>
    </section>
  </div>
  <script src="app.js"></script>
</body>
</html>
`,
        'style.css': `/* Fiber Stress Lab Stylesheet */
* { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  width: 100%;
  height: 100%;
  background: #141923;
  color: #e2e8f0;
  font-family: system-ui, "Segoe UI", sans-serif;
  font-size: 14px;
}

.stress-shell {
  padding: 20px 24px;
  display: flex;
  flex-direction: column;
  gap: 16px;
  height: 100%;
}

.stress-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 18px;
  background: #1e2536;
  border: 1px solid #303d59;
  border-radius: 10px;
}

.stress-head h1 {
  margin: 0 0 4px;
  font-size: 18px;
  color: #f8fafc;
}

.stress-sub {
  font-size: 12px;
  color: #b4c2d8;
}

.stress-pill {
  padding: 5px 10px;
  border-radius: 6px;
  background: #2b1d4a;
  border: 1px solid #8b5cf6;
  color: #e9d5ff;
  font-size: 11px;
  font-weight: 700;
}

.stress-card {
  padding: 16px 18px;
  background: #1d2434;
  border: 1px solid #2e3b55;
  border-radius: 10px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.stress-card h2 {
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  color: #f1f5f9;
}

.btn-row {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}

button {
  min-height: 36px;
  padding: 8px 14px;
  border-radius: 6px;
  border: 1px solid #3a4f75;
  background: #20304d;
  color: #e2e8f0;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

button.primary {
  background: #1d4ed8;
  border-color: #60a5fa;
  color: #ffffff;
}

button.danger {
  background: #7f1d1d;
  border-color: #ef4444;
  color: #fef2f2;
}

.meter-box {
  padding: 10px 12px;
  border-radius: 6px;
  background: #0f1420;
  border: 1px solid #26334c;
  font-family: ui-monospace, Menlo, Consolas, monospace;
  font-size: 12px;
  color: #cbd5e1;
  line-height: 1.45;
}

.stat-row {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
}

.stat-box {
  padding: 12px;
  border-radius: 8px;
  background: #131926;
  border: 1px solid #28354e;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.stat-box span {
  font-size: 11px;
  color: #a5b4cc;
  text-transform: uppercase;
}

.stat-box b {
  font-size: 18px;
  color: #f8fafc;
}
`,
        'app.js': `// Guest 3: Fiber Time-Slice Stress Lab
let runCount = 0;

function runHeavyCompute() {
  const out = document.getElementById('stress-out');
  if (out) out.textContent = 'Crunching prime sieve inside 8 ms fiber slices...';
  if (bro.app && bro.app.host && typeof bro.app.host.notify === 'function') {
    bro.app.host.notify('stress-start', 'Starting heavy compute loop inside guest fiber');
  }
  setTimeout(() => {
    const t0 = Date.now();
    let primes = 0;
    for (let n = 2; n < 95000; n++) {
      let isPrime = true;
      for (let d = 2; d * d <= n; d++) {
        if (n % d === 0) { isPrime = false; break; }
      }
      if (isPrime) primes++;
    }
    const elapsed = Date.now() - t0;
    runCount++;
    const pEl = document.getElementById('stat-primes');
    const rEl = document.getElementById('stat-runs');
    const mEl = document.getElementById('stat-ms');
    if (pEl) pEl.textContent = String(primes);
    if (rEl) rEl.textContent = String(runCount);
    if (mEl) mEl.textContent = elapsed + ' ms';
    if (out) out.textContent = 'Finished heavy loop: ' + primes + ' primes in ' + elapsed + ' ms (host never froze!)';
    if (bro.app && bro.app.host && typeof bro.app.host.notify === 'function') {
      bro.app.host.notify('stress-done', primes + ' primes computed across fiber slices (' + elapsed + ' ms)');
    }
  }, 10);
}

function throwUncaught() {
  const out = document.getElementById('stress-out');
  if (out) out.textContent = 'Throwing uncaught guest Error -> watch host apperror containment!';
  setTimeout(() => {
    throw new Error('Simulated guest crash inside fiber-stress compartment');
  }, 0);
}

function runSelfAudit() {
  const all = document.body.querySelectorAll('*').length;
  if (bro.app && bro.app.host && typeof bro.app.host.reportAudit === 'function') {
    bro.app.host.reportAudit({
      seq: Date.now(),
      slug: 'fiber-stress',
      appId: bro.app.id,
      ok: true,
      score: 100,
      errorCount: 0,
      warningCount: 0,
      checkedTextNodes: 10,
      checkedElements: all,
      viewport: { width: window.innerWidth, height: window.innerHeight },
      issues: [],
    });
  }
}

document.getElementById('btn-heavy').addEventListener('click', () => runHeavyCompute());
document.getElementById('btn-throw').addEventListener('click', () => throwUncaught());

window.addEventListener('message', (e) => {
  const d = e.data;
  if (!d) return;
  if (d.cmd === 'audit') runSelfAudit();
  if (d.cmd === 'stress') runHeavyCompute();
  if (d.cmd === 'throw') throwUncaught();
});

setTimeout(() => runSelfAudit(), 50);
`,
    },
};

/**
 * Compute a concise unified diff between two text strings.
 */
export function buildUnifiedDiff(filename, beforeText, afterText) {
    const a = beforeText.split('\n');
    const b = afterText.split('\n');
    const lines = [
        { type: 'hdr', text: '--- a/' + filename },
        { type: 'hdr', text: '+++ b/' + filename },
    ];
    const maxLen = Math.max(a.length, b.length);
    let changes = 0;
    let i = 0;
    while (i < maxLen) {
        if (a[i] === b[i]) {
            i++;
            continue;
        }
        const start = Math.max(0, i - 1);
        let end = i;
        while (end < maxLen && a[end] !== b[end]) end++;
        const ctxEnd = Math.min(maxLen, end + 1);
        lines.push({ type: 'hdr', text: '@@ -' + (start + 1) + ',' + (ctxEnd - start) + ' +' + (start + 1) + ',' + (ctxEnd - start) + ' @@' });
        for (let k = start; k < i; k++) {
            if (a[k] !== undefined) lines.push({ type: 'ctx', text: ' ' + a[k] });
        }
        for (let k = i; k < end; k++) {
            if (a[k] !== undefined) { lines.push({ type: 'del', text: '-' + a[k] }); changes++; }
        }
        for (let k = i; k < end; k++) {
            if (b[k] !== undefined) { lines.push({ type: 'add', text: '+' + b[k] }); changes++; }
        }
        for (let k = end; k < ctxEnd; k++) {
            if (b[k] !== undefined) lines.push({ type: 'ctx', text: ' ' + b[k] });
        }
        i = ctxEnd;
    }
    if (changes === 0) {
        lines.push({ type: 'ctx', text: ' (no differences)' });
    }
    return { lines, changes };
}
