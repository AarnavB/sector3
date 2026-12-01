import { SurfaceType, TireCompoundId, WeatherCondition } from '../types';

export interface CompoundParams {
  id: TireCompoundId;
  name: string;
  peakMuDry: number;
  peakMuWet: number;
  stiffnessB: number; // Pacejka B
  shapeC_long: number;
  shapeC_lat: number;
  curvatureE: number;
  optimalTempC: number;
  tempWindowHalfC: number;
  optimalPressurePsi: number;
  wearRate: number; // wear % per unit friction work
  rollingResistCoeff: number;
}

export const TIRE_COMPOUNDS: Record<TireCompoundId, CompoundParams> = {
  soft: {
    id: 'soft',
    name: 'P-Zero Soft (C5)',
    peakMuDry: 1.88,
    peakMuWet: 0.72,
    stiffnessB: 13.5,
    shapeC_long: 1.65,
    shapeC_lat: 1.48,
    curvatureE: -0.35,
    optimalTempC: 96,
    tempWindowHalfC: 24,
    optimalPressurePsi: 22.0,
    wearRate: 1.55,
    rollingResistCoeff: 0.014,
  },
  medium: {
    id: 'medium',
    name: 'P-Zero Medium (C3)',
    peakMuDry: 1.78,
    peakMuWet: 0.74,
    stiffnessB: 12.6,
    shapeC_long: 1.62,
    shapeC_lat: 1.45,
    curvatureE: -0.32,
    optimalTempC: 100,
    tempWindowHalfC: 28,
    optimalPressurePsi: 22.5,
    wearRate: 0.95,
    rollingResistCoeff: 0.0135,
  },
  hard: {
    id: 'hard',
    name: 'P-Zero Hard (C1)',
    peakMuDry: 1.69,
    peakMuWet: 0.75,
    stiffnessB: 11.8,
    shapeC_long: 1.58,
    shapeC_lat: 1.42,
    curvatureE: -0.28,
    optimalTempC: 106,
    tempWindowHalfC: 32,
    optimalPressurePsi: 23.0,
    wearRate: 0.55,
    rollingResistCoeff: 0.013,
  },
  inter: {
    id: 'inter',
    name: 'Cinturato Intermediate',
    peakMuDry: 1.48,
    peakMuWet: 1.38,
    stiffnessB: 10.8,
    shapeC_long: 1.52,
    shapeC_lat: 1.38,
    curvatureE: -0.22,
    optimalTempC: 72,
    tempWindowHalfC: 26,
    optimalPressurePsi: 21.5,
    wearRate: 1.15,
    rollingResistCoeff: 0.0155,
  },
  wet: {
    id: 'wet',
    name: 'Cinturato Full Wet',
    peakMuDry: 1.32,
    peakMuWet: 1.44,
    stiffnessB: 9.8,
    shapeC_long: 1.48,
    shapeC_lat: 1.35,
    curvatureE: -0.18,
    optimalTempC: 56,
    tempWindowHalfC: 25,
    optimalPressurePsi: 21.0,
    wearRate: 1.25,
    rollingResistCoeff: 0.017,
  },
};

export const SURFACE_FRICTION_MULTIPLIER: Record<SurfaceType, number> = {
  asphalt: 1.0,
  kerb: 0.84,
  grass: 0.46,
  gravel: 0.36,
  pit: 0.95,
};

export const SURFACE_ROLLING_DRAG_MULT: Record<SurfaceType, number> = {
  asphalt: 1.0,
  kerb: 1.25,
  grass: 5.5,
  gravel: 14.0,
  pit: 1.05,
};

export interface TireEvalInput {
  compound: TireCompoundId;
  weather: WeatherCondition;
  surface: SurfaceType;
  normalLoadN: number;
  slipRatio: number; // kappa: (omega * R - vx) / max(|vx|, 1)
  slipAngleRad: number; // alpha: atan2(vy, |vx|)
  camberRad: number;
  surfaceTempC: number;
  coreTempC: number;
  pressurePsi: number;
  wearPct: number;
  speedMps: number;
  isRear: boolean;
  /** Optional calibrated road-material friction cap at current surface wetness. */
  surfaceFrictionCoefficient?: number;
  /** Optional calibrated additional surface rolling-resistance coefficient. */
  surfaceRollingResistanceCoefficient?: number;
}

export interface TireEvalOutput {
  fx: number; // longitudinal N
  fy: number; // lateral N
  mz: number; // self-aligning torque Nm (for FFB)
  effectiveMu: number;
  frictionPowerW: number;
  rollingDragN: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export interface TireRelaxationState {
  longitudinalSlip: number;
  lateralSlipAngleRad: number;
  initialized: boolean;
}

export function createTireRelaxationState(): TireRelaxationState {
  return { longitudinalSlip: 0, lateralSlipAngleRad: 0, initialized: false };
}

/** First-order relaxation length. The time constant is L/V; a 2m/s floor keeps low-speed behavior finite. */
export function stepTireRelaxation(
  state: TireRelaxationState,
  rawSlipRatio: number,
  rawSlipAngleRad: number,
  speedMps: number,
  dt: number,
  longitudinalLengthM = 0.28,
  lateralLengthM = 0.42
): { slipRatio: number; slipAngleRad: number } {
  if (!Number.isFinite(dt) || dt <= 0) throw new RangeError('Tyre relaxation dt must be finite and positive');
  if (![rawSlipRatio, rawSlipAngleRad, speedMps, longitudinalLengthM, lateralLengthM].every(Number.isFinite) || longitudinalLengthM <= 0 || lateralLengthM <= 0) {
    throw new RangeError('Tyre relaxation inputs must be finite and lengths positive');
  }
  if (!state.initialized) {
    state.longitudinalSlip = rawSlipRatio;
    state.lateralSlipAngleRad = rawSlipAngleRad;
    state.initialized = true;
  } else {
    const effectiveSpeed = Math.max(2, Math.abs(speedMps));
    const longBlend = 1 - Math.exp((-effectiveSpeed * dt) / longitudinalLengthM);
    const latBlend = 1 - Math.exp((-effectiveSpeed * dt) / lateralLengthM);
    state.longitudinalSlip += (rawSlipRatio - state.longitudinalSlip) * longBlend;
    state.lateralSlipAngleRad += (rawSlipAngleRad - state.lateralSlipAngleRad) * latBlend;
  }
  return { slipRatio: state.longitudinalSlip, slipAngleRad: state.lateralSlipAngleRad };
}

/**
 * Evaluates Pacejka Magic Formula tire forces with load sensitivity,
 * thermal window, pressure curve, camber thrust, wear, and combined slip ellipse.
 */
export function evaluatePacejkaTire(input: TireEvalInput): TireEvalOutput {
  const fz = Math.max(0, input.normalLoadN);
  if (fz < 15) {
    return {
      fx: 0,
      fy: 0,
      mz: 0,
      effectiveMu: 0,
      frictionPowerW: 0,
      rollingDragN: 0,
    };
  }

  const c = TIRE_COMPOUNDS[input.compound];

  // Weather base grip interpolation + aquaplaning at high speed on slicks in wet
  let weatherMu = c.peakMuDry;
  if (input.weather === 'damp') {
    weatherMu = c.peakMuDry * 0.65 + c.peakMuWet * 0.35;
  } else if (input.weather === 'wet') {
    weatherMu = c.peakMuWet;
    if (input.compound === 'soft' || input.compound === 'medium' || input.compound === 'hard') {
      const aquaFactor = clamp((input.speedMps - 35) / 45, 0, 0.45);
      weatherMu *= 1 - aquaFactor;
    }
  }

  // Load sensitivity: F1 tires lose peak mu as vertical load increases (reference 3500 N)
  const fzRef = 3500;
  const loadRatio = fz / fzRef;
  const loadSensitivity = clamp(Math.pow(Math.max(0.2, loadRatio), -0.14), 0.72, 1.18);

  // Thermal grip curve (weighted 40% surface, 60% core)
  const effTemp = input.surfaceTempC * 0.4 + input.coreTempC * 0.6;
  const tempDelta = Math.abs(effTemp - c.optimalTempC) / c.tempWindowHalfC;
  const thermalFactor = clamp(1 - 0.22 * tempDelta * tempDelta, 0.64, 1.02);

  // Pressure sensitivity (deviation from optimal hot PSI)
  const pressureDelta = Math.abs(input.pressurePsi - c.optimalPressurePsi);
  const pressureFactor = clamp(1 - 0.012 * pressureDelta * pressureDelta, 0.85, 1.0);

  // Compound degradation (cliiff after ~75% wear)
  const wearNorm = clamp(input.wearPct / 100, 0, 1);
  const wearFactor =
    wearNorm < 0.72
      ? 1 - 0.14 * wearNorm
      : 1 - 0.14 * 0.72 - 0.55 * (wearNorm - 0.72);

  const surfaceMult = SURFACE_FRICTION_MULTIPLIER[input.surface];
  const rearScale = input.isRear ? 1.08 : 1.0;

  const tyreMuPeak =
    weatherMu * loadSensitivity * thermalFactor * pressureFactor * wearFactor * surfaceMult * rearScale;
  const materialMuCap =
    input.surfaceFrictionCoefficient !== undefined && Number.isFinite(input.surfaceFrictionCoefficient)
      ? Math.max(0, input.surfaceFrictionCoefficient)
      : Infinity;
  // A calibrated material cap is authoritative, including very low or zero
  // friction surfaces. The legacy 0.05 numerical floor applies only when no
  // reference-calibrated material coefficient is supplied.
  const muPeak = materialMuCap < Infinity
    ? Math.min(Math.max(0, tyreMuPeak), materialMuCap)
    : Math.max(0.05, tyreMuPeak);

  // Pacejka Magic Formula: y = D * sin(C * atan(B*x - E*(B*x - atan(B*x))))
  const kappa = clamp(input.slipRatio, -1.5, 1.5);
  const alphaDeg = clamp((input.slipAngleRad * 180) / Math.PI, -45, 45);
  // Normalize slip angle into radians-like scale for Pacejka B
  const alphaNorm = Math.tan(clamp(input.slipAngleRad, -1.2, 1.2));

  // Stiffness decreases when tire is cold or worn; rear tires have slightly higher cornering stiffness for stability
  const stiffnessMod = clamp(0.82 + 0.18 * thermalFactor, 0.72, 1.1) * (1 - 0.15 * wearNorm);
  const B_long = c.stiffnessB * 0.95 * stiffnessMod;
  const B_lat = c.stiffnessB * (input.isRear ? 1.02 : 0.9) * stiffnessMod;

  const D = muPeak * fz;

  const Bx_long = B_long * kappa;
  const fx0 = D * Math.sin(c.shapeC_long * Math.atan(Bx_long - c.curvatureE * (Bx_long - Math.atan(Bx_long))));

  // Camber thrust shifts effective lateral slip slightly
  const camberShift = input.camberRad * 0.14;
  const alphaEff = alphaNorm + camberShift;
  const Bx_lat = B_lat * alphaEff;
  const fy0 = -D * Math.sin(c.shapeC_lat * Math.atan(Bx_lat - c.curvatureE * (Bx_lat - Math.atan(Bx_lat))));

  // Radial combined-slip friction circle: the resultant cannot exceed mu_peak * Fz.
  // This stable approximation does not model measured anisotropic interaction coefficients.
  const pureResultant = Math.hypot(fx0, fy0);
  const combinedScale = pureResultant > D && pureResultant > 0 ? D / pureResultant : 1;
  const fx = fx0 * combinedScale;
  const fy = fy0 * combinedScale;

  // Self-aligning torque Mz (pneumatic trail * lateral force, drops past peak slip angle)
  const pneumaticTrail = 0.036 * Math.exp(-Math.abs(alphaDeg) / 9.5);
  const mz = -fy * pneumaticTrail;

  // Quasi-steady dissipated work: each force component times its contact-patch slip velocity.
  const referenceSpeed = Math.abs(input.speedMps);
  const longitudinalSlipSpeed = Math.abs(kappa) * referenceSpeed;
  const lateralSlipSpeed = Math.abs(Math.tan(clamp(input.slipAngleRad, -1.2, 1.2))) * referenceSpeed;
  const frictionPowerW = Math.abs(fx) * longitudinalSlipSpeed + Math.abs(fy) * lateralSlipSpeed;

  const rollingCoefficient =
    input.surfaceRollingResistanceCoefficient !== undefined &&
    Number.isFinite(input.surfaceRollingResistanceCoefficient)
      ? c.rollingResistCoeff + Math.max(0, input.surfaceRollingResistanceCoefficient)
      : c.rollingResistCoeff * SURFACE_ROLLING_DRAG_MULT[input.surface];
  const rollingDragN =
    fz *
    rollingCoefficient *
    (1 + 0.004 * Math.max(0, input.speedMps - 20)) *
    clamp(c.optimalPressurePsi / Math.max(14, input.pressurePsi), 0.85, 1.3);

  return {
    fx,
    fy,
    mz,
    effectiveMu: muPeak,
    frictionPowerW,
    rollingDragN,
  };
}

/**
 * Updates tire surface/core temperatures, hot pressure, and wear over dt.
 */
export function stepTireThermalsAndWear(
  dt: number,
  compound: TireCompoundId,
  weather: WeatherCondition,
  frictionPowerW: number,
  brakeEnergyW: number,
  speedMps: number,
  surfaceTempC: number,
  coreTempC: number,
  coldPressurePsi: number,
  wearPct: number
): {
  surfaceTempC: number;
  coreTempC: number;
  pressurePsi: number;
  wearPct: number;
} {
  const c = TIRE_COMPOUNDS[compound];
  const ambientC = weather === 'wet' ? 18 : weather === 'damp' ? 22 : 28;
  const trackTempC = weather === 'wet' ? 20 : weather === 'damp' ? 25 : 36;

  // Heat generation
  const surfaceHeatRate = (frictionPowerW * 0.0032) / 1.0;
  const brakeHeatRate = brakeEnergyW * 0.00018;

  // Convective + track conductive cooling
  const airCoolingCoeff = 0.018 + 0.0022 * speedMps;
  const wetCoolingMult = weather === 'wet' ? 2.1 : weather === 'damp' ? 1.45 : 1.0;
  const coolingToAir = (surfaceTempC - ambientC) * airCoolingCoeff * wetCoolingMult;
  const conductionToCore = (surfaceTempC - coreTempC) * 0.35;
  const coolingToTrack = (surfaceTempC - trackTempC) * 0.06 * wetCoolingMult;

  const newSurface = clamp(
    surfaceTempC + (surfaceHeatRate - coolingToAir - conductionToCore - coolingToTrack) * dt,
    ambientC - 2,
    165
  );

  // Core temp responds to conduction from surface + carcass flex + brake radiation
  const carcassWork = (speedMps * 0.14) * (weather === 'dry' ? 1 : 0.7);
  const coreCooling = (coreTempC - ambientC) * 0.012 * wetCoolingMult;
  const newCore = clamp(
    coreTempC + (conductionToCore * 0.42 + brakeHeatRate + carcassWork - coreCooling) * dt,
    ambientC,
    145
  );

  // Ideal-gas update in absolute pressure, converted back to gauge psi.
  const atmosphericPsi = 14.6959;
  const newPressure = (coldPressurePsi + atmosphericPsi) * ((newCore + 273.15) / (25 + 273.15)) - atmosphericPsi;

  // Wear progression
  const thermalWearPenalty = newSurface > c.optimalTempC + 25 ? 1.65 : 1.0;
  const wearDelta = (frictionPowerW * 1.45e-6) * c.wearRate * thermalWearPenalty * dt;
  const newWear = clamp(wearPct + wearDelta, 0, 100);

  return {
    surfaceTempC: newSurface,
    coreTempC: newCore,
    pressurePsi: newPressure,
    wearPct: newWear,
  };
}
