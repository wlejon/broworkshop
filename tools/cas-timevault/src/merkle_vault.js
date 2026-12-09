// src/merkle_vault.js — Mode 2: Merkle Time-Vault, Deduplication DAG & Mark-and-Sweep GC
import { $, h, clear, logView, fmtBytes } from "/lib/kit/index.js";

const INGEST_OPTS = {
  chunkThreshold: 8192,
  minSize: 4096,
  avgSize: 16384,
  maxSize: 65536,
  normalization: 1,
};

function makeBinaryPalette(size = 160 * 1024) {
  const buf = new Uint8Array(size);
  let s = 0x9e3779b9;
  for (let i = 0; i < size; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    buf[i] = (s >>> 24) & 0xff;
  }
  return buf;
}

function fmtSignedBytes(delta) {
  const sign = delta > 0 ? "+" : delta < 0 ? "-" : "";
  return sign + fmtBytes(Math.abs(delta));
}

export function createMerkleVault(app, paths, storePrimary, onVaultChanged) {
  const fs = require("fs");
  const path = require("path");
  const canvas = $("#canvas-dag");
  const ctx = canvas.getContext("2d");
  const log = logView("#vault-log", { max: 80 });

  const workDir = paths.workDir;
  const checkoutDir = paths.checkoutDir;

  let snapSeq = 0;
  let materialRev = 1;
  let fxRev = 0;
  let spliceCount = 0;
  let snapshots = []; // { name, hash, pinned, logicalBytes, fileCount, info }
  let selectedSnap = null;
  let diffFromName = "";
  let diffToName = "";
  let lastDiff = null;
  let lastGC = { chunksReclaimed: 0, bytesReclaimed: 0, chunksKept: 0, bytesKept: 0 };
  let lastCheckout = null;
  let dirtyWorkspace = false;
  let dagHitboxes = [];
  let inspectedNode = null;

  function seedWorkspace() {
    fs.rmSync(workDir, { recursive: true, force: true });
    fs.mkdirSync(workDir, { recursive: true });

    const worldJson = JSON.stringify({
      scene: "vault_citadel",
      materialRev,
      roughness: 0.42,
      metallic: 0.15,
      albedo: [0.22, 0.56, 0.78],
    }, null, 2);

    const shaderBk = [
      "// terrain shading kernel",
      "@knob const EXPOSURE: f32 = 1.15;",
      "@kernel @grid(2)",
      "fn shade(g: grid<2>, out: write_store<f32, 2>) {",
      "  out[g.x(), g.y()] = EXPOSURE * 0.5;",
      "}",
      "",
    ].join("\n");

    const manifestTxt = [
      "CAS Time-Vault Workspace",
      "Files: world.json, shader.bk, palette.bin (160 KB), manifest.txt",
      "Chunk threshold: 8 KB (FastCDC avg 16 KB)",
      "",
    ].join("\n");

    fs.writeFileSync(path.join(workDir, "world.json"), worldJson);
    fs.writeFileSync(path.join(workDir, "shader.bk"), shaderBk);
    fs.writeFileSync(path.join(workDir, "palette.bin"), Buffer.from(makeBinaryPalette(160 * 1024)));
    fs.writeFileSync(path.join(workDir, "manifest.txt"), manifestTxt);
    dirtyWorkspace = true;
  }

  function workspaceFiles() {
    if (!fs.existsSync(workDir)) return [];
    return fs.readdirSync(workDir).sort();
  }

  function mutateJson() {
    materialRev++;
    const p = path.join(workDir, "world.json");
    const doc = {
      scene: "vault_citadel",
      materialRev,
      roughness: Number((0.25 + ((materialRev * 13) % 60) / 100).toFixed(2)),
      metallic: Number((0.1 + ((materialRev * 7) % 50) / 100).toFixed(2)),
      albedo: [0.18 + (materialRev % 5) * 0.08, 0.52, 0.84],
    };
    fs.writeFileSync(p, JSON.stringify(doc, null, 2));
    dirtyWorkspace = true;
    log.add(`Edited world.json (materialRev=${materialRev})`, "ok");
    app.status.ok(`Workspace dirty: tweaked world.json (rev ${materialRev})`);
  }

  function mutateSplicePalette() {
    const p = path.join(workDir, "palette.bin");
    let src = fs.existsSync(p) ? new Uint8Array(fs.readFileSync(p)) : makeBinaryPalette(160 * 1024);
    const ins = 64;
    const off = 1024;
    const next = new Uint8Array(src.length + ins);
    next.set(src.subarray(0, Math.min(off, src.length)), 0);
    spliceCount++;
    for (let i = 0; i < ins; i++) next[off + i] = ((i * 29 + spliceCount * 11) & 0xff);
    next.set(src.subarray(Math.min(off, src.length)), off + ins);
    fs.writeFileSync(p, Buffer.from(next));
    dirtyWorkspace = true;
    log.add(`Spliced +64B at offset 1024 into palette.bin (${fmtBytes(next.length)})`, "ok");
    app.status.ok("Workspace dirty: spliced 64B into palette.bin");
  }

  function mutateAddFx() {
    fxRev++;
    const p = path.join(workDir, "fx.bk");
    const src = `// Bloom FX pass rev ${fxRev}\n@knob const BLOOM: f32 = ${(0.25 + fxRev * 0.1).toFixed(2)};\n`;
    fs.writeFileSync(p, src);
    dirtyWorkspace = true;
    log.add(`Wrote fx.bk (rev ${fxRev})`, "ok");
    app.status.ok(`Workspace dirty: wrote fx.bk (rev ${fxRev})`);
  }

  function mutateDeletePalette() {
    const p = path.join(workDir, "palette.bin");
    if (fs.existsSync(p)) {
      fs.rmSync(p, { force: true });
      dirtyWorkspace = true;
      log.add("Deleted palette.bin from workspace", "warn");
      app.status.warn("Workspace dirty: deleted palette.bin");
    } else {
      log.add("palette.bin already absent in workspace", "warn");
    }
  }

  function computeLogicalBytes(info) {
    if (!info || !info.entries) return 0;
    let sum = 0;
    for (const e of info.entries) sum += e.size || 0;
    return sum;
  }

  function computeSelectedDiff() {
    const fromSnap = snapshots.find((s) => s.name === diffFromName);
    const toSnap = snapshots.find((s) => s.name === diffToName);
    if (!fromSnap || !toSnap || !storePrimary.hasChunk(fromSnap.hash) || !storePrimary.hasChunk(toSnap.hash)) {
      lastDiff = null;
      return;
    }
    const data = storePrimary.diff(fromSnap.hash, toSnap.hash);
    const fromMap = new Map((fromSnap.info && fromSnap.info.entries || []).map((e) => [e.name, e.size || 0]));
    const toMap = new Map((toSnap.info && toSnap.info.entries || []).map((e) => [e.name, e.size || 0]));
    const fileDeltas = {};
    for (const f of [...data.addedFiles, ...data.modifiedFiles, ...data.deletedFiles]) {
      fileDeltas[f] = (toMap.get(f) || 0) - (fromMap.get(f) || 0);
    }
    lastDiff = {
      from: fromSnap.name,
      to: toSnap.name,
      byteDelta: toSnap.logicalBytes - fromSnap.logicalBytes,
      fileDeltas,
      data,
    };
  }

  function commitSnapshot() {
    snapSeq++;
    const name = `v${snapSeq}`;
    const rootHash = storePrimary.ingestDir(workDir, INGEST_OPTS);
    storePrimary.registerRoot(name, rootHash);
    const info = storePrimary.inspectManifest(rootHash);
    const entry = {
      name,
      hash: rootHash,
      pinned: true,
      logicalBytes: computeLogicalBytes(info),
      fileCount: (info && info.entries) ? info.entries.length : 0,
      info,
    };

    const prev = snapshots.length ? snapshots[snapshots.length - 1] : null;
    snapshots.push(entry);
    selectedSnap = name;
    dirtyWorkspace = false;

    if (prev) {
      diffFromName = prev.name;
      diffToName = name;
    } else {
      diffFromName = name;
      diffToName = name;
    }
    computeSelectedDiff();

    inspectedNode = {
      kind: "ROOT",
      name,
      hash: rootHash,
      size: entry.logicalBytes,
      detail: `${entry.fileCount} files · pinned`,
    };

    log.add(`Committed ${name} → ${rootHash.slice(0, 12)}… (${entry.fileCount} files, ${fmtBytes(entry.logicalBytes)})`, "ok");
    app.status.ok(`Committed snapshot ${name} (${rootHash.slice(0, 10)}…)`);
    refreshUI();
    if (onVaultChanged) onVaultChanged();
    return entry;
  }

  function checkoutSnapshot(name) {
    const s = snapshots.find((x) => x.name === name);
    if (!s) return null;
    if (!storePrimary.hasChunk(s.hash)) {
      log.add(`Cannot checkout ${name}: root was reclaimed by GC`, "err");
      return null;
    }
    const target = path.join(checkoutDir, name);
    fs.rmSync(target, { recursive: true, force: true });
    const stats = storePrimary.checkoutDir(s.hash, target);
    fs.rmSync(workDir, { recursive: true, force: true });
    storePrimary.checkoutDir(s.hash, workDir);
    selectedSnap = name;
    dirtyWorkspace = false;
    lastCheckout = { name, target, stats, files: fs.readdirSync(target).sort() };
    log.add(`Restored ${name}: ${stats.filesCreated} files (${fmtBytes(stats.totalBytes)})`, "ok");
    app.status.ok(`Checked out ${name} (${stats.filesCreated} files, ${fmtBytes(stats.totalBytes)})`);
    refreshUI();
    return lastCheckout;
  }

  function unpinRoot(name) {
    const s = snapshots.find((x) => x.name === name);
    if (!s || !s.pinned) return false;
    const ok = storePrimary.unregisterRoot(name);
    if (ok) {
      s.pinned = false;
      log.add(`Unpinned root ${name} (chunks now eligible for GC if unshared)`, "warn");
      app.status.warn(`Unpinned root ${name} — run GC to reclaim orphaned chunks`);
      refreshUI();
      if (onVaultChanged) onVaultChanged();
    }
    return ok;
  }

  function runGC() {
    const stats = storePrimary.collectGarbage();
    lastGC = stats;
    snapshots = snapshots.filter((s) => s.pinned || storePrimary.hasChunk(s.hash));
    if (!snapshots.some((s) => s.name === diffFromName) && snapshots.length) {
      diffFromName = snapshots[0].name;
    }
    if (!snapshots.some((s) => s.name === diffToName) && snapshots.length) {
      diffToName = snapshots[snapshots.length - 1].name;
    }
    computeSelectedDiff();
    log.add(
      `Mark-and-sweep GC: reclaimed ${stats.chunksReclaimed} chunks (${fmtBytes(stats.bytesReclaimed)}), kept ${stats.chunksKept} (${fmtBytes(stats.bytesKept)})`,
      stats.chunksReclaimed > 0 ? "ok" : "warn"
    );
    app.status.ok(`GC reclaimed ${stats.chunksReclaimed} chunks (${fmtBytes(stats.bytesReclaimed)})`);
    refreshUI();
    if (onVaultChanged) onVaultChanged();
    return stats;
  }

  function setDiffPair(fromName, toName) {
    if (fromName) diffFromName = fromName;
    if (toName) diffToName = toName;
    computeSelectedDiff();
    renderDiff();
  }

  function inspectNode(node) {
    inspectedNode = node;
    renderNodeInspector();
    drawDag();
  }

  function renderNodeInspector() {
    if (!inspectedNode) return;
    const pill = $("#dag-insp-kind");
    pill.textContent = inspectedNode.kind;
    pill.className = "cas-pill " + (
      inspectedNode.kind === "CHUNK" ? "add"
        : inspectedNode.kind === "FILE" ? "mod"
        : inspectedNode.kind === "ORPHAN" ? "del"
        : "info"
    );
    $("#dag-insp-name").textContent = inspectedNode.name;
    $("#dag-insp-size").textContent = `${fmtBytes(inspectedNode.size || 0)}${inspectedNode.detail ? " · " + inspectedNode.detail : ""}`;
    $("#dag-insp-hash").textContent = inspectedNode.hash || "—";
  }

  function getStoreMetrics() {
    const allChunks = storePrimary.listChunks();
    let physicalBytes = 0;
    for (const hsh of allChunks) {
      physicalBytes += storePrimary.chunkSize(hsh) || 0;
    }
    let logicalBytes = 0;
    for (const s of snapshots) {
      if (s.pinned) logicalBytes += s.logicalBytes;
    }
    const ratio = physicalBytes > 0 ? Math.max(1, logicalBytes / physicalBytes) : 1;
    const savedPct = logicalBytes > 0 ? Math.max(0, (1 - physicalBytes / logicalBytes) * 100) : 0;
    return {
      logicalBytes,
      physicalBytes,
      storedChunks: allChunks.length,
      pinnedCount: snapshots.filter((s) => s.pinned).length,
      ratio,
      savedPct,
    };
  }

  function renderSnapList() {
    const list = $("#vault-snap-list");
    clear(list);
    for (const s of snapshots) {
      const cls = "cas-item" + (selectedSnap === s.name ? " active" : "") + (!s.pinned ? " unpinned" : "");
      const btnRestore = h("button.small", { onclick: () => checkoutSnapshot(s.name) }, "Checkout");
      const btnUnpin = h("button.small.danger", {
        disabled: !s.pinned,
        onclick: () => unpinRoot(s.name),
      }, s.pinned ? "Unpin" : "Unpinned");

      const item = h("div", { className: cls },
        h("div.cas-item-head", null,
          h("strong", null, s.name),
          h("span.cas-hash", null, s.hash.slice(0, 10) + "…"),
          h("span", { className: "cas-pill " + (s.pinned ? "info" : "del") }, s.pinned ? "PINNED" : "ORPHAN")
        ),
        h("div.cas-item-head", null,
          h("span.dim", null, `${s.fileCount} files · ${fmtBytes(s.logicalBytes)}`),
          h("div.k-row", { style: { gap: "4px" } }, btnRestore, btnUnpin)
        )
      );
      list.appendChild(item);
    }
  }

  function renderDiffPickers() {
    const selFrom = $("#sel-diff-from");
    const selTo = $("#sel-diff-to");
    clear(selFrom);
    clear(selTo);
    for (const s of snapshots) {
      selFrom.appendChild(h("option", { value: s.name }, `${s.name} (${s.hash.slice(0, 6)})`));
      selTo.appendChild(h("option", { value: s.name }, `${s.name} (${s.hash.slice(0, 6)})`));
    }
    if (snapshots.some((s) => s.name === diffFromName)) selFrom.value = diffFromName;
    if (snapshots.some((s) => s.name === diffToName)) selTo.value = diffToName;
  }

  function renderDiff() {
    renderDiffPickers();
    const box = $("#vault-diff-box");
    clear(box);
    if (!lastDiff || snapshots.length < 2) {
      box.appendChild(h("span.dim", null, "Mutate workspace and commit v2 to diff snapshots."));
      return;
    }
    const d = lastDiff.data;
    box.appendChild(h("div.cas-diff-row", null,
      h("strong", null, `${lastDiff.from} → ${lastDiff.to}`),
      h("span.cas-pill.info", null, `${d.neededChunks.length} new chunks`),
      h("span.dim", null, fmtSignedBytes(lastDiff.byteDelta))
    ));
    if (d.empty) {
      box.appendChild(h("div.dim", null, "No changes (identical root hash)"));
      return;
    }
    for (const f of d.addedFiles) {
      box.appendChild(h("div.cas-diff-row", null,
        h("span.cas-pill.add", null, "ADD"),
        h("span", null, f),
        h("span.dim", { style: { marginLeft: "auto" } }, fmtSignedBytes(lastDiff.fileDeltas[f] || 0))
      ));
    }
    for (const f of d.modifiedFiles) {
      box.appendChild(h("div.cas-diff-row", null,
        h("span.cas-pill.mod", null, "MOD"),
        h("span", null, f),
        h("span.dim", { style: { marginLeft: "auto" } }, fmtSignedBytes(lastDiff.fileDeltas[f] || 0))
      ));
    }
    for (const f of d.deletedFiles) {
      box.appendChild(h("div.cas-diff-row", null,
        h("span.cas-pill.del", null, "DEL"),
        h("span", null, f),
        h("span.dim", { style: { marginLeft: "auto" } }, fmtSignedBytes(lastDiff.fileDeltas[f] || 0))
      ));
    }
  }

  function drawDag() {
    const w = canvas.clientWidth;
    const hgt = canvas.clientHeight;
    if (!(w > 20 && hgt > 20)) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(hgt * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(hgt * dpr);
    }
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, hgt);
    ctx.fillStyle = "#0b0f17";
    ctx.fillRect(0, 0, w, hgt);

    dagHitboxes = [];

    const roots = snapshots.slice(-5);
    const dirMap = new Map();
    const fileMap = new Map();
    const chunkRefCount = new Map();
    const chunkOrder = [];
    const seenChunk = new Set();
    const edgesRF = [];
    const edgesFC = [];

    for (const s of roots) {
      const info = storePrimary.inspectManifest(s.hash);
      if (!info) continue;
      if (!dirMap.has(s.hash)) dirMap.set(s.hash, { hash: s.hash, names: [], info, pinned: false, size: storePrimary.chunkSize(s.hash) || 0 });
      const dm = dirMap.get(s.hash);
      dm.names.push(s.name);
      if (s.pinned) dm.pinned = true;

      for (const e of (info.entries || [])) {
        edgesRF.push([s.hash, e.hash]);
        if (!fileMap.has(e.hash)) {
          const finfo = e.kind === "MultiChunkRegular" ? storePrimary.inspectManifest(e.hash) : null;
          const chunks = finfo && finfo.chunks ? finfo.chunks.map((c) => c.hash) : [e.hash];
          fileMap.set(e.hash, { hash: e.hash, name: e.name, kind: e.kind, size: e.size, chunks });
        }
        const fm = fileMap.get(e.hash);
        for (const ch of fm.chunks) {
          edgesFC.push([e.hash, ch]);
          if (!seenChunk.has(ch)) { seenChunk.add(ch); chunkOrder.push(ch); }
          if (s.pinned) chunkRefCount.set(ch, (chunkRefCount.get(ch) || 0) + 1);
        }
      }
    }

    const pinnedReachable = new Set();
    for (const s of snapshots) {
      if (!s.pinned) continue;
      const info = storePrimary.inspectManifest(s.hash);
      if (info && info.reachableHashes) {
        for (const rh of info.reachableHashes) pinnedReachable.add(rh);
      }
    }
    const storeAll = storePrimary.listChunks();
    const orphanChunks = storeAll.filter((ch) => !pinnedReachable.has(ch));
    for (const ch of orphanChunks) {
      if (!seenChunk.has(ch)) { seenChunk.add(ch); chunkOrder.push(ch); }
    }

    const padX = 16;
    const leftGutter = 54;
    const innerW = Math.max(220, w - padX * 2 - leftGutter);
    const yRoot = 32;
    const yDir = Math.max(88, hgt * 0.27);
    const yFile = Math.max(154, hgt * 0.54);
    const yChunk = Math.max(218, hgt * 0.80);

    ctx.fillStyle = "#7c8ea8";
    ctx.font = "600 10px ui-monospace, monospace";
    ctx.fillText("ROOTS", 8, yRoot + 4);
    ctx.fillText("DIRS", 8, yDir + 4);
    ctx.fillText("FILES", 8, yFile + 4);
    ctx.fillText("CHUNKS", 8, yChunk + 4);

    const posRoot = new Map();
    const posDir = new Map();
    const posFile = new Map();
    const posChunk = new Map();

    const spread = (arr, y, map, keyFn) => {
      const n = arr.length;
      for (let i = 0; i < n; i++) {
        const x = padX + leftGutter + ((i + 0.5) / Math.max(1, n)) * innerW;
        map.set(keyFn(arr[i]), { x, y, item: arr[i] });
      }
    };

    spread(roots, yRoot, posRoot, (s) => s.name);
    const dirsArr = Array.from(dirMap.values());
    spread(dirsArr, yDir, posDir, (d) => d.hash);
    const filesArr = Array.from(fileMap.values()).slice(0, 12);
    spread(filesArr, yFile, posFile, (f) => f.hash);
    const maxChunksDraw = Math.min(chunkOrder.length, 28);
    const shownChunks = chunkOrder.slice(0, maxChunksDraw);
    spread(shownChunks, yChunk, posChunk, (ch) => ch);

    const drawCurve = (a, b, stroke, alpha = 0.55) => {
      if (!a || !b) return;
      ctx.save();
      ctx.strokeStyle = stroke;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = 1.35;
      const midY = (a.y + b.y) * 0.5;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y + 13);
      ctx.bezierCurveTo(a.x, midY, b.x, midY, b.x, b.y - 13);
      ctx.stroke();
      ctx.restore();
    };

    for (const s of roots) drawCurve(posRoot.get(s.name), posDir.get(s.hash), s.pinned ? "#38bdf8" : "#f87171", 0.7);
    for (const [dh, fh] of edgesRF) drawCurve(posDir.get(dh), posFile.get(fh), "#fbbf24", 0.45);
    for (const [fh, ch] of edgesFC) {
      const refs = chunkRefCount.get(ch) || 0;
      const col = refs >= 2 ? "#22c55e" : refs === 1 ? "#60a5fa" : "#f87171";
      drawCurve(posFile.get(fh), posChunk.get(ch), col, refs >= 2 ? 0.65 : 0.35);
    }

    const drawPill = (x, y, bw, bh, fill, stroke, text, sub, nodeInfo, dashed = false) => {
      const isSelected = inspectedNode && inspectedNode.hash === nodeInfo.hash && inspectedNode.kind === nodeInfo.kind;
      ctx.save();
      ctx.fillStyle = fill;
      ctx.strokeStyle = isSelected ? "#ffffff" : stroke;
      ctx.lineWidth = isSelected ? 2.2 : 1.5;
      if (dashed) ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.roundRect(x - bw / 2, y - bh / 2, bw, bh, 6);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#f1f5f9";
      ctx.font = "600 10px ui-monospace, monospace";
      ctx.textAlign = "center";
      ctx.fillText(text, x, sub ? y - 2 : y + 4);
      if (sub) {
        ctx.fillStyle = "#cbd5e1";
        ctx.font = "9.5px ui-monospace, monospace";
        ctx.fillText(sub, x, y + 10);
      }
      ctx.restore();
      dagHitboxes.push({ x: x - bw / 2, y: y - bh / 2, w: bw, h: bh, node: nodeInfo });
    };

    for (const [, p] of posRoot) {
      const s = p.item;
      drawPill(
        p.x, p.y, 78, 28,
        s.pinned ? "#0c2d48" : "#3a161c",
        s.pinned ? "#38bdf8" : "#f87171",
        s.name,
        s.pinned ? "pinned" : "orphan",
        { kind: "ROOT", name: s.name, hash: s.hash, size: s.logicalBytes, detail: `${s.fileCount} files · ${s.pinned ? "pinned" : "unpinned"}` },
        !s.pinned
      );
    }

    for (const [hash, p] of posDir) {
      drawPill(
        p.x, p.y, 92, 28, "#10253f", "#60a5fa", "dir", hash.slice(0, 8),
        { kind: "DIR", name: `Dir (${p.item.names.join(", ")})`, hash, size: p.item.size, detail: `${(p.item.info.entries || []).length} entries` }
      );
    }

    // Dynamic width for file boxes so both filename AND sublabel fit with zero overflow/truncation!
    const maxSlotW = Math.max(96, Math.floor(innerW / Math.max(1, filesArr.length)) - 6);
    for (const [hash, p] of posFile) {
      const f = p.item;
      const sub = f.kind === "MultiChunkRegular" ? `${f.chunks.length} chks · ${fmtBytes(f.size)}` : fmtBytes(f.size);
      ctx.font = "600 10px ui-monospace, monospace";
      const nameW = ctx.measureText(f.name).width;
      ctx.font = "9.5px ui-monospace, monospace";
      const subW = ctx.measureText(sub).width;
      const neededW = Math.ceil(Math.max(nameW, subW)) + 18;
      const bw = Math.min(maxSlotW, Math.max(88, neededW));
      drawPill(
        p.x, p.y, bw, 32, "#2b2112", "#fbbf24", f.name, sub,
        { kind: "FILE", name: f.name, hash, size: f.size, detail: f.kind === "MultiChunkRegular" ? `MultiChunk (${f.chunks.length} chunks)` : "Single-chunk file" }
      );
    }

    const chunkW = Math.max(20, Math.min(36, Math.floor(innerW / Math.max(1, shownChunks.length)) - 4));
    for (const [ch, p] of posChunk) {
      const refs = chunkRefCount.get(ch) || 0;
      const isOrphan = !pinnedReachable.has(ch);
      const fill = isOrphan ? "#3f1519" : refs >= 2 ? "#113a23" : "#16243d";
      const stroke = isOrphan ? "#f87171" : refs >= 2 ? "#22c55e" : "#60a5fa";
      const cSize = storePrimary.chunkSize(ch) || 0;
      drawPill(
        p.x, p.y, chunkW, 26, fill, stroke,
        refs >= 2 ? `${refs}×` : (isOrphan ? "!" : "1×"),
        chunkW >= 28 ? ch.slice(0, 3) : "",
        { kind: isOrphan ? "ORPHAN" : "CHUNK", name: `Chunk ${ch.slice(0, 8)}`, hash: ch, size: cSize, detail: isOrphan ? "unreferenced (GC eligible)" : `referenced by ${refs} pinned root(s)` },
        isOrphan
      );
    }

    if (chunkOrder.length > maxChunksDraw) {
      ctx.fillStyle = "#94a3b8";
      ctx.font = "10.5px ui-monospace, monospace";
      ctx.fillText(`+${chunkOrder.length - maxChunksDraw} more physical chunks in store`, padX + leftGutter, yChunk + 26);
    }

    ctx.restore();
  }

  function refreshUI() {
    const m = getStoreMetrics();
    $("#kpi-vault-logical").textContent = fmtBytes(m.logicalBytes);
    $("#kpi-vault-snaps").textContent = `${m.pinnedCount} pinned / ${snapshots.length} total`;
    $("#kpi-vault-physical").textContent = fmtBytes(m.physicalBytes);
    $("#kpi-vault-chunks").textContent = `${m.storedChunks} stored chunks`;
    $("#kpi-vault-dedup").textContent = `${m.ratio.toFixed(2)}x`;
    $("#kpi-vault-saved").textContent = `${m.savedPct.toFixed(1)}% deduplicated`;
    $("#kpi-vault-gc").textContent = `${lastGC.chunksReclaimed} chunks`;
    $("#kpi-vault-gc-bytes").textContent = `${fmtBytes(lastGC.bytesReclaimed)} freed`;

    renderSnapList();
    renderDiff();
    renderNodeInspector();
    drawDag();
  }

  $("#btn-mut-json").addEventListener("click", mutateJson);
  $("#btn-mut-splice").addEventListener("click", mutateSplicePalette);
  $("#btn-mut-add-fx").addEventListener("click", mutateAddFx);
  $("#btn-mut-del-bin").addEventListener("click", mutateDeletePalette);
  $("#btn-commit-snap").addEventListener("click", commitSnapshot);
  $("#btn-run-gc").addEventListener("click", runGC);
  $("#sel-diff-from").addEventListener("change", (e) => setDiffPair(e.target.value, diffToName));
  $("#sel-diff-to").addEventListener("change", (e) => setDiffPair(diffFromName, e.target.value));

  canvas.addEventListener("click", (e) => {
    const r = canvas.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    const hit = dagHitboxes.find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
    if (hit) {
      inspectNode(hit.node);
    }
  });

  seedWorkspace();
  commitSnapshot();

  return {
    mutateJson,
    mutateSplicePalette,
    mutateAddFx,
    mutateDeletePalette,
    commitSnapshot,
    checkoutSnapshot,
    unpinRoot,
    runGC,
    setDiffPair,
    inspectNode,
    redraw: drawDag,
    getSnapshots: () => snapshots.map((s) => ({ name: s.name, hash: s.hash, pinned: s.pinned, fileCount: s.fileCount, logicalBytes: s.logicalBytes })),
    getState: () => ({
      snapshots: snapshots.map((s) => ({ name: s.name, hash: s.hash, pinned: s.pinned, fileCount: s.fileCount, logicalBytes: s.logicalBytes })),
      workspaceFiles: workspaceFiles(),
      dirtyWorkspace,
      diffFromName,
      diffToName,
      lastDiff,
      lastGC,
      lastCheckout,
      inspectedNode,
      metrics: getStoreMetrics(),
    }),
  };
}
