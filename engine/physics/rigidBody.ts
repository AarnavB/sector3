import { ForceAccumulator, clearForceAccumulator } from './forceAccumulator';
import { Quaternion, normalizeQuaternion, multiplyQuaternions, rotateVector } from './quaternion';
import { Vector3, add, cross, scale } from './vector3';

export interface RigidBodyState {
  /** World position, metres. */
  positionWorld: Vector3;
  /** World linear velocity, metres/second. */
  velocityWorld: Vector3;
  /** World linear acceleration, metres/second squared. */
  accelerationWorld: Vector3;
  /** Body-to-world orientation. This is the authoritative attitude. */
  orientationBodyToWorld: Quaternion;
  /** Body-frame angular velocity, radians/second. */
  angularVelocityBody: Vector3;
  /** Body-frame angular acceleration, radians/second squared. */
  angularAccelerationBody: Vector3;
  massKg: number;
  /** Optional principal-axis translational effective mass [X,Y,Z], kg. */
  linearMassBodyKg?: Vector3;
  /** Diagonal body inertia [Ixx, Iyy, Izz], kg m^2. */
  inertiaBodyKgM2: Vector3;
}

export function createRigidBodyState(
  massKg: number,
  inertiaBodyKgM2: Vector3,
  positionWorld: Vector3 = { x: 0, y: 0, z: 0 }
): RigidBodyState {
  validateMassProperties(massKg, inertiaBodyKgM2);
  return {
    positionWorld: { ...positionWorld },
    velocityWorld: { x: 0, y: 0, z: 0 },
    accelerationWorld: { x: 0, y: 0, z: 0 },
    orientationBodyToWorld: { x: 0, y: 0, z: 0, w: 1 },
    angularVelocityBody: { x: 0, y: 0, z: 0 },
    angularAccelerationBody: { x: 0, y: 0, z: 0 },
    massKg,
    linearMassBodyKg: { x: massKg, y: massKg, z: massKg },
    inertiaBodyKgM2: { ...inertiaBodyKgM2 },
  };
}

function validateMassProperties(massKg: number, inertia: Vector3): void {
  if (!Number.isFinite(massKg) || massKg <= 0) {
    throw new RangeError('Rigid-body mass must be finite and positive');
  }
  if (
    !Number.isFinite(inertia.x) || inertia.x <= 0 ||
    !Number.isFinite(inertia.y) || inertia.y <= 0 ||
    !Number.isFinite(inertia.z) || inertia.z <= 0
  ) {
    throw new RangeError('Rigid-body diagonal inertia must be finite and positive');
  }
}

function quaternionDerivative(qInput: Quaternion, omegaBody: Vector3): Quaternion {
  const q = normalizeQuaternion(qInput);
  const omegaQ: Quaternion = { x: omegaBody.x, y: omegaBody.y, z: omegaBody.z, w: 0 };
  const product = multiplyQuaternions(q, omegaQ);
  return {
    x: 0.5 * product.x,
    y: 0.5 * product.y,
    z: 0.5 * product.z,
    w: 0.5 * product.w,
  };
}

function angularAcceleration(
  omega: Vector3,
  torque: Vector3,
  inertia: Vector3
): Vector3 {
  const angularMomentum = {
    x: inertia.x * omega.x,
    y: inertia.y * omega.y,
    z: inertia.z * omega.z,
  };
  const gyroscopic = cross(omega, angularMomentum);
  return {
    x: (torque.x - gyroscopic.x) / inertia.x,
    y: (torque.y - gyroscopic.y) / inertia.y,
    z: (torque.z - gyroscopic.z) / inertia.z,
  };
}

interface RotationDerivative {
  q: Quaternion;
  omega: Vector3;
}

interface RotationState {
  q: Quaternion;
  omega: Vector3;
}

function rotationDerivative(
  state: RotationState,
  torque: Vector3,
  inertia: Vector3
): RotationDerivative {
  return {
    q: quaternionDerivative(state.q, state.omega),
    omega: angularAcceleration(state.omega, torque, inertia),
  };
}

function combineRotation(
  state: RotationState,
  terms: Array<{ derivative: RotationDerivative; weight: number }>,
  dt: number
): RotationState {
  let q = { ...state.q };
  let omega = { ...state.omega };
  for (const term of terms) {
    q.x += term.derivative.q.x * dt * term.weight;
    q.y += term.derivative.q.y * dt * term.weight;
    q.z += term.derivative.q.z * dt * term.weight;
    q.w += term.derivative.q.w * dt * term.weight;
    omega = add(omega, scale(term.derivative.omega, dt * term.weight));
  }
  return { q: normalizeQuaternion(q), omega };
}

/**
 * Advance a free rigid body under one constant body-frame wrench.
 *
 * Translation uses the exact constant-acceleration position update for the
 * force sample held over this fixed step. Rotation uses coupled RK4 integration
 * of q_dot = 1/2 q ⊗ omega and Euler's body equation
 * I omega_dot + omega × (I omega) = torque. At 240 Hz this provides a stable,
 * deterministic update while preserving gyroscopic coupling. Forces are
 * re-evaluated by the vehicle after each fixed step; this is not a continuous
 * implicit contact solver.
 */
export function integrateRigidBody(
  body: RigidBodyState,
  accumulator: ForceAccumulator,
  dt: number
): void {
  if (!Number.isFinite(dt) || dt <= 0) {
    throw new RangeError('Rigid-body timestep must be finite and positive');
  }
  validateMassProperties(body.massKg, body.inertiaBodyKgM2);

  const q0 = normalizeQuaternion(body.orientationBodyToWorld);
  // The body-frame translational mass permits a sprung-mass vertical DOF while
  // preserving total vehicle mass in planar axes. Wheel vertical masses are
  // advanced independently by the four-corner contact model.
  const linearMass = body.linearMassBodyKg ?? { x: body.massKg, y: body.massKg, z: body.massKg };
  if (![linearMass.x, linearMass.y, linearMass.z].every((v) => Number.isFinite(v) && v > 0)) {
    throw new RangeError('Rigid-body translational mass components must be finite and positive');
  }
  const accelerationBody = {
    x: accumulator.forceBodyN.x / linearMass.x,
    y: accumulator.forceBodyN.y / linearMass.y,
    z: accumulator.forceBodyN.z / linearMass.z,
  };
  body.accelerationWorld = rotateVector(q0, accelerationBody);
  body.positionWorld = add(
    body.positionWorld,
    add(scale(body.velocityWorld, dt), scale(body.accelerationWorld, 0.5 * dt * dt))
  );
  body.velocityWorld = add(body.velocityWorld, scale(body.accelerationWorld, dt));

  const initial: RotationState = {
    q: q0,
    omega: { ...body.angularVelocityBody },
  };
  const torque = { ...accumulator.torqueBodyNm };
  const inertia = body.inertiaBodyKgM2;
  const k1 = rotationDerivative(initial, torque, inertia);
  const k2 = rotationDerivative(combineRotation(initial, [{ derivative: k1, weight: 0.5 }], dt), torque, inertia);
  const k3 = rotationDerivative(combineRotation(initial, [{ derivative: k2, weight: 0.5 }], dt), torque, inertia);
  const k4 = rotationDerivative(combineRotation(initial, [{ derivative: k3, weight: 1 }], dt), torque, inertia);

  const finalRotation = combineRotation(
    initial,
    [
      { derivative: k1, weight: 1 / 6 },
      { derivative: k2, weight: 1 / 3 },
      { derivative: k3, weight: 1 / 3 },
      { derivative: k4, weight: 1 / 6 },
    ],
    dt
  );
  body.orientationBodyToWorld = normalizeQuaternion(finalRotation.q);
  body.angularVelocityBody = finalRotation.omega;
  body.angularAccelerationBody = angularAcceleration(
    initial.omega,
    torque,
    inertia
  );

  clearForceAccumulator(accumulator);
}

