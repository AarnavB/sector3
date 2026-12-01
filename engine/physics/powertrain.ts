import { CarSetup, PowertrainSpec } from '../types';

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Evaluates ICE torque from the spec's RPM-torque lookup table.
 */
export function sampleIceTorqueNm(spec: PowertrainSpec, rpm: number): number {
  const curve = spec.torqueCurve;
  if (curve.length === 0) return 0;
  if (rpm <= curve[0][0]) return curve[0][1];
  if (rpm >= curve[curve.length - 1][0]) {
    // Rev limiter soft drop above maxRpm
    if (rpm > spec.maxRpm) {
      const over = clamp((rpm - spec.maxRpm) / 400, 0, 1);
      return curve[curve.length - 1][1] * (1 - over);
    }
    return curve[curve.length - 1][1];
  }
  for (let i = 0; i < curve.length - 1; i++) {
    const [r0, t0] = curve[i];
    const [r1, t1] = curve[i + 1];
    if (rpm >= r0 && rpm <= r1) {
      const f = (rpm - r0) / Math.max(1, r1 - r0);
      return t0 + f * (t1 - t0);
    }
  }
  return 0;
}

export interface PowertrainStepInput {
  dt: number;
  spec: PowertrainSpec;
  setup: CarSetup;
  throttle: number; // 0..1
  brake: number; // 0..1
  speedMps: number;
  wheelOmegaRL: number;
  wheelOmegaRR: number;
  wheelRadiusRearM: number;
  gear: number; // -1..speeds
  turboBoostBar: number;
  ersBatteryMj: number;
  ersBoostRequested: boolean;
  shiftTimerS: number;
  pitLimiterActive: boolean;
  /** Track/layout-specific pit lane speed limit; defaults to 80 km/h. */
  pitSpeedLimitKph?: number;
}

export interface PowertrainStepOutput {
  rpm: number;
  torqueLeftNm: number;
  torqueRightNm: number;
  turboBoostBar: number;
  ersBatteryMj: number;
  ersDeploying: boolean;
  manualOverrideActive: boolean;
}

/**
 * Evaluates combined ICE + Turbo + Hybrid ERS + Differential torque split.
 */
export function stepPowertrain(input: PowertrainStepInput): PowertrainStepOutput {
  const { spec, setup, dt } = input;
  const avgWheelOmega = 0.5 * (input.wheelOmegaRL + input.wheelOmegaRR);
  const gearIdx = input.gear;

  let ratio = 0;
  if (gearIdx === -1) {
    ratio = -3.1 * spec.gearbox.finalDrive;
  } else if (gearIdx >= 1 && gearIdx <= spec.gearbox.speeds) {
    ratio = spec.gearbox.ratios[gearIdx - 1] * spec.gearbox.finalDrive;
  }

  // Pit speed limiter uses the selected layout's actual pit lane speed rule.
  const pitSpeedLimitMps = Math.max(1, input.pitSpeedLimitKph ?? 80) / 3.6;
  let throttle = input.throttle;
  if (input.pitLimiterActive && input.speedMps > pitSpeedLimitMps - 0.42) {
    throttle = Math.min(
      throttle,
      clamp((pitSpeedLimitMps - input.speedMps) * 1.5, 0, 1)
    );
  }

  // Torque cut during non-seamless shift
  const shiftCut =
    input.shiftTimerS > 0 && !spec.gearbox.seamless
      ? 0.08
      : input.shiftTimerS > 0
      ? 0.72
      : 1.0;

  // Compute engine RPM coupled to drivetrain (with launch clutch slip in 1st gear below ~65 kph)
  const clutchLaunchRpm =
    gearIdx === 1 && input.speedMps < 18
      ? spec.idleRpm + throttle * (spec.shiftRpm * 0.76 - spec.idleRpm) * (1 - input.speedMps / 18)
      : spec.idleRpm;
  const drivenRpm =
    gearIdx !== 0
      ? Math.max(clutchLaunchRpm, Math.abs(avgWheelOmega * ratio) * (30 / Math.PI))
      : spec.idleRpm + throttle * (spec.maxRpm - spec.idleRpm) * 0.75;

  const rpm = clamp(Math.max(spec.idleRpm, drivenRpm), spec.idleRpm, spec.maxRpm + 600);

  // Turbo boost dynamics (crucial for 1988 Turbo lag!)
  let turboBoostBar = input.turboBoostBar;
  let boostMultiplier = 1.0;
  if (spec.turbo.enabled) {
    const exhaustFlow = clamp((rpm - 3200) / (spec.maxRpm - 3200), 0.05, 1.0);
    const targetBoost =
      throttle > 0.08
        ? spec.turbo.maxBoostBar * Math.pow(exhaustFlow, 1 + spec.turbo.lagFactor * 1.4) * throttle
        : -0.35; // vacuum off-throttle
    const rate = targetBoost > turboBoostBar ? spec.turbo.spoolRate : spec.turbo.spoolRate * 2.2;
    turboBoostBar += (targetBoost - turboBoostBar) * Math.min(1, rate * dt);
    const normBoost = clamp(turboBoostBar / Math.max(0.1, spec.turbo.maxBoostBar), 0, 1.05);
    // For 1988 high-lag turbo, off-boost base torque is much lower
    boostMultiplier = (1 - spec.turbo.lagFactor * 0.58) + spec.turbo.lagFactor * 0.58 * normBoost;
  }

  // Base ICE torque + engine braking
  const maxTorqueAtRpm = sampleIceTorqueNm(spec, rpm);
  let iceTorqueNm = 0;
  if (throttle > 0.02) {
    iceTorqueNm = maxTorqueAtRpm * throttle * boostMultiplier * shiftCut;
  } else {
    // Off-throttle engine braking proportional to RPM
    const rpmFrac = clamp((rpm - spec.idleRpm) / (spec.maxRpm - spec.idleRpm), 0, 1);
    iceTorqueNm = -spec.engineBrakingTorqueNm * (0.25 + 0.75 * rpmFrac);
  }

  // Hybrid ERS deployment & harvesting
  let ersBatteryMj = input.ersBatteryMj;
  let ersPowerKw = 0;
  let ersDeploying = false;
  let manualOverrideActive = false;

  const h = spec.hybrid;
  if (h.mode !== 'none') {
    if (h.mode === 'kers') {
      if (input.ersBoostRequested && ersBatteryMj > 0.01 && throttle > 0.5 && input.speedMps > 20) {
        ersPowerKw = h.electricPowerKw;
        ersDeploying = true;
        ersBatteryMj = Math.max(0, ersBatteryMj - (ersPowerKw / 1000) * dt);
      }
      if (input.brake > 0.1 && input.speedMps > 15) {
        ersBatteryMj = Math.min(h.batteryCapacityMj, ersBatteryMj + 0.085 * input.brake * dt);
      }
    } else if (h.mode === 'mgu_kh') {
      // Auto deploy on high throttle + boost button for max deploy
      const autoDeploy = throttle > 0.85 && input.speedMps > 28 && ersBatteryMj > 0.15;
      if ((input.ersBoostRequested || autoDeploy) && ersBatteryMj > 0.02 && throttle > 0.4) {
        ersPowerKw = input.ersBoostRequested ? h.electricPowerKw : h.electricPowerKw * 0.72;
        ersDeploying = true;
        ersBatteryMj = Math.max(0, ersBatteryMj - (ersPowerKw / 1000) * dt);
      }
      // MGU-K braking harvest + MGU-H exhaust harvest
      const mguKH = input.brake * 0.14 * h.harvestBrakingEfficiency + throttle * 0.028;
      ersBatteryMj = Math.min(h.batteryCapacityMj, ersBatteryMj + mguKH * dt);
    } else if (h.mode === 'split_50_50') {
      // 2026 spec: 350 kW electric tapers smoothly above 290 kph unless Manual Override is pressed
      const speedKph = input.speedMps * 3.6;
      let taper = 1.0;
      if (input.ersBoostRequested && ersBatteryMj > 0.05 && throttle > 0.6) {
        manualOverrideActive = true;
        taper = speedKph < 337 ? 1.0 : clamp(1 - (speedKph - 337) / 25, 0, 1);
      } else {
        taper = speedKph < 290 ? 1.0 : clamp(1 - (speedKph - 290) / 55, 0.1, 1);
      }

      if (throttle > 0.25 && ersBatteryMj > 0.02) {
        const requestedKw =
          (manualOverrideActive ? h.manualOverrideBoostKw : h.electricPowerKw) *
          throttle *
          taper;
        ersPowerKw = requestedKw;
        ersDeploying = ersPowerKw > 15;
        ersBatteryMj = Math.max(0, ersBatteryMj - (ersPowerKw / 1000) * dt);
      }
      // 2026 harvests up to 8.5 MJ per lap under braking + lift/coast
      if (input.brake > 0.05 || (throttle < 0.15 && input.speedMps > 35)) {
        const harvestKw = input.brake > 0.05 ? 350 * input.brake : 110;
        ersBatteryMj = Math.min(
          h.batteryCapacityMj,
          ersBatteryMj + (harvestKw / 1000) * h.harvestBrakingEfficiency * dt
        );
      }
    }
  }

  const ersTorqueEngineNm =
    ersPowerKw > 0 ? (ersPowerKw * 1000) / Math.max(250, (rpm * Math.PI) / 30) : 0;

  const totalEngineTorqueNm = iceTorqueNm + ersTorqueEngineNm * shiftCut;
  const totalWheelTorqueNm = gearIdx !== 0 ? totalEngineTorqueNm * ratio * 0.94 : 0;

  // Differential torque distribution between RL and RR
  const deltaOmega = input.wheelOmegaRL - input.wheelOmegaRR;
  let lockingTorqueNm = 0;

  if (setup.diffType === 'open') {
    lockingTorqueNm = deltaOmega * 2.5; // minimal parasitic drag
  } else if (setup.diffType === 'locked') {
    lockingTorqueNm = deltaOmega * 220;
  } else {
    // Viscous / clutch-pack LSD (standard F1)
    const lockPct =
      totalWheelTorqueNm >= 0 ? setup.diffOnThrottle / 100 : setup.diffOffThrottle / 100;
    const lockMagnitude = setup.diffPreloadNm + Math.abs(totalWheelTorqueNm) * lockPct * 0.45;
    lockingTorqueNm = clamp(deltaOmega * 45, -lockMagnitude, lockMagnitude);
  }

  const torqueLeftNm = 0.5 * totalWheelTorqueNm - lockingTorqueNm;
  const torqueRightNm = 0.5 * totalWheelTorqueNm + lockingTorqueNm;

  return {
    rpm,
    torqueLeftNm,
    torqueRightNm,
    turboBoostBar,
    ersBatteryMj,
    ersDeploying,
    manualOverrideActive,
  };
}
