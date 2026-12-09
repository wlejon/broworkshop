// Headless test suite for tools/cas-timevault
import { check, eq, frames, clickOn, setValue, text, q, test, done, shot } from "/lib/kit/test.js";

frames(10);

test("boot: bro.cas mounted & __CAS_VAULT exposed", () => {
  check(bro.cas && bro.cas.available === true, "bro.cas available");
  check(typeof bro.cas.simdDegree === "number" && bro.cas.simdDegree >= 1, "simdDegree >= 1");
  check(!!window.__CAS_VAULT, "__CAS_VAULT exposed");
  check(q("#status").className === "ok", "status ok");
});

test("mode 1: FastCDC shift resilience, detail comparison strip & chunk selection", () => {
  const before = window.__CAS_VAULT.fastcdc.getState();
  check(before.bufferBytes === 256 * 1024, "256 KB baseline buffer");
  check(before.metrics.cdcReusePct === 100, "baseline 100% reuse");

  clickOn("#btn-insert-48");
  frames(4);

  const after = window.__CAS_VAULT.fastcdc.getState();
  check(after.bufferBytes === 256 * 1024 + 48, "buffer grew by 48 bytes");
  check(after.metrics.fixedReusePct < 20, `fixed reuse collapsed: ${after.metrics.fixedReusePct.toFixed(1)}%`);
  check(after.metrics.cdcReusePct > 70, `FastCDC reuse stayed high: ${after.metrics.cdcReusePct.toFixed(1)}%`);
  check(after.selected && !after.selected.reused, "auto-selected mutated chunk");
  check(after.firstResync && after.firstResync.reused, "auto-selected first re-synced identical chunk");
  check(text("#cdc-sel-hash").length === 64, "full 64-char BLAKE3 digest in selected card");
  check(text("#cdc-resync-hash").length === 64, "full 64-char BLAKE3 digest in re-sync card");

  shot("fastcdc");

  // Select a specific chunk programmatically and verify detail card updates
  window.__CAS_VAULT.fastcdc.selectChunk("Fixed-Size", 0);
  frames(2);
  check(/Fixed-Size Chunk #0/.test(text("#cdc-sel-title")), "chunk selection updates detail strip");

  clickOn("#btn-splice-128");
  frames(2);
  check(window.__CAS_VAULT.fastcdc.getState().bufferBytes === 256 * 1024 + 48 + 128, "spliced +128B");

  setValue("#sel-avg-size", "8192");
  frames(2);
  eq(window.__CAS_VAULT.fastcdc.getState().avgSize, 8192, "avgSize switched to 8KB");

  clickOn("#btn-reset-buf");
  frames(2);
  eq(window.__CAS_VAULT.fastcdc.getState().bufferBytes, 256 * 1024, "reset restored 256 KB");
});

test("mode 2: Merkle Time-Vault commit, interactive diff pickers, node inspector, checkout & GC", () => {
  clickOn("#tab-vault");
  frames(6);

  const v1State = window.__CAS_VAULT.vault.getState();
  eq(v1State.snapshots.length, 1, "initial v1 snapshot");
  eq(v1State.snapshots[0].name, "v1", "first snapshot is v1");

  clickOn("#btn-mut-json");
  clickOn("#btn-mut-splice");
  clickOn("#btn-mut-add-fx");
  clickOn("#btn-commit-snap");
  frames(6);

  const v2State = window.__CAS_VAULT.vault.getState();
  eq(v2State.snapshots.length, 2, "two snapshots committed");
  check(v2State.lastDiff && !v2State.lastDiff.data.empty, "structural diff populated");
  check(v2State.lastDiff.data.addedFiles.includes("fx.bk"), "diff sees added fx.bk");
  check(v2State.lastDiff.data.modifiedFiles.includes("world.json"), "diff sees modified world.json");
  check(v2State.lastDiff.data.modifiedFiles.includes("palette.bin"), "diff sees modified palette.bin");
  check(typeof v2State.lastDiff.byteDelta === "number", "diff computes byte delta");
  check(v2State.metrics.ratio > 1.2, `dedup ratio > 1.2x (got ${v2State.metrics.ratio.toFixed(2)}x)`);
  check(text("#dag-insp-hash").length === 64, "DAG node inspector shows full 64-char digest");

  shot("vault");

  // Interactive diff pickers: compare v2 -> v1
  setValue("#sel-diff-from", "v2");
  setValue("#sel-diff-to", "v1");
  frames(2);
  const revDiff = window.__CAS_VAULT.vault.getState().lastDiff;
  check(revDiff && revDiff.from === "v2" && revDiff.to === "v1" && revDiff.data.deletedFiles.includes("fx.bk"),
    "interactive diff pickers compute reverse diff v2 -> v1");

  // Restore checkout of v1 and verify fx.bk is absent
  const co = window.__CAS_VAULT.vault.checkoutSnapshot("v1");
  check(co && co.stats.ok && co.stats.filesCreated === 4, "checkoutDir restored v1 files");
  check(!co.files.includes("fx.bk"), "v1 checkout does not contain fx.bk");

  // Unpin v1 and run mark-and-sweep GC
  check(window.__CAS_VAULT.vault.unpinRoot("v1") === true, "unpinned v1");
  clickOn("#btn-run-gc");
  frames(4);

  const gcState = window.__CAS_VAULT.vault.getState();
  check(gcState.lastGC.chunksReclaimed >= 1, `GC reclaimed chunks: ${gcState.lastGC.chunksReclaimed}`);
  check(gcState.lastGC.bytesReclaimed > 0, `GC reclaimed bytes: ${gcState.lastGC.bytesReclaimed}`);
});

test("mode 3: Resumable BRCA Delta-Sync distinguishes CACHED vs TRANSFERRED ON RESUME", () => {
  clickOn("#tab-sync");
  frames(6);

  clickOn("#btn-sync-drop");
  frames(4);
  const dropSt = window.__CAS_VAULT.deltaSync.getState();
  check(dropSt.lastStats && dropSt.lastStats.ok === false, "drop sync interrupted as expected");
  check(dropSt.replicaObjects >= 1 && dropSt.replicaObjects < dropSt.totalObjects,
    `partial objects landed: ${dropSt.replicaObjects}/${dropSt.totalObjects}`);

  clickOn("#btn-sync-resume");
  frames(4);
  const resSt = window.__CAS_VAULT.deltaSync.getState();
  check(resSt.lastStats && resSt.lastStats.ok === true, "resumed sync completed");
  eq(resSt.replicaObjects, resSt.totalObjects, "replica has 100% of reachable objects");
  check(resSt.cachedObjects >= 1, `pre-drop cached objects marked skipped: ${resSt.cachedObjects}`);
  check(resSt.resumedObjects >= 1, `resumed objects marked transferred: ${resSt.resumedObjects}`);
  eq(resSt.cachedObjects + resSt.resumedObjects, resSt.totalObjects, "cached + resumed === total objects");
  eq(resSt.redundantCount, 0, "zero redundant chunk downloads");
  check(document.querySelectorAll("#sync-grid-b .cas-tile.cached").length === resSt.cachedObjects, "cached tiles rendered");
  check(document.querySelectorAll("#sync-grid-b .cas-tile.resumed").length === resSt.resumedObjects, "resumed tiles rendered");

  shot("sync");

  // Second resume must request 0 chunks
  clickOn("#btn-sync-resume");
  frames(2);
  const repeatSt = window.__CAS_VAULT.deltaSync.getState();
  eq(repeatSt.lastStats.chunksRequested, 0, "already-synced store requests 0 chunks");
  eq(repeatSt.redundantCount, 0, "still 0 redundant chunks");
});

test("eye audit: zero blocking defects across tabs", () => {
  for (const tabId of ["#tab-fastcdc", "#tab-vault", "#tab-sync"]) {
    clickOn(tabId);
    frames(4);
    const rep = bro.eye.audit();
    check(rep && rep.ok === true, `eye audit ok on ${tabId}: ${JSON.stringify(rep && rep.defects)}`);
  }
});

done("cas-timevault");
