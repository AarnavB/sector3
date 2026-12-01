import {
  DEFAULT_UNSPRUNG_MASS_KG,
  createWheelVerticalState,
  stepWheelVerticalDynamics,
} from '../wheelDynamics';
import { createTireRelaxationState, evaluatePacejkaTire, stepTireRelaxation } from '../pacejka';
import { evaluateCornerSuspension } from '../suspension';
import { CAR_SPECS } from '../../../data/cars';

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(`ASSERTION FAILED: ${message}`);
}
function near(actual: number, expected: number, tolerance: number, message: string): void {
  assert(Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance, `${message}: expected ${expected}, got ${actual}`);
}
function runWheelSuspensionTests(): void {
  console.log('=== Sector3 tyre / suspension contact tests ===');
  const car = CAR_SPECS['2024_ground_effect'];
  const setup = car.defaultSetup;
  const frontFraction = car.chassis.weightDistFrontPct / 100;
  const totalUnsprung = 4 * DEFAULT_UNSPRUNG_MASS_KG;
  const sprungMass = car.chassis.massKg - totalUnsprung;
  const frontUnsprungMass = totalUnsprung * frontFraction * 0.5;
  const staticTireLoad = car.chassis.massKg * 9.81 * frontFraction / 2;
  const staticSuspensionLoad = sprungMass * 9.81 * frontFraction / 2;
  const wheel = createWheelVerticalState();
  const equilibrium = stepWheelVerticalDynamics(wheel, {
    dt: 1 / 240,
    suspensionForceN: staticSuspensionLoad,
    staticTireLoadN: staticTireLoad,
    unsprungMassKg: frontUnsprungMass,
  });
  near(equilibrium.normalLoadN, staticTireLoad, 1e-9, 'Static tyre contact load');
  near(equilibrium.accelerationMps2, 0, 1e-9, 'Unsprung wheel static equilibrium');
  near(wheel.displacementM, 0, 1e-9, 'Static wheel displacement');

  const bump = evaluateCornerSuspension({
    compressionM: 0.018, compressionVelMps: 0.45, oppositeCompressionM: 0,
    isFront: true, staticRideHeightMm: setup.frontRideHeightMm, setup,
  }, staticSuspensionLoad);
  assert(bump.suspensionForceN > staticSuspensionLoad, 'Bump compression must raise support force');
  const rebound = evaluateCornerSuspension({
    compressionM: -0.02, compressionVelMps: -0.4, oppositeCompressionM: 0,
    isFront: true, staticRideHeightMm: setup.frontRideHeightMm, setup,
  }, staticSuspensionLoad);
  assert(rebound.suspensionForceN < staticSuspensionLoad, 'Rebound/droop must reduce support force');
  const droop = evaluateCornerSuspension({
    compressionM: -0.08, compressionVelMps: -0.2, oppositeCompressionM: 0,
    isFront: true, staticRideHeightMm: setup.frontRideHeightMm, setup,
  }, staticSuspensionLoad);
  assert(droop.droopStopActive && Number.isFinite(droop.suspensionForceN), 'Droop stop must engage with finite force');
  const bumpStop = evaluateCornerSuspension({
    compressionM: 0.06, compressionVelMps: 0.25, oppositeCompressionM: 0,
    isFront: true, staticRideHeightMm: setup.frontRideHeightMm, setup,
  }, staticSuspensionLoad);
  assert(bumpStop.suspensionForceN > bump.suspensionForceN, 'Bump stop must progressively increase force');

  const airborne = createWheelVerticalState();
  airborne.displacementM = 0.04;
  const airborneResult = stepWheelVerticalDynamics(airborne, {
    dt: 1 / 240, suspensionForceN: staticSuspensionLoad, staticTireLoadN: staticTireLoad,
    unsprungMassKg: frontUnsprungMass,
  });
  near(airborneResult.normalLoadN, 0, 1e-9, 'Airborne tyre normal force');
  assert(!airborneResult.contact, 'Airborne wheel contact state');

  const recontact = createWheelVerticalState();
  recontact.displacementM = staticTireLoad / 240000;
  const noContact = stepWheelVerticalDynamics(recontact, {
    dt: 1 / 240, suspensionForceN: staticSuspensionLoad, staticTireLoadN: staticTireLoad,
    unsprungMassKg: frontUnsprungMass,
  });
  near(noContact.normalLoadN, 0, 1e-6, 'Zero-load contact boundary');
  recontact.displacementM -= 0.002;
  const touching = stepWheelVerticalDynamics(recontact, {
    dt: 1 / 240, suspensionForceN: staticSuspensionLoad, staticTireLoadN: staticTireLoad,
    unsprungMassKg: frontUnsprungMass,
  });
  assert(touching.normalLoadN > 0 && touching.normalLoadN < staticTireLoad, 'Recontact force must ramp from zero');

  const longRun = createWheelVerticalState();
  for (let i = 0; i < 24000; i++) {
    const roadInput = 0.012 * Math.sin(i * 0.017);
    const suspension = evaluateCornerSuspension({
      // A raised road moves the chassis down relative to the road plane.
      compressionM: roadInput + longRun.displacementM, compressionVelMps: 0,
      oppositeCompressionM: -roadInput, isFront: true,
      staticRideHeightMm: setup.frontRideHeightMm, setup,
    }, staticSuspensionLoad);
    stepWheelVerticalDynamics(longRun, {
      dt: 1 / 240, suspensionForceN: suspension.suspensionForceN,
      staticTireLoadN: staticTireLoad, unsprungMassKg: frontUnsprungMass,
    });
    assert([longRun.displacementM, longRun.velocityMps, longRun.normalLoadN].every(Number.isFinite), 'Long-run wheel state finite');
  }

  const tire = evaluatePacejkaTire({
    compound: 'soft', weather: 'dry', surface: 'asphalt', normalLoadN: 4200,
    slipRatio: 0.35, slipAngleRad: 0.35, camberRad: -0.05,
    surfaceTempC: 96, coreTempC: 96, pressurePsi: 22, wearPct: 0, speedMps: 42, isRear: true,
  });
  assert(Math.hypot(tire.fx, tire.fy) <= tire.effectiveMu * 4200 + 1e-6, 'Combined slip must remain within mu*Fz');

  const relax = createTireRelaxationState();
  const first = stepTireRelaxation(relax, 0, 0, 30, 1 / 240);
  near(first.slipRatio, 0, 1e-12, 'Relaxation initial state');
  const transient = stepTireRelaxation(relax, 0.3, 0.2, 30, 1 / 240);
  assert(transient.slipRatio > 0 && transient.slipRatio < 0.3, 'Longitudinal relaxation must be transient');
  assert(transient.slipAngleRad > 0 && transient.slipAngleRad < 0.2, 'Lateral relaxation must be transient');
  let previous = transient.slipRatio;
  for (let i = 0; i < 120; i++) {
    const next = stepTireRelaxation(relax, 0.3, 0.2, 30, 1 / 240);
    assert(next.slipRatio >= previous && next.slipRatio <= 0.3, 'Relaxation must converge monotonically');
    previous = next.slipRatio;
  }
  near(previous, 0.3, 1e-4, 'Relaxation steady state');
  console.log('✓ wheel equilibrium, bump/rebound, mechanical stops, air/recontact, long-run, combined-slip and relaxation');
  console.log('=== Tyre / suspension tests PASSED ===');
}
runWheelSuspensionTests();
