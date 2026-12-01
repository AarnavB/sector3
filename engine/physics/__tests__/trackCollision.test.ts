import { createRigidBodyState, resolveStaticContact } from '../rigidBody';
import { quaternionFromAxisAngle } from '../quaternion';
import { resolveTracksideBarrierProxyContact } from '../trackCollision';
import type { TrackQueryResult } from '../trackSpatial';

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error('ASSERTION FAILED: ' + message);
}

function near(actual: number, expected: number, tolerance: number, message: string): void {
  assert(Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance,
    message + ': expected ' + expected + ', received ' + actual);
}

function kineticEnergy(
  body: ReturnType<typeof createRigidBodyState>
): number {
  const v = body.velocityWorld;
  const w = body.angularVelocityBody;
  const i = body.inertiaBodyKgM2;
  return 0.5 * body.massKg * (v.x * v.x + v.y * v.y + v.z * v.z) +
    0.5 * (i.x * w.x * w.x + i.y * w.y * w.y + i.z * w.z * w.z);
}

function runTrackCollisionTests(): void {
  console.log('=== Sector3 rigid-body trackside collision tests ===');

  const query: TrackQueryResult = {
    sampleIndex: 0,
    segmentIndex: 0,
    point: {
      s: 0, frac: 0, x: 0, y: 0, z: 0,
      tx: 0, ty: 0, tz: 1,
      nx: -1, ny: 0, nz: 0,
      ux: 0, uy: 1, uz: 0,
      width: 8, bankingRad: 0, curvature: 0,
      kerbLeft: false, kerbRight: false,
      runoffLeft: 'grass', runoffRight: 'grass',
      targetSpeedMps: 40,
    },
    distanceAlongTrackM: 0,
    lateralOffsetM: 20,
    groundY: 0,
    surface: 'grass',
    offTrack: true,
    inPitLane: false,
    kerbBumpHeightM: 0,
  };

  const body = createRigidBodyState(
    1000,
    { x: 1200, y: 1800, z: 2200 },
    { x: -20, y: 0, z: 0 }
  );
  body.velocityWorld = { x: -8, y: 0, z: 4 };
  const beforeEnergy = kineticEnergy(body);
  const result = resolveTracksideBarrierProxyContact(body, query);
  assert(result !== null, 'barrier proxy detects overlap with its shared wall envelope');
  assert(result!.normalImpulseNs > 0, 'approaching car receives a normal impulse');
  assert(result!.tangentialImpulseNs <= 0, 'friction impulse opposes tangential motion');
  assert(body.velocityWorld.x > -8, 'normal impulse reduces velocity into the wall');
  assert(body.velocityWorld.z < 4, 'friction reduces tangential speed');
  assert(Math.hypot(
    body.angularVelocityBody.x,
    body.angularVelocityBody.y,
    body.angularVelocityBody.z
  ) > 1e-8, 'off-axis contact generates rigid-body angular response');
  assert(body.positionWorld.x > -20, 'bounded positional correction moves the body out of penetration');
  assert(kineticEnergy(body) <= beforeEnergy * 1.001, 'low-restitution frictional collision does not create kinetic energy');

  const clearBody = createRigidBodyState(
    1000,
    { x: 1200, y: 1800, z: 2200 },
    { x: -15, y: 0, z: 0 }
  );
  const clearQuery = { ...query, lateralOffsetM: 15 };
  assert(resolveTracksideBarrierProxyContact(clearBody, clearQuery) === null,
    'no contact is generated before the barrier proxy envelope is reached');

  const angledBody = createRigidBodyState(
    1000,
    { x: 1200, y: 1800, z: 2200 },
    { x: -16, y: 0, z: 0 }
  );
  angledBody.orientationBodyToWorld = quaternionFromAxisAngle(
    { x: 0, y: 1, z: 0 },
    Math.PI / 4
  );
  angledBody.velocityWorld = { x: -4, y: 0, z: 0 };
  const angledQuery = { ...query, lateralOffsetM: 16 };
  assert(resolveTracksideBarrierProxyContact(angledBody, angledQuery) !== null,
    'yawed nose/tail support is included when approaching a side barrier');

  const airborneBody = createRigidBodyState(
    1000,
    { x: 1200, y: 1800, z: 2200 },
    { x: -20, y: 2, z: 0 }
  );
  airborneBody.velocityWorld = { x: -8, y: 0, z: 0 };
  assert(resolveTracksideBarrierProxyContact(airborneBody, query) === null,
    'proxy does not collide above the configured wall top');

  // A separating body may be corrected out of geometric overlap but must not
  // receive a new impulse that accelerates it back into the obstacle.
  const separating = createRigidBodyState(
    1000,
    { x: 1200, y: 1800, z: 2200 },
    { x: -20, y: 0, z: 0 }
  );
  separating.velocityWorld = { x: 3, y: 0, z: 0 };
  const separatingResult = resolveTracksideBarrierProxyContact(separating, query);
  assert(separatingResult !== null, 'overlap is still bounded while separating');
  near(separatingResult!.normalImpulseNs, 0, 1e-10, 'separating contact receives no normal impulse');
  assert(separating.positionWorld.x > -20, 'separating overlap receives bounded positional correction');

  // Generic off-centre impulse test: a point impulse must produce angular velocity.
  const impulseBody = createRigidBodyState(500, { x: 800, y: 900, z: 1000 });
  impulseBody.velocityWorld = { x: -5, y: 0, z: 0 };
  const impulseResult = resolveStaticContact(impulseBody, {
    pointWorld: { x: 0, y: 0.8, z: 0.3 },
    normalWorld: { x: 1, y: 0, z: 0 },
    penetrationM: 0,
    restitution: 0,
    friction: 0,
  });
  assert(impulseResult.normalImpulseNs > 0, 'generic static contact applies a normal impulse');
  assert(Math.hypot(
    impulseBody.angularVelocityBody.x,
    impulseBody.angularVelocityBody.y,
    impulseBody.angularVelocityBody.z
  ) > 0, 'generic point impulse applies angular impulse r cross J');

  console.log('✓ shared barrier envelope, normal/friction impulses, angular response, energy and bounded correction');
  console.log('=== Track collision tests PASSED ===');
}

runTrackCollisionTests();
