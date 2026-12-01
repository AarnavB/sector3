import { CAR_SPECS } from '../../../data/cars';
import { TRACK_SPECS } from '../../../data/tracks';
import { AeroEvalInput, evaluateAerodynamics } from '../aero';
import { interpolateAeroRideHeightMap, validateAeroRideHeightMap } from '../aeroMaps';
import { evaluateWakeInfluence } from '../aeroWake';
import { FIXED_DT, VehicleDynamicsEngine } from '../vehicleDynamics';
import { ControlInputs } from '../../types';

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(`ASSERTION FAILED: ${message}`);
}

function near(actual: number, expected: number, tolerance: number, message: string): void {
  assert(Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance,
    `${message}: expected ${expected}, got ${actual}`);
}

const car = CAR_SPECS['2024_ground_effect'];
const setup = car.defaultSetup;

function aeroInput(overrides: Partial<AeroEvalInput> = {}, spec = car.aero): AeroEvalInput {
  return {
    spec,
    setup,
    relativeAirVelocityBodyMps: { x: 0, y: 0, z: 80 },
    airDensityKgM3: 1.225,
    frontRideHeightMm: 14,
    rearRideHeightMm: 16,
    pitchRad: 0,
    rollRad: 0,
    throttle: 0.5,
    drsActive: false,
    activeAeroXMode: false,
    ...overrides,
  };
}

function sumLoads(snapshot: ReturnType<VehicleDynamicsEngine['getSnapshot']>): number {
  return snapshot.tires.reduce((sum, tire) => sum + tire.loadN, 0);
}

function runAerodynamicsTests(): void {
  console.log('=== Sector3 aerodynamic system tests ===');

  // Zero relative airflow must produce no speed-dependent force.
  const still = evaluateAerodynamics(aeroInput({
    relativeAirVelocityBodyMps: { x: 0, y: 0, z: 0 },
  }));
  near(still.dynamicPressurePa, 0, 1e-12, 'Zero-flow dynamic pressure');
  near(still.totalDownforceN, 0, 1e-12, 'Zero-flow downforce');
  near(still.dragN, 0, 1e-12, 'Zero-flow drag');
  near(still.sideForceN, 0, 1e-12, 'Zero-flow sideforce');
  near(still.porpoisingForceN, 0, 0, 'No artificial porpoising impulse');

  // Dynamic pressure scales with rho*V²; coefficients and ride heights are held fixed.
  const base = evaluateAerodynamics(aeroInput());
  near(base.sideForceN, 0, 1e-12, 'Symmetric zero-yaw setup sideforce');
  near(base.yawMomentNm, 0, 1e-8, 'Symmetric zero-yaw setup yaw moment');
  const doubleSpeed = evaluateAerodynamics(aeroInput({
    relativeAirVelocityBodyMps: { x: 0, y: 0, z: 160 },
  }));
  const halfDensity = evaluateAerodynamics(aeroInput({ airDensityKgM3: 0.6125 }));
  near(doubleSpeed.totalDownforceN / base.totalDownforceN, 4, 1e-10, 'Downforce speed-squared scaling');
  near(doubleSpeed.dragN / base.dragN, 4, 1e-10, 'Drag speed-squared scaling');
  near(base.totalDownforceN / halfDensity.totalDownforceN, 2, 1e-10, 'Downforce density scaling');
  near(base.dynamicPressurePa, 0.5 * 1.225 * 80 * 80, 1e-9, 'Dynamic pressure SI calculation');
  assert(base.dragForceBodyN[2] < 0, 'Drag must oppose positive forward relative airflow');
  assert(base.downforceFrontN > 0 && base.downforceRearN > 0, 'Both axles must receive aerodynamic load');

  // Crosswind/yaw produces a signed lateral force and drag follows the full airflow vector.
  const crosswind = evaluateAerodynamics(aeroInput({
    relativeAirVelocityBodyMps: { x: 12, y: 0, z: 70 },
  }));
  assert(crosswind.sideForceN < 0, 'Sideforce must oppose positive lateral relative airflow');
  assert(crosswind.dragForceBodyN[0] < 0 && crosswind.dragForceBodyN[2] < 0,
    'Drag vector must oppose both longitudinal and lateral relative airflow');
  const passiveWork = crosswind.dragForceBodyN[0] * 12 +
    crosswind.dragForceBodyN[1] * 0 +
    crosswind.dragForceBodyN[2] * 70 +
    crosswind.sideForceN * 12;
  assert(passiveWork <= 0, 'Passive drag/sideforce must not add energy relative to the air');

  // Front/rear setup changes must affect their respective axle contributions.
  const moreFrontWing = evaluateAerodynamics(aeroInput({
    setup: { ...setup, frontWingAngle: setup.frontWingAngle + 6 },
  }));
  const moreRearWing = evaluateAerodynamics(aeroInput({
    setup: { ...setup, rearWingAngle: setup.rearWingAngle + 6 },
  }));
  assert(moreFrontWing.frontWingDownforceN > base.frontWingDownforceN,
    'Front-wing setup must change front-wing load');
  assert(moreRearWing.rearWingDownforceN > base.rearWingDownforceN,
    'Rear-wing setup must change rear-wing load');
  assert(moreRearWing.dragN > base.dragN, 'Increasing rear-wing angle must increase drag');
  const stallBefore = evaluateAerodynamics(aeroInput({
    setup: { ...setup, frontWingAngle: 41.9 },
  }));
  const stallAfter = evaluateAerodynamics(aeroInput({
    setup: { ...setup, frontWingAngle: 42.1 },
  }));
  assert(Math.abs(stallAfter.frontWingDownforceN - stallBefore.frontWingDownforceN) /
    Math.max(1, stallBefore.frontWingDownforceN) < 0.02,
    'Wing post-stall regularisation must remain continuous across its transition');

  const splitSpec = {
    ...car.aero,
    baseDragAreaCdA: 2.4,
    dragAreas: { exposedWheelsCdA: 0.4, coolingCdA: 0.2 },
  };
  const splitDrag = evaluateAerodynamics(aeroInput({}, splitSpec));
  near(
    splitDrag.bodyDragN + splitDrag.exposedWheelDragN + splitDrag.coolingDragN,
    splitDrag.dynamicPressurePa * 2.4,
    1e-8,
    'Legacy installation CdA must be conserved when wheel/cooling components are split out'
  );

  // Moving the front-wing centre of pressure must move the corresponding pitch moment.
  const cpNear = evaluateAerodynamics(aeroInput({
    spec: { ...car.aero, centersOfPressure: { frontWingBodyM: [0, 0.2, 1.0] } },
  }));
  const cpFar = evaluateAerodynamics(aeroInput({
    spec: { ...car.aero, centersOfPressure: { frontWingBodyM: [0, 0.2, 1.8] } },
  }));
  assert(cpFar.pitchMomentNm > cpNear.pitchMomentNm,
    'Moving the front-wing force point forward must change the pitch moment with the configured sign');

  // Smooth analytical floor curve: ride height changes performance continuously.
  const lower = evaluateAerodynamics(aeroInput({ frontRideHeightMm: 5.9, rearRideHeightMm: 5.9 }));
  const higher = evaluateAerodynamics(aeroInput({ frontRideHeightMm: 6.1, rearRideHeightMm: 6.1 }));
  assert(Math.abs(lower.totalDownforceN - higher.totalDownforceN) / base.totalDownforceN < 0.03,
    'Floor response must remain smooth around the low-clearance transition');
  const raisedFloor = evaluateAerodynamics(aeroInput({ frontRideHeightMm: 36, rearRideHeightMm: 42 }));
  assert(raisedFloor.totalDownforceN < base.totalDownforceN,
    'Raising front and rear ride height must reduce the provisional ground-effect load');

  // Map interpolation is bilinear, bounded, and validates malformed grids.
  const map = {
    frontRideHeightMm: [10, 20],
    rearRideHeightMm: [10, 30],
    frontDownforceAreaM2: [[1, 2], [3, 4]],
    rearDownforceAreaM2: [[2, 3], [4, 5]],
  };
  assert(validateAeroRideHeightMap(map), 'Valid 2D ride-height map should validate');
  const mapped = interpolateAeroRideHeightMap(map, 15, 20);
  assert(mapped !== null, 'Valid ride-height map should interpolate');
  near(mapped!.frontDownforceAreaM2, 2.5, 1e-12, 'Bilinear front floor map interpolation');
  near(mapped!.rearDownforceAreaM2, 3.5, 1e-12, 'Bilinear rear floor map interpolation');
  const lowerLowerEdge = interpolateAeroRideHeightMap(map, -100, -100);
  near(lowerLowerEdge!.frontDownforceAreaM2, 1, 1e-12, 'Lower/lower map edge clamps without extrapolation');
  const lowerUpperEdge = interpolateAeroRideHeightMap(map, -100, 500);
  near(lowerUpperEdge!.frontDownforceAreaM2, 2, 1e-12, 'Lower front and upper rear map edges clamp independently');
  const upperLowerEdge = interpolateAeroRideHeightMap(map, 500, -100);
  near(upperLowerEdge!.frontDownforceAreaM2, 3, 1e-12, 'Upper front and lower rear map edges clamp independently');
  const upperUpperEdge = interpolateAeroRideHeightMap(map, 500, 500);
  near(upperUpperEdge!.frontDownforceAreaM2, 4, 1e-12, 'Upper/upper map edge clamps without extrapolation');
  assert(!validateAeroRideHeightMap({
    ...map,
    frontDownforceAreaM2: [[1], [2]],
  }), 'Malformed map dimensions must fail validation');
  assert(!validateAeroRideHeightMap({
    ...map,
    frontDownforceAreaM2: [[26, 1], [1, 1]],
  }), 'Out-of-range effective coefficient area must fail map validation');
  const mapSpec = {
    ...car.aero,
    groundEffect: { ...car.aero.groundEffect, rideHeightMap: map },
  };
  const mappedAero = evaluateAerodynamics(aeroInput({
    frontRideHeightMm: 15,
    rearRideHeightMm: 20,
  }, mapSpec));
  near(mappedAero.floorFrontDownforceN / mappedAero.dynamicPressurePa, 2.5, 1e-10,
    'Evaluator uses configured interpolated front floor map');
  near(mappedAero.floorRearDownforceN / mappedAero.dynamicPressurePa, 3.5, 1e-10,
    'Evaluator uses configured interpolated rear floor map');

  // DRS and active aero are gated by the configured era and use a continuous blend value.
  const drsNormal = evaluateAerodynamics(aeroInput({ drsDeployment: 0 }, car.aero));
  const drsOpen = evaluateAerodynamics(aeroInput({
    drsActive: true,
    drsDeployment: 1,
  }, car.aero));
  assert(drsOpen.rearWingDownforceN < drsNormal.rearWingDownforceN,
    'DRS must reduce rear-wing load on eligible cars');
  assert(drsOpen.dragN < drsNormal.dragN, 'DRS must reduce drag on eligible cars');
  const drsHalf = evaluateAerodynamics(aeroInput({
    drsActive: true,
    drsDeployment: 0.5,
  }, car.aero));
  assert(drsHalf.dragN < drsNormal.dragN && drsHalf.dragN > drsOpen.dragN,
    'Intermediate DRS deployment must produce an intermediate drag force');
  const noDrsSpec = { ...CAR_SPECS['1993_v12'].aero, activeAeroMode: 'none' as const };
  const noDrsInput = aeroInput({ drsActive: true, drsDeployment: 1 }, noDrsSpec);
  const noDrs = evaluateAerodynamics(noDrsInput);
  const noDrsBaseline = evaluateAerodynamics(aeroInput({}, noDrsSpec));
  near(noDrs.dragN, noDrsBaseline.dragN, 1e-10, 'Ineligible era ignores DRS state');
  near(noDrs.totalDownforceN, noDrsBaseline.totalDownforceN, 1e-10, 'Ineligible era ignores DRS load change');

  const xModeSpec = CAR_SPECS['2026_spec'].aero;
  const xModeNormal = evaluateAerodynamics(aeroInput({}, xModeSpec));
  const xModeOpen = evaluateAerodynamics(aeroInput({
    activeAeroXMode: true,
    activeAeroDeployment: 1,
  }, xModeSpec));
  assert(xModeOpen.dragN < xModeNormal.dragN, 'Configured X-mode must reduce drag');
  assert(xModeOpen.totalDownforceN < xModeNormal.totalDownforceN,
    'Configured X-mode must reduce load consistently with its configured state');

  // Wake geometry varies continuously with gap, lateral offset, and heading.
  const nearWake = evaluateWakeInfluence({
    longitudinalGapM: 12, lateralOffsetM: 0, headingAlignment: 1,
  });
  const farWake = evaluateWakeInfluence({
    longitudinalGapM: 90, lateralOffsetM: 0, headingAlignment: 1,
  });
  const offsetWake = evaluateWakeInfluence({
    longitudinalGapM: 12, lateralOffsetM: 8, headingAlignment: 1,
  });
  const misalignedWake = evaluateWakeInfluence({
    longitudinalGapM: 12, lateralOffsetM: 0, headingAlignment: 0,
  });
  assert(nearWake.intensity > farWake.intensity, 'Wake must recover with longitudinal distance');
  assert(nearWake.intensity > offsetWake.intensity, 'Wake must weaken outside the wake core');
  near(misalignedWake.intensity, 0, 1e-12, 'Opposing heading must not receive a forward wake');
  assert(nearWake.frontLoadLoss > nearWake.rearLoadLoss,
    'Wake approximation must distinguish front and rear load loss');
  const cleanAir = evaluateAerodynamics(aeroInput());
  const dirtyAir = evaluateAerodynamics(aeroInput({
    wake: nearWake,
  }));
  assert(dirtyAir.downforceFrontN < cleanAir.downforceFrontN,
    'Wake must reduce front aerodynamic load');
  assert(dirtyAir.downforceRearN < cleanAir.downforceRearN,
    'Wake must reduce rear aerodynamic load');
  assert(dirtyAir.dragN < cleanAir.dragN, 'Wake must produce a bounded slipstream drag reduction');

  // The engine routes air density/wind through the worker-facing environment API,
  // then aero load reaches tyre contact through the chassis/suspension path.
  const neutral: ControlInputs = {
    throttle: 0, brake: 0, steer: 0, clutch: 0,
    shiftUp: false, shiftDown: false, drsToggle: false,
    ersBoost: false, pitLimiterToggle: false,
  };
  const noAssists = {
    tractionControl: 'off' as const,
    abs: false,
    racingLine: 'off' as const,
    autoShift: true,
    pitLimiter: false,
    steeringAssist: 0,
  };
  const engine = new VehicleDynamicsEngine(
    car, TRACK_SPECS['skidpad'], 'dry', 'skidpad', noAssists
  );
  engine.setAeroEnvironment({
    airDensityKgM3: 1.225,
    windVelocityWorldMps: [0, 0, -10],
  });
  engine.resetCar(60);
  let first = engine.step(neutral, FIXED_DT);
  const firstLoad = sumLoads(first);
  for (let i = 0; i < 239; i++) first = engine.step(neutral, FIXED_DT);
  assert(first.aero.relativeAirSpeedMps > first.speedMps,
    'Headwind must increase relative airspeed over ground speed');
  assert(first.aero.totalDownforceN > 0, 'Engine snapshot must expose actual aerodynamic load');
  assert(sumLoads(first) > firstLoad,
    'Aerodynamic chassis load must feed through suspension into tyre normal loads');
  assert(Number.isFinite(first.aero.pitchMomentNm) &&
    Number.isFinite(first.aero.rollMomentNm) &&
    Number.isFinite(first.aero.yawMomentNm),
    'Snapshot aerodynamic moments must remain finite');

  // A no-wake evaluator run is deterministic for identical fixed-step inputs.
  const sanitized = evaluateAerodynamics(aeroInput({
    relativeAirVelocityBodyMps: { x: Number.NaN, y: Number.POSITIVE_INFINITY, z: 90 },
    airDensityKgM3: Number.NaN,
    frontRideHeightMm: Number.NaN,
    rearRideHeightMm: Number.NaN,
    frontRideHeightLeftMm: Number.NaN,
    rearRideHeightRightMm: Number.NaN,
    setup: { ...setup, frontWingAngle: Number.NaN },
  }));
  const extremeSpeed = evaluateAerodynamics(aeroInput({
    relativeAirVelocityBodyMps: {
      x: Number.MAX_VALUE,
      y: Number.MAX_VALUE,
      z: Number.MAX_VALUE,
    },
  }));
  assert(Number.isFinite(extremeSpeed.dynamicPressurePa) &&
    Number.isFinite(extremeSpeed.totalDownforceN) &&
    extremeSpeed.relativeAirSpeedMps <= 250,
    'Unrepresentable relative-air magnitude must remain bounded and finite');

  assert([
    sanitized.dynamicPressurePa,
    sanitized.totalDownforceN,
    sanitized.dragN,
    sanitized.aeroBalanceFrontPct,
    sanitized.pitchMomentNm,
    sanitized.rollMomentNm,
    sanitized.yawMomentNm,
  ].every(Number.isFinite), 'Non-finite setup/environment input must be safely bounded');

  const repeatedA = evaluateAerodynamics(aeroInput());
  const repeatedB = evaluateAerodynamics(aeroInput());
  near(repeatedA.dragN, repeatedB.dragN, 0, 'Deterministic aerodynamic output');
  near(repeatedA.totalDownforceN, repeatedB.totalDownforceN, 0, 'Deterministic aerodynamic load');

  console.log(
    `✓ qV²/density, component balance, CP moments, floor maps, wind, wake, DRS/X-mode, passivity and suspension coupling`
  );
  console.log('=== Aerodynamic tests PASSED ===');
}

runAerodynamicsTests();
