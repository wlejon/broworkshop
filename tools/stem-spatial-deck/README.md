# Stem Spatial Deck

4-Stem Spatial Deconstruction & Neural Remix Deck built on `bro` (`broaudio` 3D buses & spatializer + `bro.music.loadSeparator` HTDemucs + `bro.rave.loadRave`).

## Features

- **Zero-Download Instant Boot**: Synthesizes 3 rich 4-bar stereo grooves in memory (`tracks.js`):
  1. **Neon Breakbeat** (124 BPM, C minor)
  2. **Crystal Ambient** (96 BPM, D maj9)
  3. **Acid Groove** (130 BPM, F minor)
- **Interactive 3D Spatial Soundstage**: Drag glowing colored orbs for **Drums**, **Bass**, **Other**, and **Vocals** around the listener head to control live 3D azimuth, distance rolloff, and air absorption, or switch presets (*Studio Arc*, *360° Surround*, *Live Club*, *Auto-Orbit*).
- **4 Synchronized Stem Waveform Lanes & Channel Strips**: Real PCM peak waveforms with clickable playhead scrubber and per-stem **Solo (`S`)**, **Mute (`M`)**, **Gain**, and **Lowpass Filter** buses.
- **HTDemucs Separation (`bro.music.loadSeparator`)**: Auto-probes `htdemucs_ft` via `bro.models.find('htdemucs_ft')` and supports both *All 4 Stems* and *Fast Vocals Only (170 MB)* modes, reporting live dB SDR vs ground truth when weights are installed.
- **RAVE Neural Timbre Slot (`bro.rave.loadRave`)**: Auto-probes local RAVE models (`organ_bach_z16`, `sax_soprano_z20`, `magnets_z8`, `birds_dawnchorus_z8`, etc.) to resynthesize any stem, with a clean harmonic DSP timbre shaper fallback when weights are not installed.

## Run & Validate

```bash
bro tools/stem-spatial-deck
bash scripts/validate.sh tools/stem-spatial-deck
bash scripts/validate.sh --eye tools/stem-spatial-deck
bash scripts/validate.sh --check tools/stem-spatial-deck
```
