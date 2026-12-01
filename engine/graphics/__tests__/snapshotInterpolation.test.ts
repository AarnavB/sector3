import assert from 'node:assert/strict';
import type { CarPhysicsSnapshot } from '../../types';
import { createEmptyAeroTelemetry } from '../../physics/aero';
import {
  calculateInterpolationAlpha,
  createRenderSnapshot,
  interpolateRenderSnapshot,
} from '../snapshotInterpolation';

function makeSnapshot(
  pos: [number, number, number],
  quat: [number, number, number, number],
  wheelAngle: number,
  progress: number,
  trafficX: number
): CarPhysicsSnapshot {
  return {
    timestamp: 0,
    simTime: 1,
    pos,
    quat,
    vel: [0, 0, 0],
    angVel: [0, 0, 0],
    speedMps: 0,
    speedKph: 0,
    accelLongG: 0,
    accelLatG: 0,
    accelVertG: 0,
    yawRateRadS: 0,
    pitchRad: 0,
    rollRad: 0,
    steerWheelAngleRad: 0,
    frontWheelSteerRad: 0,
    rpm: 0,
    gear: 1,
    throttleApplied: 0,
    brakeApplied: 0,
    clutchApplied: 0,
    turboBoostBar: 0,
    ersBatteryPct: 0,
    ersDeploying: false,
    manualOverrideActive: false,
    drsActive: false,
    drsAvailable: false,
    activeAeroXMode: false,
    pitLimiterActive: false,
    tcActive: false,
    absActive: false,
    aero: createEmptyAeroTelemetry(),
    downforceN: 0,
    dragN: 0,
    aeroBalanceFrontPct: 0,
    floorBottoming: false,
    porpoisingIntensity: 0,
    dirtyAirFactor: 0,
    slipstreamGainN: 0,
    tires: [] as unknown as CarPhysicsSnapshot['tires'],
    wheelRotationsRad: [wheelAngle, 0, 0, 0],
    trackProgressFrac: progress,
    distanceAlongTrackM: 0,
    lateralOffsetM: 0,
    currentLap: 1,
    currentLapTimeS: 0,
    lastLapTimeS: null,
    bestLapTimeS: null,
    deltaToBestS: 0,
    currentSector: 1,
    sectorTimesS: [null, null, null],
    bestSectorTimesS: [null, null, null],
    offTrack: false,
    inPitLane: false,
    lapValid: true,
    ffbTorqueNormalized: 0,
    kerbRumbleIntensity: 0,
    tireScrubIntensity: 0,
    bottomingIntensity: 0,
    shiftClunkTrigger: 0,
    trafficCars: [{
      id: 1,
      pos: [trafficX, 0, 0],
      quat,
      speedKph: 120,
      progressFrac: progress,
      color: '#ffffff',
    }],
  };
}

const previous = makeSnapshot(
  [0, 0, 0],
  [0, 0, 0, 1],
  Math.PI - 0.1,
  0.99,
  0
);
const current = makeSnapshot(
  [10, 4, -2],
  [0, 1, 0, 0],
  -Math.PI + 0.1,
  0.01,
  6
);

const alpha = calculateInterpolationAlpha(100, 108, 112);
assert.ok(Math.abs(alpha - 0.5) < 1e-9, 'render clock should interpolate halfway through a delayed snapshot interval');
assert.equal(calculateInterpolationAlpha(100, 100, 120), 1, 'invalid/zero interval should use the newest snapshot');

const output = createRenderSnapshot(previous);
interpolateRenderSnapshot(previous, current, 0.5, output);

assert.deepEqual(output.pos, [5, 2, -1], 'position should be linearly interpolated');
assert.ok(Math.abs(Math.hypot(...output.quat) - 1) < 1e-9, 'interpolated quaternion should remain normalized');
assert.ok(output.quat[1] > 0.7 && output.quat[3] > 0.7, 'quaternion should follow the shortest spherical path');
assert.ok(Math.abs(Math.abs(output.wheelRotationsRad[0]) - Math.PI) < 0.02, 'wheel rotation should cross the ±π boundary by the short arc');
assert.ok(output.trackProgressFrac < 0.001 || output.trackProgressFrac > 0.999, 'track progress should wrap across the start/finish line');
assert.ok(Math.abs(output.trafficCars[0].pos[0] - 3) < 1e-9, 'traffic positions should be interpolated by stable car id');

console.log('✓ Render snapshot interpolation checks passed');
