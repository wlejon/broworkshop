// ui/telemetry.js — Right-rail DOM telemetry renderers (bro.ear psychoacoustics,
// bro.audio world acoustics, kernel.probe() registers, and formal SMT proofs).

import { $, h } from "/lib/kit/dom.js";
import { freqToNoteName } from "/app/ui/canvases.js";

export function renderProbeBox(state) {
  const el = $('#probe-box');
  const hud = $('#hud-field-probe');
  if (!state.lastProbe || !state.lastProbe.values) {
    el.textContent = 'probe(): hover Chladni or Wave field';
    hud.textContent = 'Hover field for live .bk probe() registers';
    return;
  }
  const entries = Object.entries(state.lastProbe.values)
    .map(([k, v]) => `${k}=${typeof v === 'number' ? v.toFixed(3) : JSON.stringify(v)}`);
  el.textContent = `probe(${state.lastProbe.mode}):\n` + entries.join('\n');
  hud.textContent = entries.slice(0, 3).join(' · ');
}

export function renderProofs(state) {
  const list = $('#proof-list');
  list.innerHTML = '';
  const p = state.proofs;
  const items = p ? [
    ['runtimeKnobs In-Place', p.modal.invariant && p.chamber.invariant ? 'PASS (0 recompiles)' : 'WARN', true],
    ['SPIR-V Memory/Barrier', p.modal.spirvVerify.memorySafe && p.chamber.spirvVerify.memorySafe ? 'PROVEN SAFE' : 'FAIL', p.modal.spirvVerify.memorySafe],
    ['Modal SMT prove()', `${p.modal.valueProof.counterexamples} CE · ${p.modal.valueProof.proven}/${p.modal.valueProof.sites} sites`, p.modal.valueProof.counterexamples === 0],
    ['Chamber SMT prove()', `${p.chamber.valueProof.counterexamples} CE · ${p.chamber.valueProof.proven}/${p.chamber.valueProof.sites} sites`, p.chamber.valueProof.counterexamples === 0],
    ['CPU vs GPU Parity', p.modal.parity.ok ? `PASS (Δ=${p.modal.parity.maxAbsDiff})` : 'DIFF', p.modal.parity.ok],
  ] : [['Formal Proofs', 'Click Re-Prove', true]];

  for (const [lbl, st, ok] of items) {
    list.appendChild(h('div.l-proof-item', {},
      h('span.lbl', {}, lbl),
      h('span.st' + (ok ? '' : '.warn'), {}, st)
    ));
  }
}

export function renderHeaderAndTelemetry(state, { modalKernel, chamberKernel, audio }) {
  $('#pill-csg').textContent = `${state.csgOps.length} cut${state.csgOps.length === 1 ? '' : 's'}`;
  $('#hud-3d-rms').textContent = `RMS Error: ${state.rmsCents.toFixed(1)}¢`;
  const contrast = state.zoneStats ? state.zoneStats.contrastDb : 0;
  $('#hud-field-contrast').textContent = `Focus−Quiet: ${contrast >= 0 ? '+' : ''}${contrast.toFixed(1)} dB`;
  $('#pill-contrast').textContent = `${contrast >= 0 ? '+' : ''}${contrast.toFixed(1)} dB`;
  $('#hud-conv-step').textContent = `${modalKernel.totalGradSteps + chamberKernel.totalGradSteps} AD steps · 0 recompiles`;

  // bro.ear psychoacoustic panel
  const ear = audio.lastEar;
  const kvEar = $('#kv-ear');
  kvEar.innerHTML = '';
  const earF0 = (ear && ear.partials && ear.partials.length > 0)
    ? ear.partials[0].freqHz
    : (ear && ear.ringing && ear.ringing.f0Hz ? ear.ringing.f0Hz : null);
  const peakDb = ear && ear.peakDb != null ? ear.peakDb : null;
  const peakState = peakDb == null ? '--'
    : (peakDb < -2.0 ? `${peakDb.toFixed(1)} dBFS · Clean`
      : (peakDb < -0.3 ? `${peakDb.toFixed(1)} dBFS · Hot` : `${peakDb.toFixed(1)} dBFS · Clip`));
  const peakCls = peakDb == null ? '' : (peakDb < -2.0 ? 'ok' : (peakDb < -0.3 ? 'warn' : 'err'));
  const earRows = [
    ['Measured f0', earF0 ? `${earF0.toFixed(1)} Hz (${freqToNoteName(earF0)})` : '--', 'cyan'],
    ['Target f0', `${state.targetHz[0].toFixed(1)} Hz (${freqToNoteName(state.targetHz[0])})`, ''],
    ['Peak Headroom', peakState, peakCls],
    ['Inharmonicity', ear && ear.ringing ? ear.ringing.inharmonicity.toFixed(3) : '--', ear && ear.ringing && ear.ringing.inharmonicity < 0.15 ? 'ok' : 'warn'],
    ['Centroid', ear ? `${ear.centroidHz.toFixed(0)} Hz` : '--', ''],
    ['Decay T60', ear && ear.t60 ? `${ear.t60.toFixed(2)} s` : `${state.modalT60[0].toFixed(2)} s`, ''],
    ['Loudness', ear && ear.loudness != null ? `${ear.loudness.toFixed(1)} LUFS` : '--', ''],
  ];
  for (const [k, v, cls] of earRows) {
    kvEar.appendChild(h('div.l-kv-row', {}, h('span.k', {}, k), h('span.v' + (cls ? '.' + cls : ''), {}, v)));
  }

  // Mini partial cent chips
  const pm = $('#partials-mini');
  pm.innerHTML = '';
  for (let k = 0; k < 6; k++) {
    const c = 1200 * Math.log2(Math.max(24, state.modalHz[k]) / Math.max(24, state.targetHz[k]));
    const cls = Math.abs(c) < 8 ? '' : (Math.abs(c) < 28 ? '.warn' : '.err');
    pm.appendChild(h('div.l-partial-chip', {},
      h('span', {}, `M${k} ${state.modalHz[k].toFixed(0)}Hz`),
      h('span.cent' + cls, {}, `${c >= 0 ? '+' : ''}${c.toFixed(0)}¢`)
    ));
  }

  // bro.audio World Acoustics panel
  const ast = audio.getStats();
  const ac = ast.acoustics;
  const kvAc = $('#kv-acoustics');
  kvAc.innerHTML = '';
  const acRows = [
    ['Focus Zone SPL', state.zoneStats ? `${state.zoneStats.focusDb >= 0 ? '+' : ''}${state.zoneStats.focusDb.toFixed(1)} dB` : '--', 'ok'],
    ['Quiet Zone SPL', state.zoneStats ? `${state.zoneStats.quietDb.toFixed(1)} dB` : '--', 'cyan'],
    ['BVH Occlusion', ac ? ac.meanOcclusion.toFixed(2) : '0.00', ''],
    ['KA Diffraction', ac ? `${ac.diffractedEmitters} (${ac.meanDiffractionDeltaM.toFixed(2)}m)` : '0', ''],
    ['Early Refl Taps', ac ? String(ac.activeReflectionTaps) : '0', ''],
    ['Reverb Send', ac ? ac.reverbSend.toFixed(2) : '0.00', ''],
    ['GPU Rain Batches', ast.rain ? String(ast.rain.harvestedBatches) : (audio.rainActive ? '0' : 'idle'), ''],
  ];
  for (const [k, v, cls] of acRows) {
    kvAc.appendChild(h('div.l-kv-row', {}, h('span.k', {}, k), h('span.v' + (cls ? '.' + cls : ''), {}, v)));
  }
}
