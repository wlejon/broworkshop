// lib/signal/index.js — signals and control in one import; each part's own file
// has its usage at the top.
//
//   import { study, spectrum, design, identify, tunePid } from '/lib/signal/index.js';

export { convolve, correlate, fft, fft2, frequencies, goodLength, ifft, ifft2, irfft, rfft } from './fft.js';
export { dpss, WINDOWS, windowFigures, windowOf } from './windows.js';
export { coherence, cross, lombScargle, peaks, Spectrum, spectrogram, spectrum, tone } from './spectrum.js';
export { autocorrelation, envelope, evenly, hilbert, levels, period, timeFigure, wavelets } from './time.js';
export { bandEnvelope, envelopeSpectrum, knockingBand } from './bands.js';
export { comb, compareFilters, design, Filter, halfPower, METHODS, notch } from './filter.js';
export { average, ratio, resample, resampleTo, runningMedian, savitzkyGolay } from './smooth.js';
export { bodeFigure, care, dare, deadTime, discretize, kalman, KalmanFilter, locusFigure, lqr, margins, nyquist, pid, rootLocus, simplest, ss, stepFigure, System, tf, unreachable, zpk } from './systems.js';
export { sayInfo, simulate, stepInfo } from './loop.js';
export { firstOrder, Pid, rules, tunePid, ultimate } from './pid.js';
export { Observer, place, placeObserver, Predictive, StateController } from './state.js';
export { arx, deadTimeOf, identify, lagBetween, Model, n4sid, outputError, subspace, validate } from './identify.js';
export { between } from './two.js';
export { followed, orders, pulses, turnsOf } from './orders.js';
export { changePoints, events, noiseSd, outliers, rhythm, Watch } from './events.js';
export { folded, readSamples, Study, study } from './study.js';
