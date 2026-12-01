import { ForceAccumulator, clearForceAccumulator } from './forceAccumulator';
import { Quaternion, normalizeQuaternion, multiplyQuaternions, inverseRotateVector, rotateVector } from './quaternion';
import { Vector3, add, cross, dot, magnitude, normalize, scale, subtract } from './vector3';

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

export interface StaticContactInput {
  /** Contact point in world coordinates, metres. */
  pointWorld: Vector3;
  /** Unit normal pointing from the obstacle into the body. */
  normalWorld: Vector3;
  /** Positive overlap depth along the contact normal, metres. */
  penetrationM: number;
  restitution?: number;
  friction?: number;
  correctionFraction?: number;
  maxCorrectionM?: number;
  penetrationSlopM?: number;
}

export interface StaticContactResult {
  normalImpulseNs: number;
  tangentialImpulseNs: number;
  closingSpeedMps: number;
  positionalCorrectionM: number;
  applied: boolean;
}

function inverseInertiaWorldMultiply(body: RigidBodyState, vectorWorld: Vector3): Vector3 {
  const vectorBody = inverseRotateVector(body.orientationBodyToWorld, vectorWorld);
  const inertia = body.inertiaBodyKgM2;
  return rotateVector(body.orientationBodyToWorld, {
    x: vectorBody.x / inertia.x,
    y: vectorBody.y / inertia.y,
    z: vectorBody.z / inertia.z,
  });
}

function contactEffectiveInverseMass(
  body: RigidBodyState,
  leverArmWorld: Vector3,
  directionWorld: Vector3
): number {
  const angularImpulseWorld = cross(leverArmWorld, directionWorld);
  const angularVelocityChangeWorld = inverseInertiaWorldMultiply(body, angularImpulseWorld);
  const angularPointVelocityChange = cross(angularVelocityChangeWorld, leverArmWorld);
  return 1 / body.massKg + dot(directionWorld, angularPointVelocityChange);
}

/** Apply an instantaneous world-space impulse at a world-space point. */
export function applyImpulseAtWorldPoint(
  body: RigidBodyState,
  impulseWorld: Vector3,
  pointWorld: Vector3
): void {
  if (
    ![impulseWorld.x, impulseWorld.y, impulseWorld.z, pointWorld.x, pointWorld.y, pointWorld.z]
      .every(Number.isFinite)
  ) {
    throw new RangeError('Contact impulse and point must be finite');
  }
  const leverArmWorld = {
    x: pointWorld.x - body.positionWorld.x,
    y: pointWorld.y - body.positionWorld.y,
    z: pointWorld.z - body.positionWorld.z,
  };
  const angularImpulseWorld = cross(leverArmWorld, impulseWorld);
  const angularImpulseBody = inverseRotateVector(
    body.orientationBodyToWorld,
    angularImpulseWorld
  );
  const inertia = body.inertiaBodyKgM2;

  body.velocityWorld = add(body.velocityWorld, scale(impulseWorld, 1 / body.massKg));
  body.angularVelocityBody = add(body.angularVelocityBody, {
    x: angularImpulseBody.x / inertia.x,
    y: angularImpulseBody.y / inertia.y,
    z: angularImpulseBody.z / inertia.z,
  });
}

/**
 * Resolve a single rigid-body contact against an immovable obstacle.
 *
 * The normal impulse and Coulomb-limited tangential impulse are applied at the
 * specified contact point, including the corresponding angular impulse through
 * the body's world orientation and diagonal body inertia. Small bounded
 * positional correction is used only to remove residual overlap; it is not the
 * primary collision response. Multiple simultaneous contacts and deformable
 * barriers require a broader contact solver and are not represented here.
 */
export function resolveStaticContact(
  body: RigidBodyState,
  input: StaticContactInput
): StaticContactResult {
  validateMassProperties(body.massKg, body.inertiaBodyKgM2);
  const finite = [
    input.pointWorld.x, input.pointWorld.y, input.pointWorld.z,
    input.normalWorld.x, input.normalWorld.y, input.normalWorld.z,
    input.penetrationM,
    input.restitution ?? 0,
    input.friction ?? 0,
    input.correctionFraction ?? 0.2,
    input.maxCorrectionM ?? 0.05,
    input.penetrationSlopM ?? 0.002,
  ];
  if (!finite.every(Number.isFinite) || input.penetrationM < 0) {
    throw new RangeError('Static contact data must be finite and penetration non-negative');
  }

  const normal = normalize(input.normalWorld);
  if (magnitude(normal) < 1e-9) {
    throw new RangeError('Static contact normal must be non-zero');
  }

  const restitution = Math.max(0, Math.min(1, input.restitution ?? 0));
  const friction = Math.max(0, input.friction ?? 0);
  const correctionFraction = Math.max(0, Math.min(1, input.correctionFraction ?? 0.2));
  const maxCorrectionM = Math.max(0, input.maxCorrectionM ?? 0.05);
  const penetrationSlopM = Math.max(0, input.penetrationSlopM ?? 0.002);
  const leverArmWorld = {
    x: input.pointWorld.x - body.positionWorld.x,
    y: input.pointWorld.y - body.positionWorld.y,
    z: input.pointWorld.z - body.positionWorld.z,
  };

  const angularVelocityWorld = rotateVector(
    body.orientationBodyToWorld,
    body.angularVelocityBody
  );
  const pointVelocityWorld = add(
    body.velocityWorld,
    cross(angularVelocityWorld, leverArmWorld)
  );
  const closingSpeedMps = dot(pointVelocityWorld, normal);
  let normalImpulseNs = 0;
  let tangentialImpulseNs = 0;

  if (closingSpeedMps < -1e-7) {
    const normalInverseMass = contactEffectiveInverseMass(body, leverArmWorld, normal);
    if (normalInverseMass > 1e-12) {
      normalImpulseNs = -(1 + restitution) * closingSpeedMps / normalInverseMass;
      const normalImpulse = scale(normal, normalImpulseNs);
      applyImpulseAtWorldPoint(body, normalImpulse, input.pointWorld);

      const updatedAngularVelocityWorld = rotateVector(
        body.orientationBodyToWorld,
        body.angularVelocityBody
      );
      const updatedPointVelocity = add(
        body.velocityWorld,
        cross(updatedAngularVelocityWorld, leverArmWorld)
      );
      const normalSpeedAfter = dot(updatedPointVelocity, normal);
      const tangentVelocity = subtract(
        updatedPointVelocity,
        scale(normal, normalSpeedAfter)
      );
      const tangentSpeed = magnitude(tangentVelocity);

      if (friction > 0 && tangentSpeed > 1e-7 && normalImpulseNs > 0) {
        const tangentDirection = scale(tangentVelocity, 1 / tangentSpeed);
        const tangentInverseMass = contactEffectiveInverseMass(
          body,
          leverArmWorld,
          tangentDirection
        );
        if (tangentInverseMass > 1e-12) {
          const unconstrainedTangentImpulse = -tangentSpeed / tangentInverseMass;
          tangentialImpulseNs = Math.max(
            -friction * normalImpulseNs,
            Math.min(friction * normalImpulseNs, unconstrainedTangentImpulse)
          );
          applyImpulseAtWorldPoint(
            body,
            scale(tangentDirection, tangentialImpulseNs),
            input.pointWorld
          );
        }
      }
    }
  }

  const positionalCorrectionM = Math.min(
    maxCorrectionM,
    Math.max(0, input.penetrationM - penetrationSlopM) * correctionFraction
  );
  if (positionalCorrectionM > 0) {
    body.positionWorld = add(
      body.positionWorld,
      scale(normal, positionalCorrectionM)
    );
  }

  return {
    normalImpulseNs,
    tangentialImpulseNs,
    closingSpeedMps,
    positionalCorrectionM,
    applied: normalImpulseNs > 0 || positionalCorrectionM > 0,
  };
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

