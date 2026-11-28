import { AeroSpec, CarSetup } from '../types';

export const AIR_DENSITY = 1.205; // kg/m^3 at sea level ~20C

export interface AeroEvalInput {
  spec: AeroSpec;
  setup: CarSetup;
  speedMps: number;
  frontRideHeightMm: number;
  rearRideHeightMm: number;
  pitchRad: number; // positive = nose up
  rollRad: number;
  throttle: number; // 0..1 for blown diffuser
  drsActive: boolean;
  activeAeroXMode: boolean; // 2026 X-mode
  slipstreamFactor: number; // 0..1 (1 = right behind lead car)
  dirtyAirFactor: number; // 0..1
}

export interface AeroEvalOutput {
  downforceFrontN: number;
  downforceRearN: number;
  totalDownforceN: number;
  dragN: number;
  aeroBalanceFrontPct: number;
  floorBottoming: boolean;
  porpoisingForceN: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Evaluates multi-element F1 aerodynamics:
 * - Front & Rear wing Cl/Cd
 * - Ground-effect Venturi floor with stall & porpoising
 * - Blown diffuser (2010-2013 V8 era)
 * - DRS & 2026 Active Aero (Z-mode / X-mode)
 * - Slipstream drag reduction & dirty-air front downforce loss
 */
export function evaluateAerodynamics(input: AeroEvalInput): AeroEvalOutput {
  const { spec, setup, speedMps } = input;
  const v2 = speedMps * Math.abs(speedMps);
  const q = 0.5 * AIR_DENSITY * v2;

  if (q < 0.5) {
    return {
      downforceFrontN: 0,
      downforceRearN: 0,
      totalDownforceN: 0,
      dragN: 0,
      aeroBalanceFrontPct: spec.aeroBalanceBaseFrontPct,
      floorBottoming: false,
      porpoisingForceN: 0,
    };
  }

  // Wing contributions
  let frontWingClA = setup.frontWingAngle * spec.frontWingClPerDeg;
  let rearWingClA = setup.rearWingAngle * spec.rearWingClPerDeg;
  let wingCdA = (setup.frontWingAngle + setup.rearWingAngle) * spec.wingCdPerDeg;

  // Active Aero adjustments
  if (spec.activeAeroMode === 'drs' && input.drsActive) {
    rearWingClA *= 1 - spec.drsRearDownforceReduction;
    wingCdA *= 1 - spec.drsDragReduction;
  } else if (spec.activeAeroMode === 'xz_active' && input.activeAeroXMode) {
    frontWingClA *= 1 - spec.xModeDownforceReduction;
    rearWingClA *= 1 - spec.xModeDownforceReduction;
    wingCdA *= 1 - spec.xModeDragReduction;
  }

  // Ground-effect Venturi floor
  const avgRideHeightMm = 0.5 * (input.frontRideHeightMm + input.rearRideHeightMm);
  let floorClA = 0;
  let floorBottoming = false;
  let porpoisingForceN = 0;

  if (spec.groundEffect.enabled) {
    const ge = spec.groundEffect;
    const rhDelta = avgRideHeightMm - ge.optimalRideHeightMm;
    if (avgRideHeightMm <= ge.stallRideHeightMm) {
      // Floor stalls violently when touching asphalt -> sudden loss of downforce (porpoising)
      const stallFrac = clamp(
        (ge.stallRideHeightMm - avgRideHeightMm) / Math.max(4, ge.stallRideHeightMm),
        0,
        1
      );
      floorClA = ge.peakClA * (1 - 0.62 * stallFrac);
      floorBottoming = avgRideHeightMm <= 3;
      porpoisingForceN = q * ge.peakClA * 0.52 * ge.porpoisingTendency * stallFrac;
    } else if (rhDelta >= 0) {
      // Exponential drop-off as car rises above optimal Venturi seal
      floorClA = ge.peakClA * Math.exp(-rhDelta * ge.sensitivitySlope);
    } else {
      // Between stall and optimal height
      const t = (avgRideHeightMm - ge.stallRideHeightMm) / Math.max(1, ge.optimalRideHeightMm - ge.stallRideHeightMm);
      floorClA = ge.peakClA * (0.85 + 0.15 * t);
    }
  } else {
    // Flat floor cars still get modest ground proximity boost
    floorClA = 0.65 * Math.exp(-Math.max(0, avgRideHeightMm - 25) * 0.015);
    floorBottoming = avgRideHeightMm <= 2;
  }

  // Blown diffuser effect (exhaust gases seal rear floor on-throttle)
  const blownBoost = spec.blownDiffuserFactor * (0.35 + 0.65 * input.throttle);
  const blownClA = floorClA * blownBoost * 0.42;

  // Pitch rake shift: higher rear ride height vs front shifts aero balance forward
  const rakeMm = input.rearRideHeightMm - input.frontRideHeightMm;
  const rakeBalanceShiftPct = clamp((rakeMm - 15) * 0.12, -5.5, 5.5);

  // Dirty air wake hits front wing & Venturi floor hardest
  const dirtyAirLoss = clamp(input.dirtyAirFactor * spec.dirtyAirSensitivity, 0, 0.32);
  const frontDirtyMult = 1 - dirtyAirLoss * 1.15;
  const rearDirtyMult = 1 - dirtyAirLoss * 0.65;

  // Slipstream reduces drag up to 26%
  const slipstreamDragMult = 1 - clamp(input.slipstreamFactor * 0.26, 0, 0.28);

  const baseClA = spec.baseLiftCoeffClA;
  const totalFloorAndBodyClA = baseClA + floorClA + blownClA;

  // Split floor/body between front & rear based on base balance + rake
  const frontFrac = clamp((spec.aeroBalanceBaseFrontPct + rakeBalanceShiftPct) / 100, 0.30, 0.62);
  const rearFrac = 1 - frontFrac;

  const downforceFrontN = Math.max(
    0,
    q * (frontWingClA + totalFloorAndBodyClA * frontFrac) * frontDirtyMult
  );
  const downforceRearN = Math.max(
    0,
    q * (rearWingClA + totalFloorAndBodyClA * rearFrac) * rearDirtyMult
  );
  const totalDownforceN = downforceFrontN + downforceRearN;

  // Induced drag from downforce + base CdA + wing CdA
  const inducedCdA = 0.042 * (floorClA + frontWingClA + rearWingClA);
  const totalCdA = (spec.baseDragAreaCdA + wingCdA + inducedCdA) * slipstreamDragMult;
  const dragN = q * totalCdA;

  const aeroBalanceFrontPct =
    totalDownforceN > 10 ? (downforceFrontN / totalDownforceN) * 100 : spec.aeroBalanceBaseFrontPct;

  return {
    downforceFrontN,
    downforceRearN,
    totalDownforceN,
    dragN,
    aeroBalanceFrontPct,
    floorBottoming,
    porpoisingForceN,
  };
}
