// CAS Time-Vault — FastCDC, Merkle DAG & Resumable BRCA Delta Sync Studio
import { boot, $, tabs, stats } from "/lib/kit/index.js";
import { createFastCdcLab } from "/app/src/fastcdc_lab.js";
import { createMerkleVault } from "/app/src/merkle_vault.js";
import { createDeltaSync } from "/app/src/delta_sync.js";

const fs = require("fs");
const path = require("path");

const app = boot();
const statBar = stats("#stats", {
  simd: "BLAKE3 SIMD",
  mode: "mode",
  store: "store chunks",
});

function preparePaths() {
  const root = path.join(bro.app.cacheDir, "cas-timevault");
  const primaryDir = path.join(root, "store-primary");
  const replicaDir = path.join(root, "store-replica");
  const workDir = path.join(root, "workspace");
  const checkoutDir = path.join(root, "checkout");
  // Clean session directory so every launch starts fresh and deterministic
  fs.rmSync(root, { recursive: true, force: true });
  fs.mkdirSync(primaryDir, { recursive: true });
  fs.mkdirSync(replicaDir, { recursive: true });
  fs.mkdirSync(workDir, { recursive: true });
  fs.mkdirSync(checkoutDir, { recursive: true });
  return { root, primaryDir, replicaDir, workDir, checkoutDir };
}

if (!bro.cas || !bro.cas.available) {
  app.status.error("bro.cas is unavailable in this runtime build");
} else {
  const paths = preparePaths();
  const storePrimary = bro.cas.openStore(paths.primaryDir);

  $("#badge-simd").textContent = `BLAKE3 ${bro.cas.simdDegree}-lane SIMD`;

  const fastcdc = createFastCdcLab(app);
  let deltaSync = null;
  let modeTabs = null;
  function updateFooter(modeName) {
    statBar.set({
      simd: `${bro.cas.simdDegree} lanes`,
      mode: modeName || (modeTabs && modeTabs.current) || "fastcdc",
      store: String(storePrimary.listChunks().length),
    });
  }

  const vault = createMerkleVault(app, paths, storePrimary, () => {
    if (deltaSync) deltaSync.refreshRoots();
    updateFooter();
  });
  deltaSync = createDeltaSync(app, paths, storePrimary, vault);

  modeTabs = tabs("#mode-tabs", {
    onChange(name) {
      updateFooter(name);
      requestAnimationFrame(() => {
        if (name === "fastcdc") fastcdc.redraw();
        if (name === "vault") vault.redraw();
        if (name === "sync") deltaSync.refreshRoots();
      });
    },
  });

  window.addEventListener("resize", () => {
    fastcdc.redraw();
    vault.redraw();
  });

  updateFooter("fastcdc");
  app.status.ok(`CAS Time-Vault ready (${bro.cas.simdDegree}-lane BLAKE3 SIMD)`);

  window.__CAS_VAULT = {
    simdDegree: bro.cas.simdDegree,
    selectTab: (name) => modeTabs.select(name),
    get currentTab() { return modeTabs.current; },
    fastcdc,
    vault,
    deltaSync,
    storePrimary,
    paths,
  };
}
