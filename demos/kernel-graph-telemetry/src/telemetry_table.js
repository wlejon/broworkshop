// src/telemetry_table.js — Closed-loop 16-chunk bro.table + ReactiveQuery + TableTimeline + Living Vitals HUD
import { $, h, clear, readout } from "/lib/kit/index.js";
import { createLivingVitalsPanel } from "/lib/living-table/living-hud.js";
import { SENSOR_W, SENSOR_H, SENSOR_COUNT } from "/app/src/gpu_pipeline.js";

const CHUNK_ROWS = bro.table.CHUNK_ROWS || 4096;
const TILE_GRID = 4; // 4x4 = 16 spatial chunks!
const NUM_CHUNKS = TILE_GRID * TILE_GRID;
const ZONES = ["NW", "NE", "SW", "SE"];

// Map sensor (sx, sy) in 32x32 grid to one of 16 spatial tile chunks (4x4 grid, each 4,096 rows).
// Each tile owns an 8x8 block (64 live sensors). Localized fluid activity in NW touches only 1-4 of
// 16 chunks, driving 75%-94% genuine ReactiveQuery chunk reuse!
function sensorToRow(sx, sy) {
  const tx = sx >> 3; // 0..3
  const ty = sy >> 3; // 0..3
  const tileChunk = ty * TILE_GRID + tx; // 0..15
  const lx = sx & 7;
  const ly = sy & 7;
  return tileChunk * CHUNK_ROWS + ly * 8 + lx;
}

function tileToZone(tx, ty) {
  const qx = tx >= 2 ? 1 : 0;
  const qy = ty >= 2 ? 1 : 0;
  return ZONES[qy * 2 + qx];
}

export function createTelemetryTable(app) {
  const q = bro.table;
  const fs = require("fs");
  const path = require("path");

  const vitalsHost = $("#living-vitals-host");
  const vitals = createLivingVitalsPanel(vitalsHost);
  const badgeLabels = ["gpu writeback", "reactive chunks", "jit groupBy"];
  const badges = vitalsHost.querySelectorAll(".living-badge-row .k-badge");
  for (let i = 0; i < badgeLabels.length && i < badges.length; i++) {
    if (!badges[i].textContent.trim()) badges[i].textContent = badgeLabels[i];
  }

  const reactiveKv = readout("#reactive-kv", {
    hotspots: "Hotspot cells",
    chunks: "Dirty / reused",
    reusePct: "Chunk reuse",
    peak: "Peak energy",
    vort: "Peak vorticity",
    updated: "Cells updated",
  });

  // Build 16-chunk columnar sensor table (16 * 4,096 = 65,536 rows: 4x4 spatial tile chunks)
  const tbl = q.create({
    id: "i32",
    gx: "i32",
    gy: "i32",
    energy: "f32",
    vorticity: "f32",
    zone: "dict",
  });

  const totalRows = NUM_CHUNKS * CHUNK_ROWS;
  const idCol = new Int32Array(totalRows);
  const gxCol = new Int32Array(totalRows);
  const gyCol = new Int32Array(totalRows);
  const eCol = new Float32Array(totalRows);
  const vCol = new Float32Array(totalRows);
  const zoneCol = new Array(totalRows);

  for (let ty = 0; ty < TILE_GRID; ty++) {
    for (let tx = 0; tx < TILE_GRID; tx++) {
      const chunkIdx = ty * TILE_GRID + tx;
      const zName = tileToZone(tx, ty);
      const base = chunkIdx * CHUNK_ROWS;
      for (let i = 0; i < CHUNK_ROWS; i++) {
        const r = base + i;
        idCol[r] = r;
        gxCol[r] = tx * 8 + (i & 7);
        gyCol[r] = ty * 8 + ((i >> 3) & 7);
        eCol[r] = 0;
        vCol[r] = 0;
        zoneCol[r] = zName;
      }
    }
  }

  tbl.insertMany({
    id: idCol,
    gx: gxCol,
    gy: gyCol,
    energy: eCol,
    vorticity: vCol,
    zone: zoneCol,
  });
  tbl.createRangeIndex("energy");

  const prevEnergy = new Float32Array(SENSOR_COUNT);
  const prevVort = new Float32Array(SENSOR_COUNT);

  let threshold = 0.35;
  let version = 0;
  let lastRecomputed = 0;
  let lastReused = NUM_CHUNKS;
  let lastHotspotCount = 0;
  let lastPeakE = 0;
  let lastPeakV = 0;
  let lastUpdatedCells = 0;
  let lastZoneRows = [];
  let lastPlan = { strategy: "jit", simdWidth: 256, ms: 0 };
  let snapshotsShipped = 0;
  let lastCheckpointMmap = null;
  let mappedSnap = null;
  let writebackCount = 0;

  let reactive = null;
  function buildReactiveQuery() {
    if (reactive) { reactive.dispose(); reactive = null; }
    reactive = tbl.query().where(q.gt("energy", threshold)).reactive();
    reactive.onChange((ev) => {
      lastRecomputed = ev.recomputedChunks || 0;
      lastReused = ev.reusedChunks || 0;
      lastHotspotCount = ev.table ? ev.table.stats().rowCount : 0;
    });
    const initRes = reactive.refresh();
    if (initRes && initRes.table) {
      lastHotspotCount = initRes.table.stats().rowCount;
    } else if (initRes && typeof initRes.stats === "function") {
      lastHotspotCount = initRes.stats().rowCount;
    }
  }
  buildReactiveQuery();

  const timeline = q.createTimeline(tbl, { keyframeInterval: 8, maxTicks: 64 });
  const tickHistory = [];
  let tickSeq = 0;
  let scrubbedTick = 0;
  let lastDiffSummary = null;

  function ingestSensors(sensorBuf) {
    let updated = 0;
    let peakE = 0;
    let peakV = 0;
    const eps = 0.012;

    for (let sy = 0; sy < SENSOR_H; sy++) {
      for (let sx = 0; sx < SENSOR_W; sx++) {
        const idx = sy * SENSOR_W + sx;
        const e = sensorBuf[idx * 4];
        const v = sensorBuf[idx * 4 + 1];
        if (e > peakE) peakE = e;
        if (v > peakV) peakV = v;
        if (Math.abs(e - prevEnergy[idx]) > eps || Math.abs(v - prevVort[idx]) > eps) {
          prevEnergy[idx] = e;
          prevVort[idx] = v;
          tbl.updateRow(sensorToRow(sx, sy), { energy: e, vorticity: v });
          updated++;
        }
      }
    }

    lastUpdatedCells = updated;
    lastPeakE = peakE;
    lastPeakV = peakV;
    writebackCount++;

    if (updated > 0) version++;

    if (reactive.dirty()) {
      reactive.refresh();
    }

    const t0 = performance.now();
    const zoneRun = tbl.query()
      .where(q.gt("energy", threshold))
      .groupBy("zone")
      .agg({ cnt: q.count(), avgE: q.avg("energy"), peakE: q.max("energy") })
      .orderBy("peakE", "desc")
      .runWithStats();
    const qMs = Math.max(0.05, performance.now() - t0);

    lastZoneRows = zoneRun.table.toArray();
    lastPlan = {
      strategy: zoneRun.usedSimd ? "simd-jit" : zoneRun.usedJit ? "jit" : "scan",
      simdWidth: zoneRun.simdWidth || (zoneRun.usedRangeIndex ? 0 : 256),
      ms: qMs,
    };

    if (writebackCount % 4 === 0) {
      const snap = tbl.snapshot();
      if (snap) snapshotsShipped++;
    }

    renderDom();
    return { updated, hotspots: lastHotspotCount, recomputed: lastRecomputed, reused: lastReused };
  }

  function captureCheckpoint(label = "snapshot") {
    tickSeq++;
    timeline.commitSnapshot(tickSeq);
    const rec = {
      tick: tickSeq,
      label,
      hotspots: lastHotspotCount,
      peakE: lastPeakE,
    };
    tickHistory.push(rec);
    scrubbedTick = tickSeq;

    const rng = $("#rng-timeline");
    rng.min = String(tickHistory[0].tick);
    rng.max = String(tickSeq);
    rng.value = String(tickSeq);
    $("#val-timeline").textContent = String(tickSeq);

    inspectTick(tickSeq);
    return rec;
  }

  function inspectTick(tick) {
    if (!tickHistory.length) return null;
    const t = Math.max(tickHistory[0].tick, Math.min(tickHistory[tickHistory.length - 1].tick, Number(tick)));
    scrubbedTick = t;
    $("#val-timeline").textContent = String(t);

    const snap = timeline.snapshotAt(t);
    const snapHotspots = snap
      ? snap.query().where(q.gt("energy", threshold)).run().stats().rowCount
      : 0;

    let diffInfo = null;
    const prevTick = t > tickHistory[0].tick ? t - 1 : null;
    if (prevTick != null) {
      const d = timeline.diff(prevTick, t);
      diffInfo = {
        from: prevTick,
        to: t,
        modified: d.modified.length,
        added: d.added.length,
        removed: d.removed.length,
      };
    }

    const meta = tickHistory.find((x) => x.tick === t);
    lastDiffSummary = { tick: t, label: meta ? meta.label : `tick ${t}`, snapHotspots, diffInfo };

    const box = $("#timeline-diff-box");
    if (diffInfo) {
      box.textContent = `Tick #${t} (${lastDiffSummary.label}): ${snapHotspots} hotspots · diff(t${diffInfo.from}→t${diffInfo.to}): ${diffInfo.modified} modified cells`;
    } else {
      box.textContent = `Tick #${t} (${lastDiffSummary.label}): ${snapHotspots} hotspots (baseline keyframe)`;
    }
    $("#kpi-ticks").textContent = String(timeline.tickCount);
    $("#kpi-ticks-sub").textContent = `Scrubbed: tick #${t}`;
    return lastDiffSummary;
  }

  function runMmapAudit() {
    const dir = path.join(bro.app.cacheDir, "kernel-graph-telemetry");
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, "sensors.brotable");
    const t0 = performance.now();
    tbl.save(file);
    if (mappedSnap) {
      try { mappedSnap.close(); } catch (_) {}
      mappedSnap = null;
    }
    mappedSnap = q.mmap(file);
    const ms = Math.max(0.1, performance.now() - t0);
    const st = mappedSnap.stats();
    lastCheckpointMmap = { mappedIndexes: st.mappedIndexes || 1, ms, file };
    renderDom();
    if (app) app.status.ok(`Saved & mmapped v3 .brotable (${lastCheckpointMmap.mappedIndexes} mapped index)`);
    return lastCheckpointMmap;
  }

  function setThreshold(val) {
    threshold = Math.max(0.05, Math.min(2.0, Number(val) || 0.35));
    $("#val-threshold").textContent = threshold.toFixed(2);
    $("#kpi-hotspots-sub").textContent = `energy > ${threshold.toFixed(2)}`;
    buildReactiveQuery();
    renderDom();
  }

  function renderDom() {
    const totalChunks = Math.max(1, lastRecomputed + lastReused);
    const reusePct = Math.round((lastReused / totalChunks) * 100);

    $("#kpi-hotspots").textContent = String(lastHotspotCount);
    $("#kpi-ticks").textContent = String(timeline.tickCount);

    reactiveKv.set({
      hotspots: `${lastHotspotCount} cells`,
      chunks: `${lastRecomputed} dirty / ${lastReused} reused`,
      reusePct: `${reusePct}% (${lastReused}/${totalChunks})`,
      peak: lastPeakE.toFixed(3),
      vort: lastPeakV.toFixed(3),
      updated: `${lastUpdatedCells} / ${SENSOR_COUNT}`,
    });

    const tbody = $("#zone-tbody");
    clear(tbody);
    const byZone = new Map(lastZoneRows.map((r) => [r.zone, r]));
    for (const z of ZONES) {
      const r = byZone.get(z);
      tbody.appendChild(h("tr", null,
        h("td", null, z),
        h("td", null, r ? String(r.cnt) : "0"),
        h("td", null, r ? Number(r.avgE).toFixed(2) : "0.00"),
        h("td", null, r ? Number(r.peakE).toFixed(2) : "0.00")
      ));
    }

    vitals.update({
      tableStats: tbl.stats(),
      version,
      structureVersion: tbl.structureVersion,
      reactive: { recomputedChunks: lastRecomputed, reusedChunks: lastReused },
      gpuWriteback: `${lastUpdatedCells} cells (#${writebackCount})`,
      workerPlan: lastPlan,
      snapshotsShipped,
      checkpoint: lastCheckpointMmap,
    });
  }

  function destroy() {
    if (reactive) { reactive.dispose(); reactive = null; }
    if (mappedSnap) { try { mappedSnap.close(); } catch (_) {} mappedSnap = null; }
  }

  return {
    table: tbl,
    timeline,
    ingestSensors,
    captureCheckpoint,
    inspectTick,
    runMmapAudit,
    setThreshold,
    destroy,
    getState: () => {
      const totalChunks = Math.max(1, lastRecomputed + lastReused);
      return {
        threshold,
        version,
        structureVersion: tbl.structureVersion,
        chunkCount: NUM_CHUNKS,
        rowCount: tbl.stats().rowCount,
        hotspots: lastHotspotCount,
        recomputedChunks: lastRecomputed,
        reusedChunks: lastReused,
        reusePct: (lastReused / totalChunks) * 100,
        peakEnergy: lastPeakE,
        peakVorticity: lastPeakV,
        updatedCells: lastUpdatedCells,
        zoneRows: lastZoneRows,
        tickCount: timeline.tickCount,
        scrubbedTick,
        lastDiffSummary,
        checkpoint: lastCheckpointMmap,
      };
    },
  };
}
