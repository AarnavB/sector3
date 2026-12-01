/**
 * Renderer-independent four-corner unsprung vertical dynamics.
 *
 * Displacement is measured relative to the local road plane: positive moves
 * the hub away from the road; negative is incremental tyre carcass compression.
 * The suspension reaction is applied to the sprung chassis, while tyre normal
 * force acts on this unsprung state only.
 *
 * Defaults are provisional generic values, not measured Formula 1 data.
 */
export const DEFAULT_UNSPRUNG_MASS_KG = 22;
export const DEFAULT_TIRE_VERTICAL_STIFFNESS_N_PER_M = 240000;
export const DEFAULT_TIRE_VERTICAL_DAMPING_N_S_PER_M = 1600;

export interface WheelVerticalState {
  displacementM: number;
  velocityMps: number;
  accelerationMps2: number;
  normalLoadN: number;
  contact: boolean;
}
export interface WheelVerticalStepInput {
  dt: number;
  suspensionForceN: number;
  staticTireLoadN: number;
  unsprungMassKg?: number;
  gravityNormalMps2?: number;
  tireVerticalStiffnessNPerM?: number;
  tireVerticalDampingNsPerM?: number;
}
export interface WheelVerticalStepOutput {
  normalLoadN: number;
  contact: boolean;
  accelerationMps2: number;
}
export function createWheelVerticalState(): WheelVerticalState {
  return { displacementM: 0, velocityMps: 0, accelerationMps2: 0, normalLoadN: 0, contact: true };
}
export function createWheelVerticalStates(): [
  WheelVerticalState, WheelVerticalState, WheelVerticalState, WheelVerticalState
] {
  return [createWheelVerticalState(), createWheelVerticalState(), createWheelVerticalState(), createWheelVerticalState()];
}
function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}
/**
 * Semi-implicit Euler at 240Hz. Tyre damping fades in over the first 12mm of
 * carcass compression to make zero-load/re-contact transitions continuous.
 * The maximum-load cap is a documented structural/numerical safeguard.
 */
export function stepWheelVerticalDynamics(
  state: WheelVerticalState,
  input: WheelVerticalStepInput
): WheelVerticalStepOutput {
  const dt = input.dt;
  const mass = input.unsprungMassKg ?? DEFAULT_UNSPRUNG_MASS_KG;
  const stiffness = input.tireVerticalStiffnessNPerM ?? DEFAULT_TIRE_VERTICAL_STIFFNESS_N_PER_M;
  const damping = input.tireVerticalDampingNsPerM ?? DEFAULT_TIRE_VERTICAL_DAMPING_N_S_PER_M;
  const gravity = input.gravityNormalMps2 ?? 9.81;
  if (!Number.isFinite(dt) || dt <= 0) throw new RangeError('Wheel timestep must be finite and positive');
  if (![mass, stiffness, damping, gravity, input.suspensionForceN, input.staticTireLoadN, state.displacementM, state.velocityMps].every(Number.isFinite)) {
    throw new RangeError('Wheel dynamics state and inputs must be finite');
  }
  if (mass <= 0 || stiffness <= 0 || damping < 0 || input.staticTireLoadN < 0 || gravity < 0) {
    throw new RangeError('Wheel mass/stiffness must be positive and damping/load/gravity non-negative');
  }
  const compressionM = Math.max(0, -state.displacementM);
  const dampingActivation = clamp(compressionM / 0.012, 0, 1);
  const tireDampingForceN = -damping * state.velocityMps * dampingActivation;
  const maximumContactLoadN = Math.max(50000, input.staticTireLoadN * 5);
  const normalLoadN = clamp(
    input.staticTireLoadN - stiffness * state.displacementM + tireDampingForceN,
    0,
    maximumContactLoadN
  );
  const contact = normalLoadN > 15;
  // Equal-and-opposite suspension force acts on the unsprung mass.
  const accelerationMps2 = (normalLoadN - input.suspensionForceN - mass * gravity) / mass;
  if (!Number.isFinite(accelerationMps2)) throw new RangeError('Wheel dynamics produced non-finite acceleration');
  state.accelerationMps2 = accelerationMps2;
  state.normalLoadN = normalLoadN;
  state.contact = contact;
  state.velocityMps += accelerationMps2 * dt;
  state.displacementM += state.velocityMps * dt;
  return { normalLoadN, contact, accelerationMps2 };
}
