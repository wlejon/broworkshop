# CAS Time-Vault — FastCDC, Merkle DAG & Delta Sync Studio

Interactive studio showcasing `bro.cas` (`brocas`): SIMD-accelerated BLAKE3 hashing, Gear-hashed FastCDC content-defined chunking, sharded atomic content-addressed stores (`CasStore`), canonical Merkle DAG directory manifests, structural `diff`, `checkoutDir`, mark-and-sweep `collectGarbage`, and resumable `BRCA` delta `syncTo`.

Everything operates inside `bro.app.cacheDir`, requiring zero `files` permission grants.

## Modes

1. **FastCDC Shift-Resilience Lab**
   - Preloads a 256 KB multi-section binary asset buffer and visualizes two stacked chunk ribbons: Naive Fixed-Size chunking vs. Gear-Hashed FastCDC (`bro.cas.chunk`).
   - Mutate the buffer (*Insert 48 Bytes Near Start*, *Splice 128 Bytes Mid-File*, *Edit 1 Byte*, or switch `avgSize` between `8 KB`, `16 KB`, `32 KB`) to watch fixed chunks cascade into coral red while FastCDC re-synchronizes and preserves ~85–95% emerald-green reused chunks.
   - Displays live `bro.cas.simdDegree`-lane BLAKE3 throughput (`MB/s`).

2. **Merkle Time-Vault & GC Explorer**
   - Manages a live workspace in `bro.app.cacheDir` seeded with `world.json`, `shader.bk`, `palette.bin` (160 KB multi-chunked via FastCDC), and `manifest.txt`.
   - Mutate workspace files, commit snapshots (`store.ingestDir` + `store.registerRoot`), inspect structural diffs (`store.diff`), visualize shared deduplicated chunks on the Merkle DAG canvas, restore any snapshot (`store.checkoutDir`), and unpin old roots + run mark-and-sweep GC (`store.collectGarbage()`).

3. **Resumable `BRCA` Delta-Sync Simulator**
   - Visualizes Primary Store A ↔ Replica Store B object grids side by side.
   - Run **Sync w/ Drop (`maxFrames: 6`)** to simulate a mid-transfer disconnect, then click **Resume Delta Sync** (`storeA.syncTo(storeB, root)`) to prove Replica B fetches only missing chunks with zero redundant re-downloads (and `0` chunks requested on repeat sync).

## Run & Test

```bash
bro tools/cas-timevault
bash scripts/validate.sh tools/cas-timevault
bash scripts/validate.sh --eye tools/cas-timevault
bash scripts/validate.sh --check tools/cas-timevault
```
