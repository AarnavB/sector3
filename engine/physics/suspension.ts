import { CarSetup, ChassisSpec } from '../types';

export interface CornerSuspensionInput {
  compressionM: number; // positive = compressed beyond static sag
  compressionVelMps: number; // positive = compressing (bump)
  oppositeCompressionM: number;
  isFront: boolean;
  staticRideHeightMm: number;
  setup: CarSetup;
}

export interface CornerSuspensionOutput {
  normalForceN: number;
  rideHeightMm: number;
  bottomedOut: boolean;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Evaluates single corner spring + fast/slow bump-rebound damper + ARB + bumpstop.
 */
export function evaluateCornerSuspension(
  input: CornerSuspensionInput,
  staticCornerLoadN: number
): CornerSuspensionOutput {
  const springRateNPerM =
    (input.isFront ? input.setup.frontSpringRate : input.setup.rearSpringRate) * 1000;
  const arbRateNPerM =
    (input.isFront ? input.setup.frontAntiRollBar : input.setup.rearAntiRollBar) * 1000;

  const bumpMult = input.isFront
    ? input.setup.frontBumpDamping
    : input.setup.rearBumpDamping;
  const reboundMult = input.isFront
    ? input.setup.frontReboundDamping
    : input.setup.rearReboundDamping;

  // Critical-ish F1 damping base ~4800 N*s/m
  const baseDamper = 4600;
  const vel = input.compressionVelMps;
  let damperForceN = 0;
  if (vel >= 0) {
    // Bump: fast/slow knee at 0.08 m/s
    const slow = Math.min(vel, 0.08);
    const fast = Math.max(0, vel - 0.08);
    damperForceN = (slow * 1.0 + fast * 0.62) * baseDamper * bumpMult;
  } else {
    // Rebound
    const absV = -vel;
    const slow = Math.min(absV, 0.08);
    const fast = Math.max(0, absV - 0.08);
    damperForceN = -(slow * 1.15 + fast * 0.70) * baseDamper * reboundMult;
  }

  // Spring force around static ride position
  const springForceN = staticCornerLoadN + input.compressionM * springRateNPerM;

  // Anti-roll bar transfers force proportional to left-right compression difference
  const arbForceN = (input.compressionM - input.oppositeCompressionM) * arbRateNPerM;

  // Dynamic ride height
  const rideHeightMm = input.staticRideHeightMm - input.compressionM * 1000;
  let bumpstopForceN = 0;
  let bottomedOut = false;

  // Progressive packer / bumpstop engages below 4mm and plank hits asphalt at <= 0mm
  if (rideHeightMm < 4) {
    const penM = (4 - rideHeightMm) / 1000;
    bumpstopForceN = penM * 950000 + Math.max(0, vel) * 18000;
    if (rideHeightMm <= 0.5) {
      bottomedOut = true;
    }
  }

  const totalNormalN = clamp(springForceN + damperForceN + arbForceN + bumpstopForceN, 0, 28000);

  return {
    normalForceN: totalNormalN,
    rideHeightMm: Math.max(0, rideHeightMm),
    bottomedOut,
  };
}

/**
 * Computes Ackermann inner/outer front wheel steer angles from steering wheel angle.
 */
export function computeAckermannSteerAngles(
  steerInputNormalized: number, // -1 (right) .. +1 (left)
  chassis: ChassisSpec
): { leftSteerRad: number; rightSteerRad: number; centerSteerRad: number } {
  const maxRad = (chassis.steeringMaxWheelAngleDeg * Math.PI) / 180;
  const centerSteerRad = steerInputNormalized * maxRad;
  if (Math.abs(centerSteerRad) < 1e-5) {
    return { leftSteerRad: 0, rightSteerRad: 0, centerSteerRad: 0 };
  }

  const L = chassis.wheelbaseM;
  const W = chassis.frontTrackM;
  const ack = chassis.ackermannFactor;

  const turnRadius = L / Math.tan(Math.abs(centerSteerRad));
  const innerAck = Math.atan(L / Math.max(1.5, turnRadius - 0.5 * W));
  const outerAck = Math.atan(L / Math.max(1.5, turnRadius + 0.5 * W));

  const absCenter = Math.abs(centerSteerRad);
  const inner = absCenter * (1 - ack) + innerAck * ack;
  const outer = absCenter * (1 - ack) + outerAck * ack;

  if (centerSteerRad > 0) {
    // Turning left: left wheel is inner
    return {
      leftSteerRad: inner,
      rightSteerRad: outer,
      centerSteerRad,
    };
  } else {
    // Turning right: right wheel is inner
    return {
      leftSteerRad: -outer,
      rightSteerRad: -inner,
      centerSteerRad,
    };
  }
}
