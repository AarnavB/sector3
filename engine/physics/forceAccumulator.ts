import { Quaternion, inverseRotateVector } from './quaternion';
import { Vector3, cross, add } from './vector3';

/** Net external wrench represented in vehicle body coordinates (N, N m). */
export interface ForceAccumulator {
  forceBodyN: Vector3;
  torqueBodyNm: Vector3;
}

export function createForceAccumulator(): ForceAccumulator {
  return {
    forceBodyN: { x: 0, y: 0, z: 0 },
    torqueBodyNm: { x: 0, y: 0, z: 0 },
  };
}

export function clearForceAccumulator(accumulator: ForceAccumulator): void {
  accumulator.forceBodyN = { x: 0, y: 0, z: 0 };
  accumulator.torqueBodyNm = { x: 0, y: 0, z: 0 };
}

export function addBodyTorque(accumulator: ForceAccumulator, torqueBodyNm: Vector3): void {
  accumulator.torqueBodyNm = add(accumulator.torqueBodyNm, torqueBodyNm);
}

export function addBodyForce(
  accumulator: ForceAccumulator,
  forceBodyN: Vector3,
  applicationPointBodyM: Vector3 = { x: 0, y: 0, z: 0 }
): void {
  accumulator.forceBodyN = add(accumulator.forceBodyN, forceBodyN);
  accumulator.torqueBodyNm = add(
    accumulator.torqueBodyNm,
    cross(applicationPointBodyM, forceBodyN)
  );
}

export function addWorldForceAtBodyPoint(
  accumulator: ForceAccumulator,
  orientationBodyToWorld: Quaternion,
  forceWorldN: Vector3,
  applicationPointBodyM: Vector3
): void {
  addBodyForce(
    accumulator,
    inverseRotateVector(orientationBodyToWorld, forceWorldN),
    applicationPointBodyM
  );
}
