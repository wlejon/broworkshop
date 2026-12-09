// src/delta_sync.js — Mode 3: Resumable BRCA Delta-Sync Simulator
import { $, h, clear, readout, logView, fmtBytes } from "/lib/kit/index.js";

export function createDeltaSync(app, paths, storePrimary, vault) {
  const fs = require("fs");
  const log = logView("#sync-log", { max: 80 });

  const kv = readout("#sync-kv", {
    result: "Sync status",
    manifests: "Manifests sent",
    requested: "Chunks requested",
    received: "Chunks received",
    bytes: "Wire bytes",
    redundant: "Redundant chunks",
  });

  let storeReplica = openFreshReplica();
  let activeRoot = "";
  let partialSet = new Set(); // landed pre-drop (before resume)
  let cachedSet = new Set();  // already present before resume -> SKIPPED on resume!
  let resumedSet = new Set(); // newly transferred during resume
  let redundantCount = 0;
  let lastStats = null;
  let lastPhase = "Idle";

  function openFreshReplica() {
    fs.rmSync(paths.replicaDir, { recursive: true, force: true });
    fs.mkdirSync(paths.replicaDir, { recursive: true });
    return bro.cas.openStore(paths.replicaDir);
  }

  function refreshRoots() {
    const sel = $("#sel-sync-root");
    const snaps = vault.getSnapshots().filter((s) => storePrimary.hasChunk(s.hash));
    clear(sel);
    for (const s of snaps) {
      sel.appendChild(h("option", { value: s.hash }, `${s.name} (${s.hash.slice(0, 10)}…)`));
    }
    if (snaps.length) {
      if (!snaps.some((s) => s.hash === activeRoot)) {
        activeRoot = snaps[snaps.length - 1].hash;
      }
      sel.value = activeRoot;
    } else {
      activeRoot = "";
    }
    renderGrids();
  }

  function reachableObjects(rootHash) {
    if (!rootHash || !storePrimary.hasChunk(rootHash)) return [];
    const info = storePrimary.inspectManifest(rootHash);
    if (!info) return [];
    const manifestSet = new Set([rootHash]);
    for (const e of (info.entries || [])) {
      if (e.kind === "MultiChunkRegular" || e.kind === "Directory") {
        manifestSet.add(e.hash);
      }
    }
    return (info.reachableHashes || []).map((hash, i) => ({
      idx: i,
      hash,
      isManifest: manifestSet.has(hash),
      size: storePrimary.chunkSize(hash) || 0,
    }));
  }

  function renderGrids() {
    const objs = reachableObjects(activeRoot);
    const gridA = $("#sync-grid-a");
    const gridB = $("#sync-grid-b");
    clear(gridA);
    clear(gridB);

    let haveCount = 0;
    let cachedCount = 0;
    let resumedCount = 0;

    for (const o of objs) {
      const tileA = h("div", { className: "cas-tile " + (o.isManifest ? "manifest" : "present") },
        h("span.t-kind", null, o.isManifest ? "MANIFEST" : `CHUNK #${o.idx}`),
        h("span.t-hash", null, o.hash.slice(0, 8))
      );
      gridA.appendChild(tileA);

      const has = storeReplica.hasChunk(o.hash);
      if (has) haveCount++;
      let cls = "cas-tile missing";
      let badge = "MISSING";
      if (has) {
        if (cachedSet.has(o.hash)) {
          cls = "cas-tile cached";
          badge = "CACHED";
          cachedCount++;
        } else if (resumedSet.has(o.hash)) {
          cls = "cas-tile resumed";
          badge = "RESUMED";
          resumedCount++;
        } else if (partialSet.has(o.hash)) {
          cls = "cas-tile partial";
          badge = "PRE-DROP";
        } else {
          cls = "cas-tile " + (o.isManifest ? "manifest" : "present");
          badge = o.isManifest ? "MANIFEST" : "SYNCED";
        }
      }
      const tileB = h("div", { className: cls },
        h("span.t-kind", null, badge),
        h("span.t-hash", null, has ? o.hash.slice(0, 8) : "--------")
      );
      gridB.appendChild(tileB);
    }

    const total = objs.length;
    const cov = total > 0 ? Math.round((haveCount / total) * 100) : 0;
    $("#kpi-sync-cov").textContent = `${cov}%`;
    $("#kpi-sync-have").textContent = `${haveCount} / ${total} (${cachedCount} cached, ${resumedCount} resumed)`;
    $("#sync-a-count").textContent = `${total} objs`;
    $("#sync-b-count").textContent = `${haveCount} / ${total}`;
    $("#sync-b-count").className = "k-badge " + (haveCount === total && total > 0 ? "ok" : haveCount > 0 ? "warn" : "");

    if (lastStats) {
      $("#kpi-sync-req").textContent = String(lastStats.chunksRequested);
      $("#kpi-sync-recv").textContent = `${lastStats.chunksReceived} received`;
      $("#kpi-sync-dup").textContent = String(redundantCount);
      $("#kpi-sync-bytes").textContent = fmtBytes(lastStats.bytesTransferred);
      $("#kpi-sync-status").textContent = lastPhase;

      kv.set({
        result: lastStats.ok ? "COMPLETE (ok=true)" : "INTERRUPTED (ok=false)",
        manifests: String(lastStats.manifestsTransferred),
        requested: String(lastStats.chunksRequested),
        received: String(lastStats.chunksReceived),
        bytes: fmtBytes(lastStats.bytesTransferred),
        redundant: `${redundantCount} re-downloads`,
      });
    } else {
      kv.set({
        result: "Ready",
        manifests: "0",
        requested: "0",
        received: "0",
        bytes: "0 B",
        redundant: "0 re-downloads",
      });
    }
  }

  function syncWithDrop(maxFrames = 6) {
    if (!activeRoot) return null;
    const before = new Set(storeReplica.listChunks());
    const stats = storePrimary.syncTo(storeReplica, activeRoot, { maxFrames });
    const after = storeReplica.listChunks();
    for (const hsh of after) {
      if (!before.has(hsh)) partialSet.add(hsh);
    }
    lastStats = stats;
    lastPhase = stats.ok ? "Completed within limit" : `Dropped @ ${maxFrames} frames`;
    $("#sync-wire-icon").textContent = stats.ok ? "✓" : "⚡";
    $("#sync-wire-label").textContent = stats.ok ? "Synced" : "Dropped!";
    log.add(
      `Drop sync (maxFrames=${maxFrames}): ok=${stats.ok}, manifests=${stats.manifestsTransferred}, req=${stats.chunksRequested}, recv=${stats.chunksReceived}, ${fmtBytes(stats.bytesTransferred)}`,
      stats.ok ? "ok" : "warn"
    );
    app.status.warn(`Interrupted sync landed ${stats.chunksReceived} chunks + ${stats.manifestsTransferred} manifests before drop`);
    renderGrids();
    return stats;
  }

  function resumeSync() {
    if (!activeRoot) return null;
    const before = new Set(storeReplica.listChunks());
    const objs = reachableObjects(activeRoot);
    const missingBefore = objs.filter((o) => !before.has(o.hash)).length;

    // Any object already in Replica B before Resume is CACHED · SKIPPED ON RESUME
    cachedSet.clear();
    resumedSet.clear();
    for (const o of objs) {
      if (before.has(o.hash)) cachedSet.add(o.hash);
    }

    const stats = storePrimary.syncTo(storeReplica, activeRoot);
    const after = storeReplica.listChunks();
    for (const hsh of after) {
      if (!before.has(hsh)) resumedSet.add(hsh);
    }
    if (stats.chunksRequested > missingBefore) {
      redundantCount += stats.chunksRequested - missingBefore;
    }

    lastStats = stats;
    lastPhase = stats.chunksRequested === 0 ? "Up-to-date (0 req)" : "Resumed cleanly";
    $("#sync-wire-icon").textContent = "✓";
    $("#sync-wire-label").textContent = stats.chunksRequested === 0 ? "0 Delta" : "Resumed";
    log.add(
      `Resume sync: ok=${stats.ok}, skipped=${cachedSet.size} cached, requested=${stats.chunksRequested} (missing was ${missingBefore}), received=${stats.chunksReceived}, ${fmtBytes(stats.bytesTransferred)}`,
      "ok"
    );
    app.status.ok(
      stats.chunksRequested === 0
        ? "Replica B already synchronized (0 chunks requested)"
        : `Resumed sync: skipped ${cachedSet.size} cached, fetched ${stats.chunksReceived} missing (0 redundant)`
    );
    renderGrids();
    return stats;
  }

  function resetReplica() {
    storeReplica = openFreshReplica();
    partialSet.clear();
    cachedSet.clear();
    resumedSet.clear();
    redundantCount = 0;
    lastStats = null;
    lastPhase = "Replica reset";
    $("#sync-wire-icon").textContent = "→";
    $("#sync-wire-label").textContent = "BRCA Wire";
    log.add("Cleared Replica Store B to empty state");
    app.status.ok("Replica Store B cleared");
    renderGrids();
  }

  $("#sel-sync-root").addEventListener("change", (e) => {
    activeRoot = e.target.value;
    renderGrids();
  });
  $("#btn-sync-drop").addEventListener("click", () => syncWithDrop(6));
  $("#btn-sync-resume").addEventListener("click", resumeSync);
  $("#btn-sync-reset").addEventListener("click", resetReplica);

  refreshRoots();

  return {
    refreshRoots,
    syncWithDrop,
    resumeSync,
    resetReplica,
    getState: () => {
      const objs = reachableObjects(activeRoot);
      const have = objs.filter((o) => storeReplica.hasChunk(o.hash)).length;
      return {
        activeRoot,
        totalObjects: objs.length,
        replicaObjects: have,
        cachedObjects: cachedSet.size,
        resumedObjects: resumedSet.size,
        redundantCount,
        lastStats,
        lastPhase,
      };
    },
  };
}
