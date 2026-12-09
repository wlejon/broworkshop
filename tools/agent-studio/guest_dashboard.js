// Scenario 1 guest template: Flawed Metrics Dashboard + closed-loop fixed CSS.

export const DASHBOARD_BUGGY_CSS = `/* Metrics Dashboard Guest Stylesheet */
* { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  width: 100%;
  height: 100%;
  background: #161a23;
  color: #e5ecf6;
  font-family: system-ui, "Segoe UI", sans-serif;
  font-size: 14px;
}

.dash-shell {
  padding: 18px 22px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  height: 100%;
}

/* DEFECT 1: Overlapping badge positioned directly on top of the header title */
.dash-header {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 13px 18px;
  background: #202634;
  border: 1px solid #303a4f;
  border-radius: 10px;
}

#header-title {
  margin: 0;
  font-size: 20px;
  font-weight: 700;
  color: #f3f7fc;
}

#live-badge {
  position: absolute;
  left: 34px;
  top: 13px;
  padding: 4px 10px;
  border-radius: 6px;
  background: #7f1d1d;
  border: 1px solid #ef4444;
  color: #fef2f2;
  font-size: 12px;
  font-weight: 700;
}

.kpi-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px;
}

.kpi-card {
  background: #2c303a;
  border: 1px solid #3c4354;
  border-radius: 10px;
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.kpi-label {
  font-size: 12px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.6px;
  color: #b8c5da;
}

.kpi-value {
  font-size: 25px;
  font-weight: 700;
  color: #f8fafc;
}

/* DEFECT 2: Low-contrast muted text (#525866 on #2c303a — fails WCAG & APCA) */
#metric-sub {
  font-size: 14px;
  color: #525866;
  line-height: 1.4;
}

.kpi-good {
  font-size: 14px;
  color: #cbd5e1;
  line-height: 1.4;
}

.action-card {
  background: #202634;
  border: 1px solid #303a4f;
  border-radius: 10px;
  padding: 14px 18px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.action-copy {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.action-title {
  font-size: 15px;
  font-weight: 700;
  color: #f1f5f9;
}

.action-desc {
  font-size: 13px;
  color: #b8c5da;
}

/* DEFECT 3: Clipped CTA button inside an overflow-hidden narrow box */
#cta-wrap {
  width: 96px;
  overflow: hidden;
  white-space: nowrap;
  flex: none;
}

#cta-deploy {
  display: inline-block;
  min-height: 36px;
  padding: 8px 16px;
  border-radius: 8px;
  border: 1px solid #3b82f6;
  background: #1d4ed8;
  color: #ffffff;
  font-size: 13px;
  font-weight: 700;
  white-space: nowrap;
  cursor: pointer;
}

.cluster-grid {
  display: grid;
  grid-template-columns: 1.2fr 1fr;
  gap: 14px;
}

.panel-card {
  background: #1d2331;
  border: 1px solid #2e384e;
  border-radius: 10px;
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  color: #b8c5da;
}

.panel-tag {
  font-size: 11px;
  color: #86efac;
}

#dash-sparkline {
  width: 100%;
  height: 92px;
  display: block;
  border-radius: 6px;
  background: #121722;
  border: 1px solid #28334a;
}

.node-list {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.node-tile {
  padding: 9px 10px;
  border-radius: 7px;
  background: #151a26;
  border: 1px solid #2a344b;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.node-name {
  font-size: 12px;
  font-weight: 700;
  color: #e2e8f0;
}

.node-stat {
  font-size: 11px;
  color: #86efac;
}

.deploy-card {
  background: #1d2331;
  border: 1px solid #2e384e;
  border-radius: 10px;
  padding: 13px 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.deploy-row {
  display: grid;
  grid-template-columns: 84px 1fr 90px 84px;
  gap: 10px;
  align-items: center;
  padding: 6px 10px;
  border-radius: 6px;
  background: #151a26;
  font-size: 12px;
  color: #d4deed;
}

.deploy-ver {
  font-weight: 700;
  color: #93c5fd;
}

.deploy-ok {
  color: #86efac;
  font-weight: 700;
  text-align: right;
}

.guest-foot {
  margin-top: auto;
  padding: 10px 14px;
  background: #1b2130;
  border: 1px solid #2b354b;
  border-radius: 8px;
  font-size: 12px;
  color: #c7d3e6;
}
`;

export const DASHBOARD_FIXED_CSS = DASHBOARD_BUGGY_CSS
    .replace(
        `/* DEFECT 1: Overlapping badge positioned directly on top of the header title */`,
        `/* FIXED 1: Badge placed cleanly inside flex header flow with zero overlap */`
    )
    .replace(
        `#live-badge {
  position: absolute;
  left: 34px;
  top: 13px;
  padding: 4px 10px;
  border-radius: 6px;
  background: #7f1d1d;
  border: 1px solid #ef4444;
  color: #fef2f2;
  font-size: 12px;
  font-weight: 700;
}`,
        `#live-badge {
  position: static;
  padding: 5px 12px;
  border-radius: 6px;
  background: #14532d;
  border: 1px solid #34d399;
  color: #ecfdf5;
  font-size: 12px;
  font-weight: 700;
}`
    )
    .replace(
        `/* DEFECT 2: Low-contrast muted text (#525866 on #2c303a — fails WCAG & APCA) */
#metric-sub {
  font-size: 14px;
  color: #525866;
  line-height: 1.4;
}`,
        `/* FIXED 2: High-contrast text (#d8e1ee on #2c303a — >9:1 WCAG AAA) */
#metric-sub {
  font-size: 14px;
  color: #d8e1ee;
  line-height: 1.4;
}`
    )
    .replace(
        `/* DEFECT 3: Clipped CTA button inside an overflow-hidden narrow box */
#cta-wrap {
  width: 96px;
  overflow: hidden;
  white-space: nowrap;
  flex: none;
}`,
        `/* FIXED 3: Auto-sized CTA container with visible overflow */
#cta-wrap {
  width: auto;
  overflow: visible;
  white-space: nowrap;
  flex: none;
}`
    );

export const DASHBOARD_GUEST = {
    'bro.json': JSON.stringify({
        id: 'studio.guest.dashboard',
        name: 'Metrics Dashboard',
        title: 'Metrics Dashboard',
        permissions: [],
    }, null, 2),
    'index.html': `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>Metrics Dashboard</title>
<link rel="stylesheet" href="style.css">
</head>
<body>
  <div class="dash-shell">
    <header class="dash-header">
      <h1 id="header-title">Cluster Telemetry Overview</h1>
      <span id="live-badge">LIVE PROD</span>
    </header>
    <section class="kpi-grid">
      <div class="kpi-card">
        <span class="kpi-label">Request Latency (P95)</span>
        <span class="kpi-value">14.2 ms</span>
        <span id="metric-sub">Down 18% from last deployment window</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Active Compartments</span>
        <span class="kpi-value">24 nodes</span>
        <span class="kpi-good">Zero fiber overruns across 60s window</span>
      </div>
    </section>
    <section class="action-card">
      <div class="action-copy">
        <div class="action-title">Production Rollout Pipeline</div>
        <div class="action-desc">Promote verified build artifact to edge clusters</div>
      </div>
      <div id="cta-wrap">
        <button id="cta-deploy">Deploy Production Release</button>
      </div>
    </section>
    <section class="cluster-grid">
      <div class="panel-card">
        <div class="panel-head">
          <span>Cluster Latency Trend (P50 / P95)</span>
          <span class="panel-tag">60s window</span>
        </div>
        <canvas id="dash-sparkline" width="380" height="92"></canvas>
      </div>
      <div class="panel-card">
        <div class="panel-head">
          <span>Node Health Grid</span>
          <span class="panel-tag">4 / 4 healthy</span>
        </div>
        <div class="node-list">
          <div class="node-tile"><span class="node-name">us-east-1a</span><span class="node-stat">11.4 ms · 99.99%</span></div>
          <div class="node-tile"><span class="node-name">eu-west-2b</span><span class="node-stat">13.8 ms · 99.98%</span></div>
          <div class="node-tile"><span class="node-name">ap-south-1c</span><span class="node-stat">15.1 ms · 99.97%</span></div>
          <div class="node-tile"><span class="node-name">us-west-2a</span><span class="node-stat">12.0 ms · 99.99%</span></div>
        </div>
      </div>
    </section>
    <section class="deploy-card">
      <div class="panel-head">
        <span>Recent Verified Deployments</span>
        <span class="panel-tag">bro.eye gated</span>
      </div>
      <div class="deploy-row">
        <span class="deploy-ver">v2.14.3</span>
        <span>Edge router shader cache + fiber budget tuning</span>
        <span>12m ago</span>
        <span class="deploy-ok">VERIFIED</span>
      </div>
      <div class="deploy-row">
        <span class="deploy-ver">v2.14.2</span>
        <span>Compartment membrane RPC clone fast-path</span>
        <span>2h ago</span>
        <span class="deploy-ok">VERIFIED</span>
      </div>
      <div class="deploy-row">
        <span class="deploy-ver">v2.14.1</span>
        <span>Skia glyph atlas prewarm on startup</span>
        <span>6h ago</span>
        <span class="deploy-ok">VERIFIED</span>
      </div>
    </section>
    <footer class="guest-foot" id="dash-status">
      Isolated guest compartment ready — waiting for bro.eye.audit()
    </footer>
  </div>
  <script src="app.js"></script>
</body>
</html>
`,
    'style.css': DASHBOARD_BUGGY_CSS,
    'app.js': `// Guest 1: Flawed Metrics Dashboard — live compartment DOM + WCAG/geometry auditor
let auditSeq = 0;

function drawSparkline() {
  const c = document.getElementById('dash-sparkline');
  if (!c) return;
  const w = c.clientWidth || 380;
  const h = c.clientHeight || 92;
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(130, 164, 214, 0.14)';
  ctx.lineWidth = 1;
  for (let y = 18; y < h; y += 24) {
    ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(w, y + 0.5); ctx.stroke();
  }

  const p95 = [22, 20, 19, 21, 18, 17, 16, 17, 15, 16, 15, 14.8, 14.5, 14.2, 14.0, 14.2];
  const p50 = [11, 10.5, 10.2, 10.8, 9.9, 9.6, 9.4, 9.5, 9.1, 9.0, 8.8, 8.7, 8.6, 8.5, 8.4, 8.5];

  function trace(vals, stroke, fill) {
    ctx.beginPath();
    for (let i = 0; i < vals.length; i++) {
      const px = (i / (vals.length - 1)) * (w - 16) + 8;
      const py = h - 10 - (vals[i] / 28) * (h - 22);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    if (fill) {
      ctx.lineTo(w - 8, h - 8);
      ctx.lineTo(8, h - 8);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.beginPath();
      for (let i = 0; i < vals.length; i++) {
        const px = (i / (vals.length - 1)) * (w - 16) + 8;
        const py = h - 10 - (vals[i] / 28) * (h - 22);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
    }
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  trace(p95, '#60a5fa', 'rgba(96, 165, 250, 0.16)');
  trace(p50, '#34d399', 'rgba(52, 211, 153, 0.14)');
}

function parseCssColor(str) {
  if (!str) return null;
  const s = String(str).trim();
  const rgb = /^rgba?\\(\\s*(\\d+(?:\\.\\d+)?)\\s*,\\s*(\\d+(?:\\.\\d+)?)\\s*,\\s*(\\d+(?:\\.\\d+)?)(?:\\s*,\\s*(\\d+(?:\\.\\d+)?))?\\s*\\)$/i.exec(s);
  if (rgb) return { r: +rgb[1], g: +rgb[2], b: +rgb[3], a: rgb[4] !== undefined ? +rgb[4] : 1 };
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s);
  if (hex) {
    let h = hex[1];
    if (h.length === 3) h = h[0]+h[0]+h[1]+h[1]+h[2]+h[2];
    return { r: parseInt(h.slice(0,2),16), g: parseInt(h.slice(2,4),16), b: parseInt(h.slice(4,6),16), a: 1 };
  }
  return null;
}

function relLuma(c) {
  const ch = [c.r, c.g, c.b].map((v) => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

function wcagContrast(fg, bg) {
  const l1 = relLuma(fg), l2 = relLuma(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function effectiveBg(el) {
  let cur = el;
  while (cur && cur.nodeType === 1) {
    const cs = getComputedStyle(cur);
    const c = parseCssColor(cs.backgroundColor);
    if (c && c.a > 0.1) return c;
    cur = cur.parentElement;
  }
  return { r: 22, g: 26, b: 35, a: 1 };
}

function selectorOf(el) {
  if (el.id) return el.tagName.toLowerCase() + '#' + el.id;
  const cls = el.className && typeof el.className === 'string'
    ? '.' + el.className.trim().split(/\\s+/).join('.') : '';
  return el.tagName.toLowerCase() + cls;
}

function auditOwnCompartment() {
  const issues = [];
  const all = Array.from(document.body.querySelectorAll('*'));
  const textLeaves = [];
  let checkedTextNodes = 0;

  for (const el of all) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;

    if (cs.overflow === 'hidden' || cs.overflowX === 'hidden') {
      let maxRight = r.right;
      for (const ch of el.children) {
        const cr = ch.getBoundingClientRect();
        if (cr.right > maxRight) maxRight = cr.right;
      }
      const overflowX = Math.max(el.scrollWidth - el.clientWidth, maxRight - r.right);
      if (overflowX > 4) {
        issues.push({
          kind: 'overflow-clip',
          severity: 'error',
          selector: selectorOf(el),
          message: 'Container ' + selectorOf(el) + ' clips child content horizontally by ' + Math.round(overflowX) + 'px (overflow: hidden)',
          overflowX: Math.round(overflowX),
          rect: { x: r.left, y: r.top, width: r.width, height: r.height },
        });
      }
    }

    const hasDirectText = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim().length > 0);
    if (hasDirectText) {
      checkedTextNodes++;
      textLeaves.push({ el, rect: r, sel: selectorOf(el) });
      const fg = parseCssColor(cs.color);
      const bg = effectiveBg(el);
      if (fg && bg) {
        const ratio = wcagContrast(fg, bg);
        if (ratio < 4.5) {
          issues.push({
            kind: 'text-contrast',
            severity: 'error',
            selector: selectorOf(el),
            message: 'Text contrast WCAG ' + ratio.toFixed(2) + ':1 is below 4.5:1 (' + cs.color + ' on rgb(' + bg.r + ',' + bg.g + ',' + bg.b + '))',
            wcag: Number(ratio.toFixed(2)),
            fg: cs.color,
            bg: 'rgb(' + bg.r + ',' + bg.g + ',' + bg.b + ')',
            rect: { x: r.left, y: r.top, width: r.width, height: r.height },
          });
        }
      }
    }
  }

  for (let i = 0; i < textLeaves.length; i++) {
    for (let j = i + 1; j < textLeaves.length; j++) {
      const a = textLeaves[i], b = textLeaves[j];
      if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
      const ix = Math.max(0, Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left));
      const iy = Math.max(0, Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top));
      const area = ix * iy;
      if (area > 24) {
        issues.push({
          kind: 'overlap',
          severity: 'error',
          selector: b.sel,
          otherSelector: a.sel,
          message: 'Element ' + b.sel + ' overlaps ' + a.sel + ' by ' + Math.round(area) + ' px^2',
          rect: { x: b.rect.left, y: b.rect.top, width: b.rect.width, height: b.rect.height },
        });
      }
    }
  }

  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;
  const score = Math.max(0, 100 - errorCount * 15 - warningCount * 5);
  return {
    ok: errorCount === 0 && warningCount === 0,
    score,
    errorCount,
    warningCount,
    checkedTextNodes,
    checkedElements: all.length,
    issues,
  };
}

function runSelfAudit(reason) {
  try {
    drawSparkline();
    const rep = auditOwnCompartment();
    const payload = {
      seq: ++auditSeq,
      reason: reason || 'auto',
      slug: 'dashboard-buggy',
      appId: bro.app.id,
      ok: !!rep.ok,
      score: rep.score,
      errorCount: rep.errorCount,
      warningCount: rep.warningCount,
      checkedTextNodes: rep.checkedTextNodes,
      checkedElements: rep.checkedElements,
      viewport: { width: window.innerWidth, height: window.innerHeight },
      issues: rep.issues,
    };
    const st = document.getElementById('dash-status');
    if (st) {
      st.textContent = payload.ok
        ? 'Compartment audit PASS — score ' + payload.score + '/100 (0 defects)'
        : 'Compartment audit found ' + payload.issues.length + ' defect(s) — score ' + payload.score + '/100';
    }
    if (bro.app && bro.app.host && typeof bro.app.host.reportAudit === 'function') {
      bro.app.host.reportAudit(payload);
    } else if (window.parent && typeof window.parent.postMessage === 'function') {
      window.parent.postMessage({ type: 'audit-result', payload }, '*');
    }
  } catch (err) {
    if (bro.app && bro.app.host && typeof bro.app.host.notify === 'function') {
      bro.app.host.notify('audit-error', String(err));
    }
  }
}

window.addEventListener('message', (e) => {
  const d = e.data;
  if (d && d.cmd === 'audit') runSelfAudit('host-cmd');
});

const btn = document.getElementById('cta-deploy');
if (btn) {
  btn.addEventListener('click', () => {
    const st = document.getElementById('dash-status');
    if (st) st.textContent = 'Deployment triggered from isolated guest compartment.';
    if (bro.app && bro.app.host && typeof bro.app.host.notify === 'function') {
      bro.app.host.notify('deploy', 'Deploy Production Release clicked');
    }
  });
}

drawSparkline();
setTimeout(() => runSelfAudit('boot'), 50);
`,
};
