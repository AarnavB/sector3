import { addBodyForce, addBodyTorque, createForceAccumulator } from '../forceAccumulator';
import { quaternionFromAxisAngle, quaternionFromSurfaceBasis, rotateVector } from '../quaternion';
import { createRigidBodyState, integrateRigidBody } from '../rigidBody';
import { Vector3, magnitude } from '../vector3';

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(`ASSERTION FAILED: ${message}`);
}

function near(actual: number, expected: number, tolerance: number, message: string): void {
  assert(
    Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance,
    `${message}: expected ${expected}, got ${actual}`
  );
}

function worldAngularMomentum(
  q: { x: number; y: number; z: number; w: number },
  omega: Vector3,
  inertia: Vector3
): Vector3 {
  return rotateVector(q, {
    x: inertia.x * omega.x,
    y: inertia.y * omega.y,
    z: inertia.z * omega.z,
  });
}

function runRigidBodyTests(): void {
  console.log('=== Sector3 rigid-body and quaternion tests ===');

  // Local +Z (forward) rotated +90 degrees about world/body +Y points to world +X.
  const quarterTurn = quaternionFromAxisAngle({ x: 0, y: 1, z: 0 }, Math.PI / 2);
  const rotatedForward = rotateVector(quarterTurn, { x: 0, y: 0, z: 1 });
  near(rotatedForward.x, 1, 1e-10, 'Yaw quaternion rotates forward toward +X');
  near(rotatedForward.y, 0, 1e-10, 'Yaw quaternion preserves level forward');
  near(rotatedForward.z, 0, 1e-10, 'Yaw quaternion rotates forward out of +Z');

  const basisQ = quaternionFromSurfaceBasis(
    { x: 0, y: 1, z: 0 },
    { x: 0, y: 0, z: 1 }
  );
  near(basisQ.w, 1, 1e-10, 'Level track basis gives identity orientation');

  // F = m a and constant-acceleration translation.
  const linearBody = createRigidBodyState(500, { x: 600, y: 700, z: 800 });
  const linearWrench = createForceAccumulator();
  addBodyForce(linearWrench, { x: 0, y: 0, z: 1000 });
  const dt = 1 / 240;
  integrateRigidBody(linearBody, linearWrench, dt);
  near(linearBody.accelerationWorld.z, 2, 1e-12, 'Linear force-to-acceleration relation');
  near(linearBody.velocityWorld.z, 2 * dt, 1e-12, 'Linear velocity integration');
  near(linearBody.positionWorld.z, dt * dt, 1e-12, 'Constant-acceleration position update');

  // Free fall and zero-force constant velocity.
  const falling = createRigidBodyState(1, { x: 1, y: 1, z: 1 });
  const gravity = createForceAccumulator();
  addBodyForce(gravity, { x: 0, y: -9.81, z: 0 });
  integrateRigidBody(falling, gravity, 0.01);
  near(falling.velocityWorld.y, -0.0981, 1e-12, 'Free-fall velocity');
  near(falling.positionWorld.y, -0.0004905, 1e-12, 'Free-fall displacement');

  const coasting = createRigidBodyState(1000, { x: 500, y: 600, z: 700 });
  coasting.velocityWorld = { x: 3, y: 0, z: 12 };
  integrateRigidBody(coasting, createForceAccumulator(), 0.5);
  near(coasting.positionWorld.x, 1.5, 1e-12, 'Constant-velocity world X');
  near(coasting.positionWorld.z, 6, 1e-12, 'Constant-velocity world Z');

  // A point force must contribute r x F to all torque channels.
  const momentBody = createRigidBodyState(100, { x: 10, y: 20, z: 30 });
  const momentWrench = createForceAccumulator();
  addBodyForce(momentWrench, { x: 10, y: 0, z: 0 }, { x: 0, y: 0, z: 2 });
  near(momentWrench.torqueBodyNm.y, 20, 1e-12, 'Force accumulator r cross F moment');

  // Direct torque gives the expected initial angular acceleration.
  const torqueWrench = createForceAccumulator();
  addBodyTorque(torqueWrench, { x: 20, y: 0, z: 0 });
  integrateRigidBody(momentBody, torqueWrench, 0.001);
  near(momentBody.angularAccelerationBody.x, 2, 1e-12, 'Torque-to-angular-acceleration');
  near(momentBody.angularVelocityBody.x, 0.002, 1e-9, 'Angular velocity under applied torque');
  const qNorm = Math.hypot(
    momentBody.orientationBodyToWorld.x,
    momentBody.orientationBodyToWorld.y,
    momentBody.orientationBodyToWorld.z,
    momentBody.orientationBodyToWorld.w
  );
  near(qNorm, 1, 1e-12, 'Quaternion remains normalised after integration');

  // Torque-free asymmetric top: world angular momentum and kinetic energy remain bounded.
  const inertia = { x: 2.2, y: 3.1, z: 4.4 };
  const gyroBody = createRigidBodyState(1, inertia);
  gyroBody.angularVelocityBody = { x: 1.1, y: 2.0, z: 2.7 };
  const initialMomentum = worldAngularMomentum(
    gyroBody.orientationBodyToWorld,
    gyroBody.angularVelocityBody,
    inertia
  );
  const initialEnergy =
    0.5 * (
      inertia.x * gyroBody.angularVelocityBody.x ** 2 +
      inertia.y * gyroBody.angularVelocityBody.y ** 2 +
      inertia.z * gyroBody.angularVelocityBody.z ** 2
    );
  for (let i = 0; i < 2400; i++) {
    integrateRigidBody(gyroBody, createForceAccumulator(), 1 / 240);
  }
  const finalMomentum = worldAngularMomentum(
    gyroBody.orientationBodyToWorld,
    gyroBody.angularVelocityBody,
    inertia
  );
  const finalEnergy =
    0.5 * (
      inertia.x * gyroBody.angularVelocityBody.x ** 2 +
      inertia.y * gyroBody.angularVelocityBody.y ** 2 +
      inertia.z * gyroBody.angularVelocityBody.z ** 2
    );
  const momentumError = magnitude({
    x: finalMomentum.x - initialMomentum.x,
    y: finalMomentum.y - initialMomentum.y,
    z: finalMomentum.z - initialMomentum.z,
  }) / magnitude(initialMomentum);
  assert(momentumError < 0.002, `Torque-free world angular momentum drift too large: ${momentumError}`);
  assert(Math.abs(finalEnergy - initialEnergy) / initialEnergy < 0.002, 'Torque-free rotational energy drift');

  // Constant force is independent of whether one second is partitioned at 120 or 240 Hz.
  function constantForceRun(step: number, steps: number): Vector3 {
    const body = createRigidBodyState(10, { x: 10, y: 10, z: 10 });
    body.velocityWorld = { x: 1, y: 0, z: 0 };
    for (let i = 0; i < steps; i++) {
      const wrench = createForceAccumulator();
      addBodyForce(wrench, { x: 10, y: 0, z: 0 });
      integrateRigidBody(body, wrench, step);
    }
    return body.positionWorld;
  }
  const at120 = constantForceRun(1 / 120, 120);
  const at240 = constantForceRun(1 / 240, 240);
  near(at120.x, at240.x, 1e-10, 'Constant-force timestep position invariance');
  near(at120.x, 1.5, 1e-10, 'Constant-force analytical displacement');

  let rejectedInvalidDt = false;
  try {
    integrateRigidBody(createRigidBodyState(1, { x: 1, y: 1, z: 1 }), createForceAccumulator(), 0);
  } catch {
    rejectedInvalidDt = true;
  }
  assert(rejectedInvalidDt, 'Invalid timestep must be rejected');

  console.log(
    `✓ quaternion conventions, linear dynamics, gravity, r×F, torque, gyroscopic coupling, energy and timestep checks (momentum error ${(momentumError * 100).toFixed(4)}%)`
  );
  console.log('=== Rigid-body tests PASSED ===');
}

runRigidBodyTests();
