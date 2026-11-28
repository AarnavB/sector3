/**
 * Pure audio-model helpers shared by the Web Audio engine and tests.
 * The profiles describe synthesizer shaping, not measured engine spectra.
 */

export interface EngineFrequencyState {
  crankHz: number;
  firingHz: number;
  rpmFraction: number;
  load: number;
}

export interface EngineMixInput {
  rpm: number;
  idleRpm: number;
  maxRpm: number;
  throttle: number;
  previousThrottle: number;
  cylinders: number;
}

export interface EngineMixState extends EngineFrequencyState {
  combustionGain: number;
  mechanicalGain: number;
  intakeGain: number;
  overrun: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * A four-stroke engine has cylinders / 2 combustion events per crank revolution.
 * Keeping crank and firing frequencies separate allows a lower mechanical layer
 * without incorrectly pitching the exhaust pulse layer down by an octave.
 */
export function calculateEngineFrequencies(
  rpm: number,
  cylinders: number,
  idleRpm: number,
  maxRpm: number
): EngineFrequencyState {
  const safeRpm = Math.max(0, Number.isFinite(rpm) ? rpm : 0);
  const crankHz = safeRpm / 60;
  return {
    crankHz,
    firingHz: crankHz * Math.max(1, cylinders) * 0.5,
    rpmFraction: clamp(
      (safeRpm - idleRpm) / Math.max(1, maxRpm - idleRpm),
      0,
      1
    ),
    load: 0,
  };
}

/**
 * Engine load is a perceptual control derived from throttle and throttle pickup.
 * It is intentionally kept out of the vehicle model: audio must not feed back
 * into simulation state.
 */
export function calculateEngineMix(input: EngineMixInput): EngineMixState {
  const frequencies = calculateEngineFrequencies(
    input.rpm,
    input.cylinders,
    input.idleRpm,
    input.maxRpm
  );
  const throttle = clamp(input.throttle, 0, 1);
  const previousThrottle = clamp(input.previousThrottle, 0, 1);
  const pickup = Math.max(0, throttle - previousThrottle);
  const load = clamp(0.12 + throttle * 0.76 + pickup * 0.3, 0, 1);
  const overrun = clamp((previousThrottle - throttle - 0.18) / 0.72, 0, 1);

  return {
    ...frequencies,
    load,
    combustionGain: (0.11 + load * 0.34) * (0.66 + frequencies.rpmFraction * 0.34),
    mechanicalGain: 0.055 + frequencies.rpmFraction * 0.045,
    intakeGain: 0.008 + throttle * (0.045 + frequencies.rpmFraction * 0.035),
    overrun,
  };
}

/**
 * Builds a periodic-wave spectrum for one exhaust bank. The supplied five
 * weights are legacy authored era profiles; the tail is smoothly extended
 * with a high-frequency roll-off. A bank phase offset gives each manifold
 * side a slightly different pulse contour without arbitrary detuned notes.
 */
export function buildExhaustSpectrum(
  authoredHarmonics: number[],
  raspyFactor: number,
  bankPhase = 0,
  partialCount = 12
): { real: Float32Array; imag: Float32Array } {
  const count = Math.max(8, Math.floor(partialCount));
  const real = new Float32Array(count + 1);
  const imag = new Float32Array(count + 1);
  const rasp = clamp(raspyFactor, 0, 1);
  const authored = authoredHarmonics.filter(
    (value) => Number.isFinite(value) && value >= 0
  );
  const lastAuthored = authored[authored.length - 1] ?? 0.12;

  for (let harmonic = 1; harmonic <= count; harmonic++) {
    const authoredIndex = harmonic - 1;
    const base =
      authoredIndex < authored.length
        ? authored[authoredIndex]
        : lastAuthored * Math.pow(0.62, authoredIndex - authored.length + 1);

    const highFrequencyRolloff = 1 / Math.pow(1 + harmonic * 0.035, 0.72);
    const raspLift = 1 + rasp * Math.min(1.4, Math.pow(harmonic / 8, 0.65) * 0.42);
    const amplitude = base * highFrequencyRolloff * raspLift;
    const phase = bankPhase * harmonic + rasp * harmonic * harmonic * 0.0015;

    real[harmonic] = amplitude * Math.cos(phase);
    imag[harmonic] = amplitude * Math.sin(phase);
  }

  return { real, imag };
}
