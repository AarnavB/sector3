import {
  AeroEnvironment,
  AeroSpec,
  AeroTelemetry,
  CarSetup,
} from '../types';
import { Vector3 } from './vector3';
import { interpolateAeroRideHeightMap } from './aeroMaps';

export const DEFAULT_AERO_ENVIRONMENT: AeroEnvironment = {
  airDensityKgM3: 1.225,
  windVelocityWorldMps: [0, 0, 0],
};

export interface AeroWakeInput {
  intensity: number;
  frontLoadLoss: number;
  rearLoadLoss: number;
  floorLoadLoss: number;
  dragReduction: number;
}

export interface AeroEvalInput {
  spec: AeroSpec;
  setup: CarSetup;
  /** Legacy fallback for direct callers; production passes relativeAirVelocityBodyMps. */
  speedMps?: number;
  relativeAirVelocityBodyMps?: Vector3;
  airDensityKgM3?: number;
  frontRideHeightMm: number;
  rearRideHeightMm: number;
  frontRideHeightLeftMm?: number;
  frontRideHeightRightMm?: number;
  rearRideHeightLeftMm?: number;
  rearRideHeightRightMm?: number;
  pitchRad: number;
  rollRad: number;
  throttle: number;
  drsActive: boolean;
  activeAeroXMode: boolean;
  drsDeployment?: number;
  activeAeroDeployment?: number;
  /** Legacy scalar inputs remain accepted for older test harnesses/config consumers. */
  slipstreamFactor?: number;
  dirtyAirFactor?: number;
  wake?: AeroWakeInput;
  wheelbaseM?: number;
  frontAxleZ?: number;
  rearAxleZ?: number;
}

export interface AeroEvalOutput extends AeroTelemetry {
  floorBottoming: boolean;
  /** Deprecated compatibility field. Kept at zero: porpoising must emerge from coupled dynamics. */
  porpoisingForceN: number;
  dragCenterBodyM: [number, number, number];
  sideForceCenterBodyM: [number, number, number];
  frontWingCenterBodyM: [number, number, number];
  rearWingCenterBodyM: [number, number, number];
  bodyFrontCenterBodyM: [number, number, number];
  bodyRearCenterBodyM: [number, number, number];
  floorFrontCenterBodyM: [number, number, number];
  diffuserCenterBodyM: [number, number, number];
}

const RAD = 180 / Math.PI;
const EPSILON = 1e-9;
// Broad numerical safety bounds, not physical operating targets or calibration data.
const MAX_RELATIVE_AIR_SPEED_MPS = 250;
const MAX_EFFECTIVE_AREA_M2 = 25;
const MAX_RIDE_HEIGHT_MM = 500;

function clamp(value: number, min: number, max: number): number {
  return Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : min;
}

function finite(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) ? value : fallback;
}

function vec(value?: Vector3): Vector3 {
  if (!value || ![value.x, value.y, value.z].every(Number.isFinite)) {
    return { x: 0, y: 0, z: 0 };
  }
  const speed = Math.hypot(value.x, value.y, value.z);
  if (!Number.isFinite(speed)) return { x: 0, y: 0, z: 0 };
  if (speed <= MAX_RELATIVE_AIR_SPEED_MPS) return value;
  const scale = MAX_RELATIVE_AIR_SPEED_MPS / speed;
  return { x: value.x * scale, y: value.y * scale, z: value.z * scale };
}

function point(value: [number, number, number] | undefined, fallback: [number, number, number]): [number, number, number] {
  const source = value && value.every(Number.isFinite) ? value : fallback;
  // Keep a malformed centre-of-pressure or wheelbase input from creating unbounded chassis moments.
  return [
    clamp(source[0], -10, 10),
    clamp(source[1], -10, 10),
    clamp(source[2], -10, 10),
  ];
}

function smoothWingArea(angleDeg: number, areaPerDeg: number): number {
  const positiveAngle = Math.max(0, angleDeg);
  const rawArea = positiveAngle * Math.max(0, areaPerDeg);
  // Smooth tanh saturation and a smooth post-stall loss avoid force discontinuities.
  // The 36° plateau and 42°/4° decline are provisional regularisation curves, not measured stall data.
  const x = positiveAngle / 36;
  const saturation = x > 1e-6 ? Math.tanh(x) / x : 1;
  const postStall = 1 - 0.48 / (1 + Math.exp(-(positiveAngle - 42) / 4));
  return Math.max(0, rawArea * saturation * postStall);
}

function smoothRideHeightResponse(
  rideHeightMm: number,
  optimalMm: number,
  stallMm: number,
  sensitivityPerMm: number,
  enabled: boolean
): number {
  const rh = Math.max(0, rideHeightMm);
  const highRideLoss = Math.exp(-Math.max(0, rh - Math.max(1, optimalMm)) * Math.max(0, sensitivityPerMm));
  const transitionWidth = Math.max(1.5, Math.abs(optimalMm - stallMm) * 0.24);
  const lowRideRecovery = 1 / (1 + Math.exp(-(rh - stallMm) / transitionWidth));
  const floorSeal = enabled ? 0.12 + 0.88 * lowRideRecovery : 0.58 + 0.42 * lowRideRecovery;
  return clamp(highRideLoss * floorSeal, 0, 1.15);
}

function accumulateMoment(total: Vector3, pointM: [number, number, number], forceN: Vector3): void {
  total.x += pointM[1] * forceN.z - pointM[2] * forceN.y;
  total.y += pointM[2] * forceN.x - pointM[0] * forceN.z;
  total.z += pointM[0] * forceN.y - pointM[1] * forceN.x;
}

export function createEmptyAeroTelemetry(): AeroTelemetry {
  const cp: AeroTelemetry['centersOfPressure'] = {
    frontWingBodyM: [0, 0.2, 1],
    rearWingBodyM: [0, 0.35, -1],
    floorFrontBodyM: [0, -0.05, 0.5],
    diffuserBodyM: [0, -0.05, -0.5],
    dragBodyM: [0, 0.1, 0],
    sideForceBodyM: [0, 0.45, 0],
  };
  return {
    airDensityKgM3: DEFAULT_AERO_ENVIRONMENT.airDensityKgM3,
    dynamicPressurePa: 0,
    dragForceBodyN: [0, 0, 0],
    relativeAirSpeedMps: 0,
    relativeAirVelocityBodyMps: [0, 0, 0],
    downforceFrontN: 0,
    downforceRearN: 0,
    totalDownforceN: 0,
    frontWingDownforceN: 0,
    rearWingDownforceN: 0,
    bodyFrontDownforceN: 0,
    bodyRearDownforceN: 0,
    floorFrontDownforceN: 0,
    floorRearDownforceN: 0,
    dragN: 0,
    dragAreaCdA: 0,
    bodyDragN: 0,
    exposedWheelDragN: 0,
    coolingDragN: 0,
    wingDragN: 0,
    inducedDragN: 0,
    sideForceN: 0,
    aeroBalanceFrontPct: 50,
    frontRideHeightMm: 0,
    rearRideHeightMm: 0,
    floorPerformanceFront: 0,
    floorPerformanceRear: 0,
    drsDeployment: 0,
    activeAeroDeployment: 0,
    dirtyAirIntensity: 0,
    dirtyAirFrontLoss: 0,
    dirtyAirRearLoss: 0,
    wakeDragReductionN: 0,
    pitchMomentNm: 0,
    rollMomentNm: 0,
    yawMomentNm: 0,
    centersOfPressure: cp,
  };
}

/**
 * Deterministic quasi-steady aerodynamic approximation. Coefficient areas are
 * effective C×A values in m²; all force magnitudes are q×area. Existing era
 * values remain provisional until replaced with traceable vehicle data.
 */
export function evaluateAerodynamics(input: AeroEvalInput): AeroEvalOutput {
  const { spec, setup } = input;
  const relativeAir = vec(input.relativeAirVelocityBodyMps ?? {
    x: 0,
    y: 0,
    z: finite(input.speedMps, 0),
  });
  const relativeAirSpeed = Math.hypot(relativeAir.x, relativeAir.y, relativeAir.z);
  const density = clamp(finite(input.airDensityKgM3, DEFAULT_AERO_ENVIRONMENT.airDensityKgM3), 0.3, 2.0);
  const q = 0.5 * density * relativeAirSpeed * relativeAirSpeed;

  const frontAxleZ = clamp(finite(input.frontAxleZ, finite(input.wheelbaseM, 3.4) * 0.54), -10, 10);
  const rearAxleZ = clamp(finite(input.rearAxleZ, finite(input.wheelbaseM, 3.4) - frontAxleZ), -10, 10);
  const centers = spec.centersOfPressure;
  const cpFrontWing = point(centers?.frontWingBodyM, [0, 0.22, frontAxleZ + 0.22]);
  const cpRearWing = point(centers?.rearWingBodyM, [0, 0.34, -rearAxleZ - 0.18]);
  const cpFloorFront = point(centers?.floorFrontBodyM, [0, -0.06, frontAxleZ * 0.42]);
  const cpDiffuser = point(centers?.diffuserBodyM, [0, -0.05, -rearAxleZ * 0.45]);
  const cpDrag = point(centers?.dragBodyM, [0, 0.12, 0]);
  const cpSide = point(centers?.sideForceBodyM, [0, 0.45, 0]);

  const drsDeployment = clamp(
    finite(input.drsDeployment, input.drsActive ? 1 : 0),
    0,
    1
  ) * (spec.activeAeroMode === 'drs' ? 1 : 0);
  const activeDeployment = clamp(
    finite(input.activeAeroDeployment, input.activeAeroXMode ? 1 : 0),
    0,
    1
  ) * (spec.activeAeroMode === 'xz_active' ? 1 : 0);

  // Chassis pitch/roll are already represented here: world-relative airflow is
  // transformed into body axes by VehicleDynamicsEngine before this evaluation.
  // Per-corner ride heights likewise encode chassis pitch, roll and static rake
  // for the floor map; do not apply a second attitude multiplier here.
  const yawAngleRad = Math.atan2(relativeAir.x, Math.max(EPSILON, Math.hypot(relativeAir.y, relativeAir.z)));
  const alphaAngleDeg = Math.atan2(relativeAir.y, Math.max(EPSILON, Math.abs(relativeAir.z))) * RAD;
  const yawCos = Math.max(0, Math.cos(yawAngleRad));
  const wingYawScale = Math.pow(yawCos, 1.5);

  const frontWingSetting = clamp(finite(setup.frontWingAngle, 0), 0, 60);
  const rearWingSetting = clamp(finite(setup.rearWingAngle, 0), 0, 60);
  const frontWingAreaPerDeg = clamp(finite(spec.frontWingClPerDeg, 0), 0, 0.5);
  const rearWingAreaPerDeg = clamp(finite(spec.rearWingClPerDeg, 0), 0, 0.5);
  const wingDragPerDeg = clamp(finite(spec.wingCdPerDeg, 0), 0, 0.5);
  const frontWingAngle = frontWingSetting + alphaAngleDeg;
  const rearWingAngle = rearWingSetting + alphaAngleDeg;
  let frontWingArea = smoothWingArea(frontWingAngle, frontWingAreaPerDeg) * wingYawScale;
  let rearWingArea = smoothWingArea(rearWingAngle, rearWingAreaPerDeg) * wingYawScale;

  let frontWingCdA = frontWingSetting * wingDragPerDeg;
  let rearWingCdA = rearWingSetting * wingDragPerDeg;

  if (drsDeployment > 0) {
    rearWingArea *= 1 - clamp(spec.drsRearDownforceReduction, 0, 0.85) * drsDeployment;
    rearWingCdA *= 1 - clamp(spec.drsDragReduction, 0, 0.85) * drsDeployment;
  }
  if (activeDeployment > 0) {
    const loadMultiplier = 1 - clamp(spec.xModeDownforceReduction, 0, 0.85) * activeDeployment;
    const dragMultiplier = 1 - clamp(spec.xModeDragReduction, 0, 0.85) * activeDeployment;
    frontWingArea *= loadMultiplier;
    rearWingArea *= loadMultiplier;
    frontWingCdA *= dragMultiplier;
    rearWingCdA *= dragMultiplier;
  }

  const fallbackRideHeight = finite(
    input.frontRideHeightMm,
    finite(setup.frontRideHeightMm, finite(spec.groundEffect.optimalRideHeightMm, 20))
  );
  const frontLeftRh = clamp(finite(input.frontRideHeightLeftMm, fallbackRideHeight), 0, MAX_RIDE_HEIGHT_MM);
  const frontRightRh = clamp(finite(input.frontRideHeightRightMm, fallbackRideHeight), 0, MAX_RIDE_HEIGHT_MM);
  const rearFallbackRideHeight = finite(
    input.rearRideHeightMm,
    finite(setup.rearRideHeightMm, finite(spec.groundEffect.optimalRideHeightMm, 20))
  );
  const rearLeftRh = clamp(finite(input.rearRideHeightLeftMm, rearFallbackRideHeight), 0, MAX_RIDE_HEIGHT_MM);
  const rearRightRh = clamp(finite(input.rearRideHeightRightMm, rearFallbackRideHeight), 0, MAX_RIDE_HEIGHT_MM);
  const map = spec.groundEffect.rideHeightMap;
  const useMap = !!map;
  const leftMap = useMap ? interpolateAeroRideHeightMap(map!, frontLeftRh, rearLeftRh) : null;
  const rightMap = useMap ? interpolateAeroRideHeightMap(map!, frontRightRh, rearRightRh) : null;

  let floorLeftFrontArea: number;
  let floorRightFrontArea: number;
  let floorLeftRearArea: number;
  let floorRightRearArea: number;
  if (leftMap && rightMap) {
    floorLeftFrontArea = leftMap.frontDownforceAreaM2;
    floorRightFrontArea = rightMap.frontDownforceAreaM2;
    floorLeftRearArea = leftMap.rearDownforceAreaM2;
    floorRightRearArea = rightMap.rearDownforceAreaM2;
  } else {
    const ge = spec.groundEffect;
    const floorBaseArea = clamp(finite(ge.peakClA, 0), 0, MAX_EFFECTIVE_AREA_M2);
    const baseFrontShare = clamp(spec.aeroBalanceBaseFrontPct / 100, 0.3, 0.62);
    const baseRearShare = 1 - baseFrontShare;
    const optimalRideHeightMm = clamp(finite(ge.optimalRideHeightMm, 20), 0, MAX_RIDE_HEIGHT_MM);
    const stallRideHeightMm = clamp(finite(ge.stallRideHeightMm, 4), 0, MAX_RIDE_HEIGHT_MM);
    const sensitivity = clamp(finite(ge.sensitivitySlope, 0.01), 0, 1) * (ge.enabled ? 1 : 0.45);
    floorLeftFrontArea = floorBaseArea * baseFrontShare *
      smoothRideHeightResponse(frontLeftRh, optimalRideHeightMm, stallRideHeightMm, sensitivity, ge.enabled);
    floorRightFrontArea = floorBaseArea * baseFrontShare *
      smoothRideHeightResponse(frontRightRh, optimalRideHeightMm, stallRideHeightMm, sensitivity, ge.enabled);
    floorLeftRearArea = floorBaseArea * baseRearShare *
      smoothRideHeightResponse(rearLeftRh, optimalRideHeightMm, stallRideHeightMm, sensitivity, ge.enabled);
    floorRightRearArea = floorBaseArea * baseRearShare *
      smoothRideHeightResponse(rearRightRh, optimalRideHeightMm, stallRideHeightMm, sensitivity, ge.enabled);
  }

  const yawFloorScale = 0.82 + 0.18 * wingYawScale;
  const floorLoadScale = yawFloorScale;
  let floorFrontArea = 0.5 * (floorLeftFrontArea + floorRightFrontArea) * floorLoadScale;
  let floorRearArea = 0.5 * (floorLeftRearArea + floorRightRearArea) * floorLoadScale;

  // Exhaust-blown diffuser is restricted to the rear floor and only the configured eras.
  const blownDiffuserScale = 1 + clamp(spec.blownDiffuserFactor, 0, 1) *
    (0.08 + 0.22 * clamp(input.throttle, 0, 1));
  floorRearArea *= blownDiffuserScale;

  const legacyWake = clamp(finite(input.dirtyAirFactor, 0) * clamp(spec.dirtyAirSensitivity, 0, 1), 0, 0.65);
  const wake = input.wake;
  const dirtyAirFrontLoss = clamp(
    finite(wake?.frontLoadLoss, legacyWake * 0.30) * clamp(spec.dirtyAirSensitivity, 0, 1),
    0,
    0.55
  );
  const dirtyAirRearLoss = clamp(
    finite(wake?.rearLoadLoss, legacyWake * 0.18) * clamp(spec.dirtyAirSensitivity, 0, 1),
    0,
    0.45
  );
  const dirtyAirFloorLoss = clamp(
    finite(wake?.floorLoadLoss, legacyWake * 0.12) * clamp(spec.dirtyAirSensitivity, 0, 1),
    0,
    0.35
  );
  const wakeDragReduction = clamp(
    finite(wake?.dragReduction, finite(input.slipstreamFactor, 0) * 0.17),
    0,
    0.28
  );

  const baseLiftArea = clamp(Math.abs(finite(spec.baseLiftCoeffClA, 0)), 0, MAX_EFFECTIVE_AREA_M2) * wingYawScale;
  const baseFrontShare = clamp(spec.aeroBalanceBaseFrontPct / 100, 0.3, 0.62);
  const baseBodyFrontArea = baseLiftArea * baseFrontShare;
  const baseBodyRearArea = baseLiftArea * (1 - baseFrontShare);

  const frontWingLoad = q * frontWingArea * (1 - dirtyAirFrontLoss);
  const rearWingLoad = q * rearWingArea * (1 - dirtyAirRearLoss);
  const bodyFrontLoad = q * baseBodyFrontArea * (1 - dirtyAirFrontLoss);
  const bodyRearLoad = q * baseBodyRearArea * (1 - dirtyAirRearLoss);
  const floorFrontLoad = q * floorFrontArea * (1 - dirtyAirFloorLoss);
  const floorRearLoad = q * floorRearArea * (1 - dirtyAirFloorLoss);

  const downforceFrontN = frontWingLoad + bodyFrontLoad + floorFrontLoad;
  const downforceRearN = rearWingLoad + bodyRearLoad + floorRearLoad;
  const totalDownforceN = downforceFrontN + downforceRearN;

  const dragAreas = spec.dragAreas;
  const legacyInstallationCdA = clamp(finite(spec.baseDragAreaCdA, 0), 0, MAX_EFFECTIVE_AREA_M2);
  const wheelCdA = clamp(finite(dragAreas?.exposedWheelsCdA, 0), 0, MAX_EFFECTIVE_AREA_M2);
  const coolingCdA = clamp(finite(dragAreas?.coolingCdA, 0), 0, MAX_EFFECTIVE_AREA_M2);
  // Unspecified body area is the residual legacy installation CdA after any
  // explicitly configured wheel/cooling components have been accounted for.
  const bodyCdA = dragAreas
    ? clamp(finite(dragAreas.bodyCdA, Math.max(0, legacyInstallationCdA - wheelCdA - coolingCdA)), 0, MAX_EFFECTIVE_AREA_M2)
    : legacyInstallationCdA;
  const wingCdA = frontWingCdA + rearWingCdA;
  // Finite-wing induced drag: CL² × S / (π × AR × e), using effective C×A as the lift-area proxy.
  // Defaults are generic provisional geometry, not measured values for any car era.
  const referenceArea = Math.max(0.5, finite(spec.referenceAreaM2, 1.5));
  const aspectRatio = Math.max(0.5, finite(spec.effectiveAspectRatio, 2.6));
  const efficiency = clamp(finite(spec.oswaldEfficiency, 0.82), 0.45, 1);
  const totalLiftArea = totalDownforceN / Math.max(q, EPSILON);
  const inducedCdA = q > 0
    ? (totalLiftArea * totalLiftArea) / (Math.PI * aspectRatio * efficiency * referenceArea)
    : 0;
  const yawDragMultiplier = 1 + 0.35 * Math.sin(yawAngleRad) ** 2;
  const baseDragArea = (bodyCdA + wheelCdA + coolingCdA) * yawDragMultiplier;
  const totalDragArea = (baseDragArea + wingCdA + inducedCdA) * (1 - wakeDragReduction);
  const bodyDragN = q * bodyCdA * yawDragMultiplier * (1 - wakeDragReduction);
  const exposedWheelDragN = q * wheelCdA * yawDragMultiplier * (1 - wakeDragReduction);
  const coolingDragN = q * coolingCdA * yawDragMultiplier * (1 - wakeDragReduction);
  const wingDragN = q * wingCdA * (1 - wakeDragReduction);
  const inducedDragN = q * inducedCdA * (1 - wakeDragReduction);
  const dragN = bodyDragN + exposedWheelDragN + coolingDragN + wingDragN + inducedDragN;
  const baseDragNWithoutWake = q * (baseDragArea + wingCdA + inducedCdA);
  const wakeDragReductionN = Math.max(0, baseDragNWithoutWake - dragN);

  // Sideforce is signed against lateral relative airflow; fallback coefficient area is provisional.
  const sideForceArea = clamp(finite(spec.sideForceAreaM2, bodyCdA * 0.35), 0, MAX_EFFECTIVE_AREA_M2);
  const sideForceN = -q * sideForceArea * Math.sin(yawAngleRad) * Math.cos(yawAngleRad);
  const dragForceBodyN: [number, number, number] = relativeAirSpeed > EPSILON
    ? [
        -dragN * relativeAir.x / relativeAirSpeed,
        -dragN * relativeAir.y / relativeAirSpeed,
        -dragN * relativeAir.z / relativeAirSpeed,
      ]
    : [0, 0, 0];

  const frontRideHeightMm = 0.5 * (frontLeftRh + frontRightRh);
  const rearRideHeightMm = 0.5 * (rearLeftRh + rearRightRh);
  const floorReference = Math.max(0.05, finite(spec.groundEffect.peakClA, 0.5));
  const floorPerformanceFront = clamp(floorFrontArea / Math.max(0.01, floorReference * baseFrontShare), 0, 1.5);
  const floorPerformanceRear = clamp(floorRearArea / Math.max(0.01, floorReference * (1 - baseFrontShare)), 0, 1.5);
  const floorBottoming = Math.min(frontLeftRh, frontRightRh, rearLeftRh, rearRightRh) <= 3.0;
  const aeroBalanceFrontPct = totalDownforceN > EPSILON
    ? (downforceFrontN / totalDownforceN) * 100
    : clamp(spec.aeroBalanceBaseFrontPct, 0, 100);

  const points = {
    frontWingBodyM: cpFrontWing,
    rearWingBodyM: cpRearWing,
    floorFrontBodyM: cpFloorFront,
    diffuserBodyM: cpDiffuser,
    dragBodyM: cpDrag,
    sideForceBodyM: cpSide,
  };
  const forceFrontWing = { x: 0, y: -frontWingLoad, z: 0 };
  const forceRearWing = { x: 0, y: -rearWingLoad, z: 0 };
  const forceBodyFront = { x: 0, y: -bodyFrontLoad, z: 0 };
  const forceBodyRear = { x: 0, y: -bodyRearLoad, z: 0 };
  const forceFloorFront = { x: 0, y: -floorFrontLoad, z: 0 };
  const forceFloorRear = { x: 0, y: -floorRearLoad, z: 0 };
  const forceDrag = { x: dragForceBodyN[0], y: dragForceBodyN[1], z: dragForceBodyN[2] };
  const forceSide = { x: sideForceN, y: 0, z: 0 };
  const totalMoment: Vector3 = { x: 0, y: 0, z: 0 };
  accumulateMoment(totalMoment, cpFrontWing, forceFrontWing);
  accumulateMoment(totalMoment, cpRearWing, forceRearWing);
  accumulateMoment(totalMoment, cpDrag, forceDrag);
  accumulateMoment(totalMoment, cpSide, forceSide);
  accumulateMoment(totalMoment, cpFloorFront, forceFloorFront);
  accumulateMoment(totalMoment, cpDiffuser, forceFloorRear);
  accumulateMoment(totalMoment, cpFloorFront, forceBodyFront);
  accumulateMoment(totalMoment, cpDiffuser, forceBodyRear);

  const telemetry: AeroTelemetry = {
    airDensityKgM3: density,
    dynamicPressurePa: q,
    dragForceBodyN: dragForceBodyN,
    relativeAirSpeedMps: relativeAirSpeed,
    relativeAirVelocityBodyMps: [relativeAir.x, relativeAir.y, relativeAir.z],
    downforceFrontN,
    downforceRearN,
    totalDownforceN,
    frontWingDownforceN: frontWingLoad,
    rearWingDownforceN: rearWingLoad,
    bodyFrontDownforceN: bodyFrontLoad,
    bodyRearDownforceN: bodyRearLoad,
    floorFrontDownforceN: floorFrontLoad,
    floorRearDownforceN: floorRearLoad,
    dragN,
    dragAreaCdA: totalDragArea,
    bodyDragN,
    exposedWheelDragN,
    coolingDragN,
    wingDragN,
    inducedDragN,
    sideForceN,
    aeroBalanceFrontPct,
    frontRideHeightMm,
    rearRideHeightMm,
    floorPerformanceFront,
    floorPerformanceRear,
    drsDeployment,
    activeAeroDeployment: activeDeployment,
    dirtyAirIntensity: clamp(finite(wake?.intensity, finite(input.dirtyAirFactor, 0)), 0, 1),
    dirtyAirFrontLoss,
    dirtyAirRearLoss,
    wakeDragReductionN,
    pitchMomentNm: totalMoment.x,
    rollMomentNm: totalMoment.z,
    yawMomentNm: totalMoment.y,
    centersOfPressure: points,
  };

  return {
    ...telemetry,
    floorBottoming,
    porpoisingForceN: 0,
    dragForceBodyN,
    dragCenterBodyM: cpDrag,
    sideForceCenterBodyM: cpSide,
    frontWingCenterBodyM: cpFrontWing,
    rearWingCenterBodyM: cpRearWing,
    bodyFrontCenterBodyM: cpFloorFront,
    bodyRearCenterBodyM: cpDiffuser,
    floorFrontCenterBodyM: cpFloorFront,
    diffuserCenterBodyM: cpDiffuser,
  };
}
