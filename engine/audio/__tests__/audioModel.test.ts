import assert from 'node:assert/strict';
import {
  buildExhaustSpectrum,
  calculateEngineFrequencies,
  calculateEngineMix,
} from '../audioModel';

const v8 = calculateEngineFrequencies(18000, 8, 4000, 19000);
const v10 = calculateEngineFrequencies(18000, 10, 4500, 19200);
const v12 = calculateEngineFrequencies(15000, 12, 5000, 16000);
assert.equal(v8.crankHz, 300);
assert.equal(v8.firingHz, 1200);
assert.equal(v10.firingHz, 1500);
assert.equal(v12.firingHz, 1500);
assert.ok(v10.firingHz > v8.firingHz, 'a V10 should have a higher evenly-fired event rate than a V8 at the same RPM');

const v10Spectrum = buildExhaustSpectrum([1, 0.95, 0.72, 0.48, 0.28], 0.68, -0.13);
const v12Spectrum = buildExhaustSpectrum([1, 0.92, 0.78, 0.56, 0.34], 0.72, 0.17);
assert.equal(v10Spectrum.real.length, 13);
assert.equal(v10Spectrum.imag.length, 13);
assert.ok(v10Spectrum.real.slice(1).some((value) => Math.abs(value) > 0), 'spectrum should contain real harmonics');
assert.ok(v10Spectrum.imag.slice(1).some((value) => Math.abs(value) > 0), 'bank phase should create a non-zero quadrature spectrum');
assert.notDeepEqual(Array.from(v10Spectrum.real), Array.from(v12Spectrum.real), 'era profiles should create distinct spectra');

const idle = calculateEngineMix({
  rpm: 4500,
  idleRpm: 4500,
  maxRpm: 19000,
  throttle: 0,
  previousThrottle: 0,
  cylinders: 10,
});
const loaded = calculateEngineMix({
  rpm: 14000,
  idleRpm: 4500,
  maxRpm: 19000,
  throttle: 1,
  previousThrottle: 0.2,
  cylinders: 10,
});
assert.ok(loaded.combustionGain > idle.combustionGain, 'combustion layer should grow with engine load and RPM');
assert.ok(loaded.intakeGain > idle.intakeGain, 'intake layer should grow with throttle');
assert.ok(idle.overrun === 0, 'steady idle must not create overrun events');

console.log('✓ Engine audio model checks passed');
