import { evaluatePacejkaTire, type TireEvalInput } from '../pacejka';

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error('ASSERTION FAILED: ' + message);
}

function near(actual: number, expected: number, tolerance: number, message: string): void {
  assert(Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance,
    message + ': expected ' + expected + ', received ' + actual);
}

function baseInput(): TireEvalInput {
  return {
    compound: 'soft',
    weather: 'dry',
    surface: 'asphalt',
    normalLoadN: 4200,
    slipRatio: 0.13,
    slipAngleRad: 0.11,
    camberRad: 0,
    surfaceTempC: 100,
    coreTempC: 100,
    pressurePsi: 22,
    wearPct: 4,
    speedMps: 42,
    isRear: false,
  };
}

function runPacejkaSurfaceTests(): void {
  console.log('=== Sector3 calibrated surface / tyre interaction tests ===');

  const baseline = evaluatePacejkaTire(baseInput());
  const capped = evaluatePacejkaTire({
    ...baseInput(),
    surfaceFrictionCoefficient: 0.68,
  });
  assert(baseline.effectiveMu > 0.68, 'test slick baseline has grip above the lower material limit');
  near(capped.effectiveMu, 0.68, 1e-9,
    'calibrated surface friction caps combined-slip tyre peak mu');
  assert(Math.hypot(capped.fx, capped.fy) <= 0.68 * 4200 + 1e-6,
    'calibrated surface mu caps the resultant combined-slip force');

  const lowGrip = evaluatePacejkaTire({
    ...baseInput(),
    surfaceFrictionCoefficient: 0.01,
  });
  near(lowGrip.effectiveMu, 0.01, 1e-9,
    'very low calibrated material friction is not raised by a legacy minimum mu floor');

  const zeroGrip = evaluatePacejkaTire({
    ...baseInput(),
    surfaceFrictionCoefficient: 0,
  });
  near(zeroGrip.effectiveMu, 0, 0,
    'zero-friction calibrated material cannot generate tyre force');

  const wetMaterial = evaluatePacejkaTire({
    ...baseInput(),
    weather: 'wet',
    surfaceFrictionCoefficient: 0.68 * 0.55,
  });
  assert(wetMaterial.effectiveMu <= 0.68 * 0.55 + 1e-9,
    'wet-calibrated material grip cap is respected in wet conditions');

  const defaultRolling = evaluatePacejkaTire(baseInput());
  const higherResistance = evaluatePacejkaTire({
    ...baseInput(),
    surfaceRollingResistanceCoefficient: 0.025,
  });
  assert(higherResistance.rollingDragN > defaultRolling.rollingDragN,
    'calibrated surface rolling resistance increases rolling drag');

  const zeroLoad = evaluatePacejkaTire({
    ...baseInput(),
    normalLoadN: 0,
    surfaceFrictionCoefficient: 0.1,
  });
  near(zeroLoad.effectiveMu, 0, 0, 'airborne tyre produces no force or effective friction');

  console.log('✓ material friction cap, wet coefficient, rolling resistance and zero-load behaviour');
  console.log('=== Pacejka surface tests PASSED ===');
}

runPacejkaSurfaceTests();
