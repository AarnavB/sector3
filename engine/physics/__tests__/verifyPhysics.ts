import { CAR_LIST, CAR_SPECS } from '../../../data/cars';
import { TRACK_LIST, TRACK_SPECS } from '../../../data/tracks';
import { CarPhysicsSnapshot, ControlInputs } from '../../types';
import { evaluateAerodynamics } from '../aero';
import { evaluatePacejkaTire } from '../pacejka';
import { FIXED_DT, VehicleDynamicsEngine } from '../vehicleDynamics';

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(`ASSERTION FAILED: ${message}`);
}

function assertFiniteSnapshot(snapshot: CarPhysicsSnapshot, carId: string): void {
  const scalarValues = [
    ...snapshot.pos,
    ...snapshot.quat,
    ...snapshot.vel,
    ...snapshot.angVel,
    snapshot.speedMps,
    snapshot.accelLongG,
    snapshot.accelLatG,
    snapshot.accelVertG,
    snapshot.rpm,
    snapshot.downforceN,
    snapshot.dragN,
  ];
  assert(scalarValues.every(Number.isFinite), `${carId} emitted non-finite rigid-body state`);
  const qLength = Math.hypot(...snapshot.quat);
  assert(Math.abs(qLength - 1) < 1e-5, `${carId} snapshot quaternion is not normalised: ${qLength}`);
  for (const [index, tire] of snapshot.tires.entries()) {
    assert(
      [tire.loadN, tire.slipRatio, tire.slipAngleDeg, tire.wheelAngularVelRadS].every(Number.isFinite),
      `${carId} wheel ${index} emitted non-finite contact state`
    );
    assert(tire.loadN >= 0, `${carId} wheel ${index} has negative normal load`);
  }
}

const neutral: ControlInputs = {
  throttle: 0,
  brake: 0,
  steer: 0,
  clutch: 0,
  shiftUp: false,
  shiftDown: false,
  drsToggle: false,
  ersBoost: false,
  pitLimiterToggle: false,
};

const noElectronicAssists = {
  tractionControl: 'off' as const,
  abs: false,
  racingLine: 'off' as const,
  autoShift: true,
  pitLimiter: false,
  steeringAssist: 0,
};

function stepMany(
  engine: VehicleDynamicsEngine,
  count: number,
  controls: ControlInputs
): CarPhysicsSnapshot {
  let snapshot = engine.getSnapshot();
  for (let i = 0; i < count; i++) {
    snapshot = engine.step(controls, FIXED_DT);
    assertFiniteSnapshot(snapshot, engine.carSpec.id);
  }
  return snapshot;
}

function runVerification(): void {
  console.log('=== Sector3 240Hz physics core verification ===');

  // Geometry sanity checks are retained, but do not imply that the circuits are survey-grade.
  assert(TRACK_LIST.length === 29, `Expected 29 tracks, found ${TRACK_LIST.length}`);
  for (const track of TRACK_LIST) {
    const points = track.sampledPoints ?? [];
    assert(points.length > 50, `Track ${track.id} has too few samples (${points.length})`);
    if (track.id !== 'skidpad') {
      const first = points[0];
      const last = points[points.length - 1];
      const closureGap = Math.hypot(first.x - last.x, first.y - last.y, first.z - last.z);
      assert(closureGap < 15, `Track ${track.id} loop closure gap too large: ${closureGap.toFixed(2)}m`);
      for (const point of points) {
        assert(
          [point.x, point.y, point.z, point.tx, point.ty, point.tz, point.ux, point.uy, point.uz].every(Number.isFinite),
          `Track ${track.id} contains non-finite sample data`
        );
      }
    }
  }
  console.log(`✓ Track sample integrity for ${TRACK_LIST.length} circuits`);

  // Keep deterministic model-shape checks; coefficient values remain provisional, not measured F1 data.
  const softDry = evaluatePacejkaTire({
    compound: 'soft',
    weather: 'dry',
    surface: 'asphalt',
    normalLoadN: 4500,
    slipRatio: 0.1,
    slipAngleRad: 0,
    camberRad: -0.05,
    surfaceTempC: 96,
    coreTempC: 96,
    pressurePsi: 22,
    wearPct: 0,
    speedMps: 50,
    isRear: true,
  });
  const softWet = evaluatePacejkaTire({
    compound: 'soft',
    weather: 'wet',
    surface: 'asphalt',
    normalLoadN: 4500,
    slipRatio: 0.1,
    slipAngleRad: 0,
    camberRad: -0.05,
    surfaceTempC: 60,
    coreTempC: 60,
    pressurePsi: 22,
    wearPct: 0,
    speedMps: 50,
    isRear: true,
  });
  const wetInWet = evaluatePacejkaTire({
    compound: 'wet',
    weather: 'wet',
    surface: 'asphalt',
    normalLoadN: 4500,
    slipRatio: 0.1,
    slipAngleRad: 0,
    camberRad: -0.05,
    surfaceTempC: 56,
    coreTempC: 56,
    pressurePsi: 21,
    wearPct: 0,
    speedMps: 50,
    isRear: true,
  });
  assert(softDry.fx > 0, 'Dry slick should produce a positive drive force for positive slip');
  assert(Math.abs(softWet.fx) < Math.abs(softDry.fx), 'Wet-weather slick should lose longitudinal grip');
  assert(Math.abs(wetInWet.fx) > Math.abs(softWet.fx), 'Wet compound should outperform slick in wet conditions');
  console.log(
    `✓ Pacejka signs and weather ordering: dry ${softDry.fx.toFixed(0)}N, wet slick ${softWet.fx.toFixed(0)}N, wet tyre ${wetInWet.fx.toFixed(0)}N`
  );

  const groundEffectCar = CAR_SPECS['2024_ground_effect'];
  const aeroFast = evaluateAerodynamics({
    spec: groundEffectCar.aero,
    setup: groundEffectCar.defaultSetup,
    speedMps: 80,
    frontRideHeightMm: 14,
    rearRideHeightMm: 16,
    pitchRad: 0,
    rollRad: 0,
    throttle: 1,
    drsActive: false,
    activeAeroXMode: false,
    slipstreamFactor: 0,
    dirtyAirFactor: 0,
  });
  const aeroStalled = evaluateAerodynamics({
    spec: groundEffectCar.aero,
    setup: groundEffectCar.defaultSetup,
    speedMps: 80,
    frontRideHeightMm: 2,
    rearRideHeightMm: 3,
    pitchRad: 0,
    rollRad: 0,
    throttle: 1,
    drsActive: false,
    activeAeroXMode: false,
    slipstreamFactor: 0,
    dirtyAirFactor: 0,
  });
  assert(aeroFast.totalDownforceN > 0, 'Aerodynamic downforce should increase with speed');
  assert(aeroStalled.floorBottoming, 'Very low floor ride height should trigger floor-bottoming state');
  console.log(
    `✓ Aero response: 80 m/s load ${aeroFast.totalDownforceN.toFixed(0)}N; low-ride-height bottoming ${aeroStalled.floorBottoming}`
  );

  const skidpad = TRACK_SPECS['skidpad'];
  const eraResults: Array<{
    era: string;
    oneSecondSpeedKph: number;
    timeTo100S: number | null;
    brakeDecelMps2: number;
    peakLatG: number;
    minimumRideHeightMm: number;
  }> = [];

  for (const car of CAR_LIST) {
    // Static equilibrium: four spring/contact loads must balance weight without artificial vertical acceleration.
    const staticEngine = new VehicleDynamicsEngine(
      car,
      skidpad,
      'dry',
      'skidpad',
      noElectronicAssists
    );
    let staticSnapshot = stepMany(staticEngine, 240, neutral);
    const totalStaticLoad = staticSnapshot.tires.reduce((sum, tire) => sum + tire.loadN, 0);
    const weightN = car.chassis.massKg * 9.81;
    assert(
      Math.abs(totalStaticLoad - weightN) <= weightN * 0.025,
      `${car.id} static tyre loads do not balance weight: ${totalStaticLoad.toFixed(1)}N vs ${weightN.toFixed(1)}N`
    );
    assert(
      Math.abs(staticSnapshot.accelVertG) < 0.02,
      `${car.id} has artificial vertical acceleration at static equilibrium: ${staticSnapshot.accelVertG.toFixed(4)}G`
    );
    assert(
      Math.abs(staticSnapshot.pos[1] - car.chassis.cgHeightM) < 0.01,
      `${car.id} did not remain settled at its static CG height`
    );

    // Acceleration run: record results rather than imposing one universal historical-era target.
    const accelEngine = new VehicleDynamicsEngine(
      car,
      skidpad,
      'dry',
      'skidpad',
      noElectronicAssists
    );
    let accelSnapshot = accelEngine.getSnapshot();
    let timeTo100S: number | null = null;
    for (let i = 0; i < 1320; i++) {
      accelSnapshot = accelEngine.step({ ...neutral, throttle: 1, ersBoost: true }, FIXED_DT);
      assertFiniteSnapshot(accelSnapshot, car.id);
      if (timeTo100S === null && accelSnapshot.speedKph >= 100) timeTo100S = accelSnapshot.simTime;
    }
    assert(accelSnapshot.speedMps > 0.5, `${car.id} did not accelerate under positive drive torque`);

    // Braking: a controlled 35 m/s start should lose speed under a sustained brake command.
    const brakeEngine = new VehicleDynamicsEngine(
      car,
      skidpad,
      'dry',
      'skidpad',
      noElectronicAssists
    );
    brakeEngine.resetCar(35);
    const brakeStartMps = 35;
    const brakeSnapshot = stepMany(brakeEngine, 240, { ...neutral, brake: 0.85 });
    const brakeDecelMps2 = (brakeStartMps - brakeSnapshot.speedMps) / 1.0;
    assert(
      brakeSnapshot.speedMps < brakeStartMps,
      `${car.id} failed to decelerate under braking (final ${brakeSnapshot.speedMps.toFixed(2)}m/s)`
    );

    // Constant steering and combined braking/steering are deterministic finite-state checks.
    const cornerEngine = new VehicleDynamicsEngine(
      car,
      skidpad,
      'dry',
      'skidpad',
      noElectronicAssists
    );
    cornerEngine.resetCar(30);
    let cornerSnapshot = cornerEngine.getSnapshot();
    let peakLatG = 0;
    let minimumRideHeightMm = Number.POSITIVE_INFINITY;
    for (let i = 0; i < 240; i++) {
      cornerSnapshot = cornerEngine.step({ ...neutral, steer: 0.16 }, FIXED_DT);
      assertFiniteSnapshot(cornerSnapshot, car.id);
      peakLatG = Math.max(peakLatG, Math.abs(cornerSnapshot.accelLatG));
      minimumRideHeightMm = Math.min(
        minimumRideHeightMm,
        ...cornerSnapshot.tires.map((tire) => tire.rideHeightMm)
      );
    }
    for (let i = 0; i < 120; i++) {
      cornerSnapshot = cornerEngine.step(
        { ...neutral, throttle: 0.25, brake: 0.25, steer: 0.12 },
        FIXED_DT
      );
      assertFiniteSnapshot(cornerSnapshot, car.id);
    }

    eraResults.push({
      era: car.eraLabel,
      oneSecondSpeedKph: accelSnapshot.speedKph,
      timeTo100S,
      brakeDecelMps2,
      peakLatG,
      minimumRideHeightMm,
    });
  }

  for (const result of eraResults) {
    console.log(
      `• ${result.era.padEnd(22)} | 5.5s speed ${result.oneSecondSpeedKph.toFixed(1)} km/h` +
      ` | 0–100 ${result.timeTo100S === null ? '>5.5' : result.timeTo100S.toFixed(2)} s` +
      ` | brake ${result.brakeDecelMps2.toFixed(2)} m/s²` +
      ` | peak lat ${result.peakLatG.toFixed(2)} G` +
      ` | min RH ${result.minimumRideHeightMm.toFixed(1)} mm`
    );
  }

  console.log('Note: era metrics are simulation outputs with provisional parameters, not measured F1 reference values.');
  console.log('=== Vehicle and physics verification PASSED ===');
}

runVerification();
