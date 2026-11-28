import { CAR_LIST, CAR_SPECS } from '../../../data/cars';
import { TRACK_LIST, TRACK_SPECS } from '../../../data/tracks';
import { evaluateAerodynamics } from '../aero';
import { evaluatePacejkaTire } from '../pacejka';
import { FIXED_DT, VehicleDynamicsEngine } from '../vehicleDynamics';

function assert(cond: boolean, msg: string) {
  if (!cond) {
    throw new Error(`ASSERTION FAILED: ${msg}`);
  }
}

function runVerification() {
  console.log('=== Sector3 240Hz Physics & Track Verification ===');

  // 1. Verify all 29 tracks (24 modern + 4 classic + skidpad)
  assert(TRACK_LIST.length === 29, `Expected 29 tracks, found ${TRACK_LIST.length}`);
  for (const t of TRACK_LIST) {
    const pts = t.sampledPoints ?? [];
    assert(pts.length > 50, `Track ${t.id} has too few sample points (${pts.length})`);
    if (t.id !== 'skidpad') {
      const first = pts[0];
      const last = pts[pts.length - 1];
      const gap = Math.hypot(first.x - last.x, first.y - last.y, first.z - last.z);
      assert(gap < 15, `Track ${t.id} loop closure gap too large: ${gap.toFixed(2)}m`);
      for (const p of pts) {
        assert(
          Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z),
          `Track ${t.id} contains non-finite coordinate`
        );
      }
    }
  }
  console.log(`✓ Verified all ${TRACK_LIST.length} circuits (24 modern + 4 classic + skidpad)`);

  // 2. Verify Pacejka Magic Formula curves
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
    pressurePsi: 22.0,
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
    pressurePsi: 22.0,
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
    pressurePsi: 21.0,
    wearPct: 0,
    speedMps: 50,
    isRear: true,
  });
  assert(softDry.fx > 6500, `Soft dry longitudinal force too low: ${softDry.fx}`);
  assert(wetInWet.fx > softWet.fx, 'Full Wet tire must outperform Soft slick in wet weather');
  console.log(
    `✓ Pacejka Tire Model: Soft Dry Fx=${softDry.fx.toFixed(0)}N | Wet Tire in Rain Fx=${wetInWet.fx.toFixed(
      0
    )}N vs Slick Fx=${softWet.fx.toFixed(0)}N`
  );

  // 3. Verify Ground-Effect Aero & Stall/Porpoising
  const geCar = CAR_SPECS['2024_ground_effect'];
  const aeroOptimal = evaluateAerodynamics({
    spec: geCar.aero,
    setup: geCar.defaultSetup,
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
  const aeroStall = evaluateAerodynamics({
    spec: geCar.aero,
    setup: geCar.defaultSetup,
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
  assert(
    aeroOptimal.totalDownforceN > 14000,
    `2024 Ground-effect downforce at 288 kph too low: ${aeroOptimal.totalDownforceN}`
  );
  assert(aeroStall.floorBottoming && aeroStall.porpoisingForceN > 500, 'Expected floor stall & porpoising at 2.5mm RH');
  console.log(
    `✓ Aero & Venturi Floor: 288kph DF=${aeroOptimal.totalDownforceN.toFixed(
      0
    )}N | Stall Porpoising=${aeroStall.porpoisingForceN.toFixed(0)}N`
  );

  // 4. Verify all 6 Car Eras run cleanly at 240Hz (acceleration + cornering)
  const skidpad = TRACK_SPECS['skidpad'];
  for (const car of CAR_LIST) {
    const engine = new VehicleDynamicsEngine(car, skidpad, 'dry', 'skidpad');
    let snap = engine.getSnapshot();
    let timeTo100S: number | null = null;
    // 5.5 seconds full throttle acceleration (1320 steps at 240Hz)
    for (let i = 0; i < 1320; i++) {
      snap = engine.step(
        {
          throttle: 1,
          brake: 0,
          steer: 0,
          clutch: 0,
          shiftUp: false,
          shiftDown: false,
          drsToggle: false,
          ersBoost: true,
          pitLimiterToggle: false,
        },
        FIXED_DT
      );
      if (timeTo100S === null && snap.speedKph >= 100) {
        timeTo100S = snap.simTime;
      }
      assert(Number.isFinite(snap.speedKph) && Number.isFinite(snap.pos[0]), `NaN detected in ${car.id}`);
    }
    if (timeTo100S === null || timeTo100S >= 3.6) {
      throw new Error(`ASSERTION FAILED: ${car.id} 0-100 kph too slow: ${timeTo100S}s`);
    }
    assert(snap.speedKph > 185, `${car.id} 0-5.5s speed too slow: ${snap.speedKph.toFixed(1)} kph`);

    // 2 seconds steady cornering steer at high speed
    for (let i = 0; i < 480; i++) {
      snap = engine.step(
        {
          throttle: 0.85,
          brake: 0,
          steer: 0.25,
          clutch: 0,
          shiftUp: false,
          shiftDown: false,
          drsToggle: false,
          ersBoost: false,
          pitLimiterToggle: false,
        },
        FIXED_DT
      );
    }
    assert(Math.abs(snap.accelLatG) > 1.8, `${car.id} lateral G too low: ${snap.accelLatG.toFixed(2)}G`);
    console.log(
      `✓ ${car.eraLabel.padEnd(24)} | 0-100=${timeTo100S.toFixed(2)}s | 5.5s=${snap.speedKph.toFixed(
        1
      )} kph | Gear=${snap.gear} | RPM=${Math.round(snap.rpm)} | LatG=${Math.abs(snap.accelLatG).toFixed(2)}G`
    );
  }

  console.log('=== All Physics & Track Verification Checks PASSED ===');
}

runVerification();
