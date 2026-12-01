import {
  AeroEnvironment,
  AeroTelemetry,
  AssistSettings,
  CarPhysicsSnapshot,
  CarSetup,
  CarSpec,
  ControlInputs,
  LapRecord,
  SessionMode,
  TelemetrySample,
  TrackSpec,
  WeatherCondition,
} from '../types';
import { createEmptyAeroTelemetry, DEFAULT_AERO_ENVIRONMENT, evaluateAerodynamics } from './aero';
import { evaluateWakeInfluence } from './aeroWake';
import { createTireRelaxationState, evaluatePacejkaTire, stepTireRelaxation, stepTireThermalsAndWear, TIRE_COMPOUNDS, TireRelaxationState } from './pacejka';
import { stepPowertrain } from './powertrain';
import { computeAckermannSteerAngles, evaluateCornerSuspension } from './suspension';
import { TrackSpatialIndex, TrackQueryResult } from './trackSpatial';
import { CanonicalTrackObstacleIndex, resolveTracksideBarrierProxyContact } from './trackCollision';
import { Vector3, add, cross, dot, normalize, scale, subtract } from './vector3';
import { inverseRotateVector, quaternionFromSurfaceBasis, quaternionToEulerYXZ, rotateVector } from './quaternion';
import { addBodyForce, addBodyTorque, addWorldForceAtBodyPoint, createForceAccumulator } from './forceAccumulator';
import { RigidBodyState, createRigidBodyState, integrateRigidBody } from './rigidBody';
import { DEFAULT_UNSPRUNG_MASS_KG, createWheelVerticalStates, stepWheelVerticalDynamics, WheelVerticalState } from './wheelDynamics';

export const FIXED_DT = 1 / 240; // 240Hz physics (4.1667ms)
const GRAVITY = 9.81;
const WHEEL_INERTIA = 1.25; // kg*m^2

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function sanitizeAeroEnvironment(environment?: AeroEnvironment): AeroEnvironment {
  const density = environment?.airDensityKgM3;
  const wind = environment?.windVelocityWorldMps;
  return {
    airDensityKgM3: clamp(Number.isFinite(density) ? density as number : DEFAULT_AERO_ENVIRONMENT.airDensityKgM3, 0.3, 2.0),
    windVelocityWorldMps: [
      Number.isFinite(wind?.[0]) ? clamp(wind![0], -100, 100) : 0,
      Number.isFinite(wind?.[1]) ? clamp(wind![1], -100, 100) : 0,
      Number.isFinite(wind?.[2]) ? clamp(wind![2], -100, 100) : 0,
    ],
  };
}

/**
 * Pure TypeScript 240Hz deterministic vehicle dynamics engine.
 * Can execute inside a Web Worker or directly in Node for physics verification.
 */
export class VehicleDynamicsEngine {
  public carSpec: CarSpec;
  public setup: CarSetup;
  public track: TrackSpatialIndex;
  private readonly obstacleIndex: CanonicalTrackObstacleIndex;
  public weather: WeatherCondition;
  public sessionMode: SessionMode;
  public assists: AssistSettings;
  private aeroEnvironment: AeroEnvironment = { ...DEFAULT_AERO_ENVIRONMENT };
  private aeroTelemetry: AeroTelemetry = createEmptyAeroTelemetry();

  // Authoritative 6-DOF chassis state. Position/linear velocity are world-space;
  // angular velocity and inertia are body-space (local +X left, +Y up, +Z forward).
  private rigidBody: RigidBodyState = createRigidBodyState(1, { x: 1, y: 1, z: 1 });

  private get x(): number { return this.rigidBody.positionWorld.x; }
  private set x(value: number) { this.rigidBody.positionWorld.x = value; }
  private get y(): number { return this.rigidBody.positionWorld.y; }
  private set y(value: number) { this.rigidBody.positionWorld.y = value; }
  private get z(): number { return this.rigidBody.positionWorld.z; }
  private set z(value: number) { this.rigidBody.positionWorld.z = value; }
  private get vx(): number { return this.rigidBody.velocityWorld.x; }
  private set vx(value: number) { this.rigidBody.velocityWorld.x = value; }
  private get vy(): number { return this.rigidBody.velocityWorld.y; }
  private set vy(value: number) { this.rigidBody.velocityWorld.y = value; }
  private get vz(): number { return this.rigidBody.velocityWorld.z; }
  private set vz(value: number) { this.rigidBody.velocityWorld.z = value; }

  // Euler values are read-only diagnostic projections of the authoritative quaternion.
  private get yaw(): number { return quaternionToEulerYXZ(this.rigidBody.orientationBodyToWorld).yaw; }
  private get pitch(): number { return quaternionToEulerYXZ(this.rigidBody.orientationBodyToWorld).pitch; }
  private get roll(): number { return quaternionToEulerYXZ(this.rigidBody.orientationBodyToWorld).roll; }
  private get yawRate(): number { return this.rigidBody.angularVelocityBody.y; }
  private get pitchRate(): number { return this.rigidBody.angularVelocityBody.x; }
  private get rollRate(): number { return this.rigidBody.angularVelocityBody.z; }

  // 4-wheel state: [FL, FR, RL, RR]
  private wheelOmega: [number, number, number, number] = [0, 0, 0, 0];
  private wheelRot: [number, number, number, number] = [0, 0, 0, 0];
  private wheelAngularAcceleration: [number, number, number, number] = [0, 0, 0, 0];
  private wheelVertical: [WheelVerticalState, WheelVerticalState, WheelVerticalState, WheelVerticalState] = createWheelVerticalStates();
  private tireRelaxation: [TireRelaxationState, TireRelaxationState, TireRelaxationState, TireRelaxationState] = [
    createTireRelaxationState(), createTireRelaxationState(), createTireRelaxationState(), createTireRelaxationState(),
  ];
  private surfTemp: [number, number, number, number] = [65, 65, 65, 65];
  private coreTemp: [number, number, number, number] = [70, 70, 70, 70];
  private tirePressure: [number, number, number, number] = [22, 22, 20, 20];
  private tireWear: [number, number, number, number] = [0, 0, 0, 0];

  // Powertrain & Aero state
  private gear = 1;
  private shiftTimerS = 0;
  private shiftClunkCounter = 0;
  private turboBoostBar = 0;
  private ersBatteryMj = 4.0;
  private drsActive = false;
  private activeAeroXMode = false;
  private activeAeroDeployment = 0;
  private pitLimiterActive = false;
  private smoothedSteer = 0;
  private prevDrsToggle = false;
  private prevPitToggle = false;
  private prevShiftUp = false;
  private prevShiftDown = false;

  // Track & Timing state
  private simTime = 0;
  private trackSampleHint = 0;
  private currentLap = 1;
  private currentLapTimeS = 0;
  private lastLapTimeS: number | null = null;
  private bestLapTimeS: number | null = null;
  private sectorStartTimeS = 0;
  private currentSector: 1 | 2 | 3 = 1;
  private sectorTimesS: [number | null, number | null, number | null] = [null, null, null];
  private bestSectorTimesS: [number | null, number | null, number | null] = [null, null, null];
  private prevProgressFrac = 0;
  private lapValid = true;
  private drsDetectionPassed = false;
  private currentLapSamples: TelemetrySample[] = [];
  private bestLapSamples: TelemetrySample[] = [];
  private telemetrySampleAccum = 0;
  private completedLapCallback?: (lap: LapRecord) => void;

  // Traffic cars for slipstream / dirty air
  private traffic: Array<{ id: number; s: number; speedOffset: number; latOffset: number; color: string }> = [];

  // Latest computed telemetry values
  private lastSnapshot!: CarPhysicsSnapshot;
  private lastAccelLongG = 0;
  private lastAccelLatG = 0;
  private lastAccelVertG = 0;

  constructor(
    carSpec: CarSpec,
    trackSpec: TrackSpec,
    weather: WeatherCondition = 'dry',
    sessionMode: SessionMode = 'hotlap',
    assists?: AssistSettings,
    onLapCompleted?: (lap: LapRecord) => void
  ) {
    this.carSpec = carSpec;
    this.setup = { ...carSpec.defaultSetup };
    this.track = new TrackSpatialIndex(trackSpec);
    this.obstacleIndex = new CanonicalTrackObstacleIndex(trackSpec.canonicalLayout);
    this.aeroEnvironment = sanitizeAeroEnvironment(trackSpec.aeroEnvironment);
    this.weather = weather;
    this.sessionMode = sessionMode;
    this.assists = assists ?? {
      tractionControl: 'medium',
      abs: true,
      racingLine: '3d',
      autoShift: true,
      pitLimiter: false,
      steeringAssist: 0.15,
    };
    this.completedLapCallback = onLapCompleted;
    this.resetCar();
  }

  public setCarSpec(spec: CarSpec, setup?: CarSetup): void {
    this.carSpec = spec;
    this.setup = setup ? { ...setup } : { ...spec.defaultSetup };
    this.resetCar();
  }

  public setSetup(setup: CarSetup): void {
    this.setup = { ...setup };
    this.tirePressure = [
      setup.frontTirePressurePsi,
      setup.frontTirePressurePsi,
      setup.rearTirePressurePsi,
      setup.rearTirePressurePsi,
    ];
  }

  public setTrack(trackSpec: TrackSpec, mode: SessionMode): void {
    this.track = new TrackSpatialIndex(trackSpec);
    this.aeroEnvironment = sanitizeAeroEnvironment(trackSpec.aeroEnvironment);
    this.sessionMode = mode;
    this.bestLapTimeS = null;
    this.bestSectorTimesS = [null, null, null];
    this.bestLapSamples = [];
    this.resetCar();
  }

  public setWeather(weather: WeatherCondition): void {
    this.weather = weather;
  }

  public setAeroEnvironment(environment: AeroEnvironment): void {
    this.aeroEnvironment = sanitizeAeroEnvironment(environment);
  }

  public setAssists(assists: AssistSettings): void {
    this.assists = { ...assists };
  }

  public resetCar(startSpeedMps = 0): void {
    const ch = this.carSpec.chassis;
    this.rigidBody.massKg = ch.massKg;
    this.rigidBody.linearMassBodyKg = {
      x: ch.massKg,
      y: Math.max(ch.massKg * 0.75, ch.massKg - 4 * DEFAULT_UNSPRUNG_MASS_KG),
      z: ch.massKg,
    };
    this.rigidBody.inertiaBodyKgM2 = {
      x: ch.inertiaPitchKgM2,
      y: ch.inertiaYawKgM2,
      z: ch.inertiaRollKgM2,
    };
    const startSample = this.track.samples[0];
    let spawnUp: Vector3 = { x: 0, y: 1, z: 0 };
    let spawnForward: Vector3 = { x: 0, y: 0, z: 1 };
    if (this.sessionMode === 'skidpad' || !startSample) {
      this.x = 0;
      this.y = ch.cgHeightM;
      this.z = 0;
    } else {
      // Spawn slightly behind start/finish or on grid, aligned to sampled track grade/bank.
      const spawnIdx = (this.track.samples.length - 8) % this.track.samples.length;
      const p = this.track.samples[spawnIdx];
      spawnUp = normalize({ x: p.ux, y: p.uy, z: p.uz });
      spawnForward = normalize({ x: p.tx, y: p.ty, z: p.tz });
      this.x = p.x + spawnUp.x * ch.cgHeightM;
      this.y = p.y + spawnUp.y * ch.cgHeightM;
      this.z = p.z + spawnUp.z * ch.cgHeightM;
      this.trackSampleHint = spawnIdx;
    }

    this.rigidBody.orientationBodyToWorld = quaternionFromSurfaceBasis(spawnUp, spawnForward);
    this.rigidBody.accelerationWorld = { x: 0, y: 0, z: 0 };
    this.rigidBody.angularVelocityBody = { x: 0, y: 0, z: 0 };
    this.rigidBody.angularAccelerationBody = { x: 0, y: 0, z: 0 };

    const forwardWorld = rotateVector(this.rigidBody.orientationBodyToWorld, { x: 0, y: 0, z: 1 });
    this.rigidBody.velocityWorld = scale(forwardWorld, startSpeedMps);
    this.rigidBody.angularVelocityBody = { x: 0, y: 0, z: 0 };
    this.rigidBody.angularAccelerationBody = { x: 0, y: 0, z: 0 };

    const wf = startSpeedMps / this.carSpec.chassis.tireRadiusFrontM;
    const wr = startSpeedMps / this.carSpec.chassis.tireRadiusRearM;
    this.wheelOmega = [wf, wf, wr, wr];
    this.wheelRot = [0, 0, 0, 0];
    this.wheelAngularAcceleration = [0, 0, 0, 0];
    this.wheelVertical = createWheelVerticalStates();
    this.tireRelaxation = [
      createTireRelaxationState(), createTireRelaxationState(), createTireRelaxationState(), createTireRelaxationState(),
    ];

    const startTemp = this.weather === 'wet' ? 50 : 82;
    this.surfTemp = [startTemp, startTemp, startTemp, startTemp];
    this.coreTemp = [startTemp + 4, startTemp + 4, startTemp + 4, startTemp + 4];
    this.tirePressure = [
      this.setup.frontTirePressurePsi,
      this.setup.frontTirePressurePsi,
      this.setup.rearTirePressurePsi,
      this.setup.rearTirePressurePsi,
    ];
    this.tireWear = [0, 0, 0, 0];

    this.gear = startSpeedMps > 5 ? 3 : 1;
    this.shiftTimerS = 0;
    this.turboBoostBar = 0;
    this.ersBatteryMj = this.carSpec.powertrain.hybrid.batteryCapacityMj;
    this.drsActive = false;
    this.activeAeroXMode = false;
    this.activeAeroDeployment = 0;
    this.aeroTelemetry = {
      ...createEmptyAeroTelemetry(),
      airDensityKgM3: this.aeroEnvironment.airDensityKgM3,
    };
    this.pitLimiterActive = false;
    this.smoothedSteer = 0;

    this.currentLap = 1;
    this.currentLapTimeS = 0;
    this.sectorStartTimeS = 0;
    this.currentSector = 1;
    this.sectorTimesS = [null, null, null];
    this.prevProgressFrac = startSample ? 0.99 : 0;
    this.lapValid = true;
    this.drsDetectionPassed = false;
    this.currentLapSamples = [];
    this.telemetrySampleAccum = 0;

    // Setup traffic cars in traffic mode
    if (this.sessionMode === 'traffic' && this.track.samples.length > 10) {
      this.traffic = [
        { id: 1, s: 110, speedOffset: 0.91, latOffset: -1.6, color: '#00D2BE' },
        { id: 2, s: 320, speedOffset: 0.95, latOffset: 1.5, color: '#FF8000' },
        { id: 3, s: this.track.totalLengthM * 0.45, speedOffset: 0.93, latOffset: 0, color: '#DC0000' },
      ];
    } else {
      this.traffic = [];
    }

    this.buildSnapshot(
      0,
      this.carSpec.powertrain.idleRpm,
      0,
      0,
      0,
      0,
      0,
      this.carSpec.aero.aeroBalanceBaseFrontPct,
      false,
      0,
      0,
      0,
      ['asphalt', 'asphalt', 'asphalt', 'asphalt'],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [2000, 2000, 2200, 2200],
      [this.setup.frontRideHeightMm, this.setup.frontRideHeightMm, this.setup.rearRideHeightMm, this.setup.rearRideHeightMm],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0]
    );
  }

  public getSnapshot(): CarPhysicsSnapshot {
    return this.lastSnapshot;
  }

  public step(inputs: ControlInputs, dt: number = FIXED_DT): CarPhysicsSnapshot {
    const previousWorldX = this.x;
    const previousWorldY = this.y;
    const previousWorldZ = this.z;
    this.simTime += dt;
    this.currentLapTimeS += dt;

    const ch = this.carSpec.chassis;
    const pt = this.carSpec.powertrain;

    // Smooth steering actuator (prevents instantaneous 1-frame snap)
    const steerTarget = clamp(inputs.steer, -1, 1);
    const steerRate = 11.5;
    this.smoothedSteer += (steerTarget - this.smoothedSteer) * Math.min(1, steerRate * dt);

    // Handle edge-triggered toggles
    if (inputs.pitLimiterToggle && !this.prevPitToggle) {
      this.pitLimiterActive = !this.pitLimiterActive;
    }
    this.prevPitToggle = inputs.pitLimiterToggle;

    // Query track at CG
    const cgQuery = this.track.query(this.x, this.z, this.trackSampleHint, this.y);
    this.trackSampleHint = cgQuery.sampleIndex;
    const frac = this.track.totalLengthM > 0
      ? cgQuery.distanceAlongTrackM / this.track.totalLengthM
      : 0;

    // Wake calculation uses the authoritative chassis heading and track-relative
    // positions of AI cars. Influence combines continuously, with no proximity gate.
    const bodyToWorld = this.rigidBody.orientationBodyToWorld;
    const playerForwardWorld = rotateVector(bodyToWorld, { x: 0, y: 0, z: 1 });
    let wakeIntensity = 0;
    let wakeFrontLoadLoss = 0;
    let wakeRearLoadLoss = 0;
    let wakeFloorLoadLoss = 0;
    let wakeDragReduction = 0;
    const trafficOutput: CarPhysicsSnapshot['trafficCars'] = [];
    if (this.traffic.length > 0 && this.track.samples.length > 4) {
      const n = this.track.samples.length;
      const stepM = this.track.totalLengthM / n;
      for (const ai of this.traffic) {
        const oldIdx = Math.floor((ai.s % this.track.totalLengthM) / stepM) % n;
        const oldPoint = this.track.samples[oldIdx];
        const aiSpeed = Math.max(0, oldPoint.targetSpeedMps * ai.speedOffset);
        ai.s = (ai.s + aiSpeed * dt) % this.track.totalLengthM;
        const idx = Math.floor((ai.s % this.track.totalLengthM) / stepM) % n;
        const tp = this.track.samples[idx];

        const posX = tp.x + tp.nx * ai.latOffset;
        const posY = tp.y;
        const posZ = tp.z + tp.nz * ai.latOffset;
        const aiForward = normalize({ x: tp.tx, y: tp.ty, z: tp.tz });
        const aiYaw = Math.atan2(aiForward.x, aiForward.z);
        const halfY = aiYaw * 0.5;
        trafficOutput.push({
          id: ai.id,
          pos: [posX, posY, posZ],
          quat: [0, Math.sin(halfY), 0, Math.cos(halfY)],
          speedKph: aiSpeed * 3.6,
          progressFrac: ai.s / this.track.totalLengthM,
          color: ai.color,
        });

        let gapM = ai.s - cgQuery.distanceAlongTrackM;
        if (gapM < -this.track.totalLengthM * 0.5) gapM += this.track.totalLengthM;
        if (gapM > this.track.totalLengthM * 0.5) gapM -= this.track.totalLengthM;
        const alignment = clamp(dot(playerForwardWorld, aiForward), 0, 1);
        const wakeSample = evaluateWakeInfluence({
          longitudinalGapM: gapM,
          lateralOffsetM: ai.latOffset - cgQuery.lateralOffsetM,
          headingAlignment: alignment,
        });
        const combine = (a: number, b: number): number => 1 - (1 - a) * (1 - b);
        wakeIntensity = combine(wakeIntensity, wakeSample.intensity);
        wakeFrontLoadLoss = combine(wakeFrontLoadLoss, wakeSample.frontLoadLoss);
        wakeRearLoadLoss = combine(wakeRearLoadLoss, wakeSample.rearLoadLoss);
        wakeFloorLoadLoss = combine(wakeFloorLoadLoss, wakeSample.floorLoadLoss);
        wakeDragReduction = combine(wakeDragReduction, wakeSample.dragReduction);
      }
    }

    // DRS / Active Aero availability & toggles consume the canonical layout zone
    // definitions where present. Reverse zones use a decreasing longitudinal interval.
    let drsAvailable = false;
    let inActiveAeroZone = false;
    const drsZoneEntries = this.track.spec.canonicalLayout
      ? this.track.spec.canonicalLayout.drsZones.map((zone) => ({
          zoneStartFrac: zone.zoneStartFraction,
          zoneEndFrac: zone.zoneEndFraction,
          coversEntireLap: zone.coversEntireLap === true,
          direction: zone.direction,
        }))
      : this.track.spec.drsZones.map((zone) => ({
          zoneStartFrac: ((zone.zoneStartFrac % 1) + 1) % 1,
          zoneEndFrac: ((zone.zoneEndFrac % 1) + 1) % 1,
          coversEntireLap: Math.abs(zone.zoneEndFrac - zone.zoneStartFrac) >= 1 - 1e-9,
          direction: 'forward' as const,
        }));
    if (!cgQuery.inPitLane) {
      for (const dz of drsZoneEntries) {
        const inZone = dz.coversEntireLap
          ? true
          : dz.direction === 'reverse'
            ? dz.zoneStartFrac >= dz.zoneEndFrac
              ? frac <= dz.zoneStartFrac && frac >= dz.zoneEndFrac
              : frac <= dz.zoneStartFrac || frac >= dz.zoneEndFrac
            : dz.zoneStartFrac <= dz.zoneEndFrac
              ? frac >= dz.zoneStartFrac && frac <= dz.zoneEndFrac
              : frac >= dz.zoneStartFrac || frac <= dz.zoneEndFrac;
        if (inZone) {
          inActiveAeroZone = true;
          if (this.sessionMode !== 'traffic' || this.drsDetectionPassed || wakeIntensity > 0.1) {
            drsAvailable = true;
          }
        }
      }
    }
    if (this.carSpec.aero.activeAeroMode === 'drs') {
      if (inputs.drsToggle && !this.prevDrsToggle && drsAvailable) {
        this.drsActive = !this.drsActive;
      }
      if (!drsAvailable || inputs.brake > 0.12) {
        this.drsActive = false;
      }
      this.activeAeroXMode = false;
    } else if (this.carSpec.aero.activeAeroMode === 'xz_active') {
      // 2026 X-mode on straights when player toggles or auto-engages in zones (unless braking)
      if (inputs.drsToggle && !this.prevDrsToggle) {
        this.activeAeroXMode = !this.activeAeroXMode;
      }
      if (inActiveAeroZone && inputs.brake < 0.08 && Math.abs(this.smoothedSteer) < 0.25) {
        this.activeAeroXMode = true;
      } else if (inputs.brake > 0.08 || Math.abs(this.smoothedSteer) > 0.35) {
        this.activeAeroXMode = false;
      }
      this.drsActive = false;
      drsAvailable = inActiveAeroZone;
    }
    this.prevDrsToggle = inputs.drsToggle;

    // Body-frame velocity from the full body-to-world attitude quaternion.
    const bodyVelocity = inverseRotateVector(bodyToWorld, this.rigidBody.velocityWorld);
    const angularVelocityBody = this.rigidBody.angularVelocityBody;
    const vLong = bodyVelocity.z;
    const vLat = bodyVelocity.x;
    const speedMps = Math.hypot(vLong, vLat);

    // Gear shifting (manual or auto-shift with ECU wheelspin upshift lock)
    if (this.shiftTimerS > 0) {
      this.shiftTimerS = Math.max(0, this.shiftTimerS - dt);
    }

    const avgRearOmega = 0.5 * (this.wheelOmega[2] + this.wheelOmega[3]);
    const roadWheelOmega = Math.max(0, vLong / ch.tireRadiusRearM);
    const currentRatio =
      this.gear >= 1
        ? pt.gearbox.ratios[this.gear - 1] * pt.gearbox.finalDrive
        : this.gear === -1
        ? -3.1 * pt.gearbox.finalDrive
        : 0;
    const currentRpmEst =
      this.gear !== 0
        ? Math.abs(roadWheelOmega * currentRatio) * (30 / Math.PI)
        : pt.idleRpm;
    const rearSlipForShift =
      vLong > 5
        ? (avgRearOmega * ch.tireRadiusRearM - vLong) / Math.max(5, Math.abs(vLong))
        : 0;

    if (inputs.shiftUp && !this.prevShiftUp) {
      if (this.gear < pt.gearbox.speeds) {
        this.gear = this.gear === -1 ? 0 : this.gear + 1;
        this.shiftTimerS = pt.gearbox.shiftTimeMs / 1000;
        this.shiftClunkCounter++;
      }
    } else if (inputs.shiftDown && !this.prevShiftDown) {
      if (this.gear > 1 || (this.gear <= 1 && speedMps < 3.5 && this.gear > -1)) {
        this.gear--;
        this.shiftTimerS = pt.gearbox.shiftTimeMs / 1000;
        this.shiftClunkCounter++;
      }
    } else if (this.assists.autoShift && this.gear >= 1 && this.shiftTimerS <= 0) {
      if (
        currentRpmEst > pt.shiftRpm &&
        this.gear < pt.gearbox.speeds &&
        inputs.throttle > 0.2 &&
        rearSlipForShift < 0.25
      ) {
        this.gear++;
        this.shiftTimerS = pt.gearbox.shiftTimeMs / 1000;
        this.shiftClunkCounter++;
      } else if (
        currentRpmEst < pt.shiftRpm * 0.56 &&
        this.gear > 1 &&
        (inputs.brake > 0.1 || vLong < 15 || currentRpmEst < pt.shiftRpm * 0.45)
      ) {
        // Check downshift won't over-rev
        const lowerRatio = pt.gearbox.ratios[this.gear - 2] * pt.gearbox.finalDrive;
        const nextRpm = Math.abs(roadWheelOmega * lowerRatio) * (30 / Math.PI);
        if (nextRpm < pt.maxRpm * 0.90) {
          this.gear--;
          this.shiftTimerS = pt.gearbox.shiftTimeMs / 1000;
          this.shiftClunkCounter++;
        }
      }
    }
    this.prevShiftUp = inputs.shiftUp;
    this.prevShiftDown = inputs.shiftDown;

    // Four suspension contact locations are expressed in the chassis frame relative to CG.
    const frontAxleZ = ch.wheelbaseM * (1 - ch.weightDistFrontPct / 100);
    const rearAxleZ = ch.wheelbaseM - frontAxleZ;
    const halfFrontTrack = ch.frontTrackM * 0.5;
    const halfRearTrack = ch.rearTrackM * 0.5;
    const cornerLocal: Array<[number, number]> = [
      [halfFrontTrack, frontAxleZ], // FL
      [-halfFrontTrack, frontAxleZ], // FR
      [halfRearTrack, -rearAxleZ], // RL
      [-halfRearTrack, -rearAxleZ], // RR
    ];

    const unsprungMassKg = DEFAULT_UNSPRUNG_MASS_KG;
    const totalUnsprungMassKg = 4 * unsprungMassKg;
    const sprungMassKg = Math.max(ch.massKg * 0.75, ch.massKg - totalUnsprungMassKg);
    const frontFraction = ch.weightDistFrontPct / 100;
    const totalFrontWeight = (ch.massKg * GRAVITY * frontFraction);
    const totalRearWeight = ch.massKg * GRAVITY - totalFrontWeight;
    const sprungFrontWeight = sprungMassKg * GRAVITY * frontFraction;
    const sprungRearWeight = sprungMassKg * GRAVITY - sprungFrontWeight;
    const staticTireLoads = [
      totalFrontWeight * 0.5, totalFrontWeight * 0.5,
      totalRearWeight * 0.5, totalRearWeight * 0.5,
    ];
    const staticSuspensionLoads = [
      sprungFrontWeight * 0.5, sprungFrontWeight * 0.5,
      sprungRearWeight * 0.5, sprungRearWeight * 0.5,
    ];
    // Allocate the provisional 88kg total unsprung mass by axle static load
    // so each corner's wheel equilibrium exactly matches its prescribed load.
    const unsprungMasses = [
      totalUnsprungMassKg * frontFraction * 0.5,
      totalUnsprungMassKg * frontFraction * 0.5,
      totalUnsprungMassKg * (1 - frontFraction) * 0.5,
      totalUnsprungMassKg * (1 - frontFraction) * 0.5,
    ];

    const cornerSurfaceMaterial: [
      TrackQueryResult['surfaceMaterial'],
      TrackQueryResult['surfaceMaterial'],
      TrackQueryResult['surfaceMaterial'],
      TrackQueryResult['surfaceMaterial']
    ] = [null, null, null, null];
    const cornerSurface: [
      CarPhysicsSnapshot['tires'][0]['surface'],
      CarPhysicsSnapshot['tires'][0]['surface'],
      CarPhysicsSnapshot['tires'][0]['surface'],
      CarPhysicsSnapshot['tires'][0]['surface']
    ] = ['asphalt', 'asphalt', 'asphalt', 'asphalt'];
    const cornerNormalsWorld: [Vector3, Vector3, Vector3, Vector3] = [
      { x: 0, y: 1, z: 0 }, { x: 0, y: 1, z: 0 },
      { x: 0, y: 1, z: 0 }, { x: 0, y: 1, z: 0 },
    ];
    const cornerContacts: [boolean, boolean, boolean, boolean] = [false, false, false, false];
    const cornerContactPositions: [Vector3, Vector3, Vector3, Vector3] = [
      { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 },
      { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 },
    ];
    const suspComp: [number, number, number, number] = [0, 0, 0, 0];
    const suspVel: [number, number, number, number] = [0, 0, 0, 0];
    const suspensionForces: [number, number, number, number] = [0, 0, 0, 0];
    const normalLoads: [number, number, number, number] = [0, 0, 0, 0];
    const rideHeightsMm: [number, number, number, number] = [0, 0, 0, 0];
    let anyBottoming = false;

    for (let i = 0; i < 4; i++) {
      const [lx, lz] = cornerLocal[i];
      const offsetWorld = rotateVector(bodyToWorld, { x: lx, y: 0, z: lz });
      const wx = this.x + offsetWorld.x;
      const wz = this.z + offsetWorld.z;
      const wy = this.y + offsetWorld.y;
      const query = this.track.query(wx, wz, this.trackSampleHint, wy);
      const contactSurfacePoint = query.surfacePoint ?? query.point;
      const surfaceNormal = normalize({
        x: contactSurfacePoint.ux,
        y: contactSurfacePoint.uy,
        z: contactSurfacePoint.uz,
      });
      cornerNormalsWorld[i] =
        dot(surfaceNormal, surfaceNormal) > 0.5
          ? surfaceNormal
          : { x: 0, y: 1, z: 0 };
      cornerSurface[i] = query.surface;
      cornerSurfaceMaterial[i] = query.surfaceMaterial;

      const bodyAnchorWorld = {
        x: this.x + offsetWorld.x,
        y: this.y + offsetWorld.y,
        z: this.z + offsetWorld.z,
      };
      const groundPoint = { x: wx, y: query.groundY, z: wz };
      cornerContactPositions[i] = groundPoint;
      const clearanceM = dot(subtract(bodyAnchorWorld, groundPoint), cornerNormalsWorld[i]);
      const chassisTravelM = clearanceM - ch.cgHeightM;
      const anchorVelocityBody = add(bodyVelocity, cross(angularVelocityBody, { x: lx, y: 0, z: lz }));
      const anchorVelocityWorld = rotateVector(bodyToWorld, anchorVelocityBody);
      const chassisNormalVelocity = dot(anchorVelocityWorld, cornerNormalsWorld[i]);
      // Positive compression means the wheel moves toward the chassis relative
      // to the sampled local road. Mechanical travel limits act through force laws.
      suspComp[i] = this.wheelVertical[i].displacementM - chassisTravelM;
      suspVel[i] = this.wheelVertical[i].velocityMps - chassisNormalVelocity;
    }

    // Spring/damper/anti-roll force acts on the sprung chassis; the equal and
    // opposite force and tyre contact normal are integrated on each unsprung wheel.
    for (let i = 0; i < 4; i++) {
      const isFront = i < 2;
      const oppositeIndex = i % 2 === 0 ? i + 1 : i - 1;
      const result = evaluateCornerSuspension(
        {
          compressionM: suspComp[i],
          compressionVelMps: suspVel[i],
          oppositeCompressionM: suspComp[oppositeIndex],
          isFront,
          staticRideHeightMm: isFront ? this.setup.frontRideHeightMm : this.setup.rearRideHeightMm,
          setup: this.setup,
        },
        staticSuspensionLoads[i]
      );
      suspensionForces[i] = result.suspensionForceN;
      rideHeightsMm[i] = result.rideHeightMm;
      if (result.bottomedOut) anyBottoming = true;
      const wheelStep = stepWheelVerticalDynamics(this.wheelVertical[i], {
        dt,
        suspensionForceN: result.suspensionForceN,
        staticTireLoadN: staticTireLoads[i],
        unsprungMassKg: unsprungMasses[i],
        gravityNormalMps2: GRAVITY * Math.max(0, cornerNormalsWorld[i].y),
      });
      normalLoads[i] = wheelStep.normalLoadN;
      cornerContacts[i] = wheelStep.contact;
    }

    const avgFrontRH = 0.5 * (rideHeightsMm[0] + rideHeightsMm[1]);
    const avgRearRH = 0.5 * (rideHeightsMm[2] + rideHeightsMm[3]);

    // Atmospheric state is physical session input, not a visual weather effect.
    const wind = this.aeroEnvironment.windVelocityWorldMps;
    const relativeAirVelocityWorld = subtract(this.rigidBody.velocityWorld, {
      x: wind[0], y: wind[1], z: wind[2],
    });
    const relativeAirVelocityBody = inverseRotateVector(bodyToWorld, relativeAirVelocityWorld);

    const activeAeroTarget = this.drsActive || this.activeAeroXMode ? 1 : 0;
    const deploymentAlpha = 1 - Math.exp(-dt / 0.08);
    this.activeAeroDeployment += (activeAeroTarget - this.activeAeroDeployment) * deploymentAlpha;

    // Evaluate component aero using per-corner ride heights, relative airflow and wake state.
    const aero = evaluateAerodynamics({
      spec: this.carSpec.aero,
      setup: this.setup,
      relativeAirVelocityBodyMps: relativeAirVelocityBody,
      airDensityKgM3: this.aeroEnvironment.airDensityKgM3,
      frontRideHeightMm: avgFrontRH,
      rearRideHeightMm: avgRearRH,
      frontRideHeightLeftMm: rideHeightsMm[0],
      frontRideHeightRightMm: rideHeightsMm[1],
      rearRideHeightLeftMm: rideHeightsMm[2],
      rearRideHeightRightMm: rideHeightsMm[3],
      pitchRad: this.pitch,
      rollRad: this.roll,
      throttle: clamp(inputs.throttle, 0, 1),
      drsActive: this.drsActive,
      activeAeroXMode: this.activeAeroXMode,
      drsDeployment: this.carSpec.aero.activeAeroMode === 'drs' ? this.activeAeroDeployment : 0,
      activeAeroDeployment: this.carSpec.aero.activeAeroMode === 'xz_active' ? this.activeAeroDeployment : 0,
      wake: {
        intensity: wakeIntensity,
        frontLoadLoss: wakeFrontLoadLoss,
        rearLoadLoss: wakeRearLoadLoss,
        floorLoadLoss: wakeFloorLoadLoss,
        dragReduction: wakeDragReduction,
      },
      wheelbaseM: ch.wheelbaseM,
      frontAxleZ,
      rearAxleZ,
    });
    this.aeroTelemetry = aero;

    if (aero.floorBottoming) anyBottoming = true;

    // Front/rear aero is not added a second time to tyre loads. It acts on the
    // chassis at its aerodynamic centres and is transmitted through the suspension.
    const tireNormalLoads: [number, number, number, number] = [...normalLoads];

    // Steering geometry (Ackermann + speed-sensitive Steering Assist if enabled)
    let effectiveSteer = this.smoothedSteer;
    if (this.assists.steeringAssist > 0 && speedMps > 12) {
      // Gentle countersteer damping toward velocity vector to tame snaps
      const slipRad = Math.atan2(vLat, Math.max(5, Math.abs(vLong)));
      const countersteerAssist = clamp(slipRad * 0.85 * this.assists.steeringAssist, -0.35, 0.35);
      effectiveSteer = clamp(effectiveSteer - countersteerAssist, -1, 1);
    }
    const ack = computeAckermannSteerAngles(effectiveSteer, ch);

    // Traction Control & ABS modulation (includes launch control)
    let throttleCmd = clamp(inputs.throttle, 0, 1);
    let tcActive = false;
    if (this.assists.tractionControl !== 'off' && throttleCmd > 0.15) {
      const targetSlip = this.assists.tractionControl === 'full' ? 0.09 : 0.12;
      const rearWheelSpeed = 0.5 * (this.wheelOmega[2] + this.wheelOmega[3]) * ch.tireRadiusRearM;
      const rearSlip = (rearWheelSpeed - Math.max(0, vLong)) / Math.max(3.5, Math.abs(vLong));
      if (rearSlip > targetSlip) {
        const cut = clamp((rearSlip - targetSlip) * 14.0, 0, 0.96);
        throttleCmd *= 1 - cut;
        tcActive = cut > 0.05;
      }
    }

    // Powertrain step
    const ptOut = stepPowertrain({
      dt,
      spec: pt,
      setup: this.setup,
      throttle: throttleCmd,
      brake: clamp(inputs.brake, 0, 1),
      speedMps,
      wheelOmegaRL: this.wheelOmega[2],
      wheelOmegaRR: this.wheelOmega[3],
      wheelRadiusRearM: ch.tireRadiusRearM,
      gear: this.gear,
      turboBoostBar: this.turboBoostBar,
      ersBatteryMj: this.ersBatteryMj,
      ersBoostRequested: inputs.ersBoost,
      shiftTimerS: this.shiftTimerS,
      pitLimiterActive: this.pitLimiterActive,
      pitSpeedLimitKph:
        this.track.spec.canonicalLayout?.pitLane?.speedLimitKph ??
        this.track.spec.pitSpeedLimitKph,
    });
    this.turboBoostBar = ptOut.turboBoostBar;
    this.ersBatteryMj = ptOut.ersBatteryMj;

    // Evaluate 4 tires via Pacejka Magic Formula
    const steerAngles = [
      ack.leftSteerRad + (this.setup.frontToeDeg * Math.PI) / 180,
      ack.rightSteerRad - (this.setup.frontToeDeg * Math.PI) / 180,
      (-this.setup.rearToeDeg * Math.PI) / 180,
      (this.setup.rearToeDeg * Math.PI) / 180,
    ];
    const camberAngles = [
      (this.setup.frontCamberDeg * Math.PI) / 180,
      (-this.setup.frontCamberDeg * Math.PI) / 180,
      (this.setup.rearCamberDeg * Math.PI) / 180,
      (-this.setup.rearCamberDeg * Math.PI) / 180,
    ];
    const tireRadii = [
      ch.tireRadiusFrontM,
      ch.tireRadiusFrontM,
      ch.tireRadiusRearM,
      ch.tireRadiusRearM,
    ];

    const maxBrakeTotalNm = 6200 * (this.setup.brakePressurePct / 100);
    const frontBrakeBias = this.setup.brakeBiasFront / 100;
    const brakeInput = clamp(inputs.brake, 0, 1);

    const forceAccumulator = createForceAccumulator();
    addWorldForceAtBodyPoint(
      forceAccumulator,
      bodyToWorld,
      { x: 0, y: -sprungMassKg * GRAVITY, z: 0 },
      { x: 0, y: 0, z: 0 }
    );
    let totalSelfAligningMz = 0;
    let absActive = false;
    let maxKerbRumble = 0;
    let kerbFfbShock = 0;
    let maxTireScrub = 0;

    const slipRatios: [number, number, number, number] = [0, 0, 0, 0];
    const slipAnglesDeg: [number, number, number, number] = [0, 0, 0, 0];
    const lockups: [number, number, number, number] = [0, 0, 0, 0];
    const spins: [number, number, number, number] = [0, 0, 0, 0];

    for (let i = 0; i < 4; i++) {
      const [lx, lz] = cornerLocal[i];
      const isFront = i < 2;
      const rTire = tireRadii[i];

      // Vertical force enters the chassis only through the suspension mount.
      addWorldForceAtBodyPoint(
        forceAccumulator,
        bodyToWorld,
        scale(cornerNormalsWorld[i], suspensionForces[i]),
        { x: lx, y: 0, z: lz }
      );
      // Exact sampled road contact position, transformed into the current body frame.
      const contactOffsetBody = inverseRotateVector(
        bodyToWorld,
        subtract(cornerContactPositions[i], this.rigidBody.positionWorld)
      );
      const contactVelocityBody = add(
        bodyVelocity,
        cross(angularVelocityBody, contactOffsetBody)
      );
      const contactVelocityWorld = rotateVector(bodyToWorld, contactVelocityBody);
      const steer = steerAngles[i];
      const rawWheelForwardWorld = rotateVector(bodyToWorld, {
        x: Math.sin(steer),
        y: 0,
        z: Math.cos(steer),
      });
      const surfaceNormalWorld = cornerNormalsWorld[i];
      const projectedForwardWorld = subtract(
        rawWheelForwardWorld,
        scale(surfaceNormalWorld, dot(rawWheelForwardWorld, surfaceNormalWorld))
      );
      const projectedWheelForward = normalize(projectedForwardWorld);
      const safeWheelForwardWorld =
        dot(projectedWheelForward, projectedWheelForward) > 0.5
          ? projectedWheelForward
          : normalize(rotateVector(bodyToWorld, { x: 0, y: 0, z: 1 }));
      const wheelLeftWorld = normalize(cross(surfaceNormalWorld, safeWheelForwardWorld));
      const vwFwd = dot(contactVelocityWorld, safeWheelForwardWorld);
      const vwLeft = dot(contactVelocityWorld, wheelLeftWorld);

      const wheelSurfaceSpeed = this.wheelOmega[i] * rTire;
      const denomSpeed = Math.max(2.5, Math.abs(vwFwd));
      const rawSlipRatio = clamp((wheelSurfaceSpeed - vwFwd) / denomSpeed, -1.2, 1.2);
      const rawSlipAngleRad = Math.atan2(vwLeft, Math.max(1.5, Math.abs(vwFwd)));
      const relaxedSlip = stepTireRelaxation(this.tireRelaxation[i], rawSlipRatio, rawSlipAngleRad, speedMps, dt);
      const slipRatio = relaxedSlip.slipRatio;
      const slipAngleRad = relaxedSlip.slipAngleRad;

      slipRatios[i] = slipRatio;
      slipAnglesDeg[i] = (slipAngleRad * 180) / Math.PI;

      const tireRes = evaluatePacejkaTire({
        compound: this.setup.tireCompound,
        weather: this.weather,
        surface: cornerSurface[i],
        normalLoadN: tireNormalLoads[i],
        slipRatio,
        slipAngleRad,
        camberRad: camberAngles[i],
        surfaceTempC: this.surfTemp[i],
        coreTempC: this.coreTemp[i],
        pressurePsi: this.tirePressure[i],
        wearPct: this.tireWear[i],
        speedMps,
        isRear: !isFront,
        surfaceFrictionCoefficient:
          cornerSurfaceMaterial[i]?.calibrationStatus === 'reference-calibrated' &&
          cornerSurfaceMaterial[i]?.physicalProperties?.dryFrictionCoefficient !== undefined
            ? cornerSurfaceMaterial[i]!.physicalProperties!.dryFrictionCoefficient! *
              (1 - (
                this.weather === 'wet' ? 1 :
                this.weather === 'damp' ? 0.5 : 0
              ) * (1 - (cornerSurfaceMaterial[i]!.physicalProperties!.wetGripRatio ?? 1)))
            : undefined,
        surfaceRollingResistanceCoefficient:
          cornerSurfaceMaterial[i]?.calibrationStatus === 'reference-calibrated'
            ? cornerSurfaceMaterial[i]?.physicalProperties?.rollingResistanceCoefficient
            : undefined,
      });

      if (isFront) {
        totalSelfAligningMz += tireRes.mz;
      }

      // Contact normal and combined-slip tyre forces form one world-space force.
      // Applying it at the contact point accumulates Fx, Fy, Fz and all chassis
      // moments through the same r x F operation.
      const fxTire = tireRes.fx - Math.sign(vwFwd) * tireRes.rollingDragN;
      const fyTire = tireRes.fy;
      const contactForceWorld = add(
        scale(safeWheelForwardWorld, fxTire),
        scale(wheelLeftWorld, fyTire)
      );
      addWorldForceAtBodyPoint(
        forceAccumulator,
        bodyToWorld,
        contactForceWorld,
        contactOffsetBody
      );
      addBodyTorque(
        forceAccumulator,
        inverseRotateVector(bodyToWorld, scale(surfaceNormalWorld, tireRes.mz))
      );

      // Wheel angular velocity update
      const driveTorque = i === 2 ? ptOut.torqueLeftNm : i === 3 ? ptOut.torqueRightNm : 0;
      let cornerBrakeNm =
        brakeInput * maxBrakeTotalNm * (isFront ? frontBrakeBias * 0.5 : (1 - frontBrakeBias) * 0.5);

      // ABS check
      if (this.assists.abs && brakeInput > 0.2 && slipRatio < -0.14 && vwFwd > 4) {
        cornerBrakeNm *= 0.35;
        absActive = true;
      }

      const brakeSign = this.wheelOmega[i] > 0.2 ? -1 : this.wheelOmega[i] < -0.2 ? 1 : 0;
      const netWheelTorque = driveTorque + brakeSign * cornerBrakeNm - fxTire * rTire;
      const reflectedInertia =
        !isFront && this.gear !== 0
          ? WHEEL_INERTIA + 0.10 * currentRatio * currentRatio * 0.5
          : WHEEL_INERTIA;
      this.wheelAngularAcceleration[i] = netWheelTorque / reflectedInertia;
      this.wheelOmega[i] += this.wheelAngularAcceleration[i] * dt;
      if (brakeInput > 0.3 && Math.abs(vwFwd) < 1.5 && Math.abs(this.wheelOmega[i]) < 2.0 && driveTorque < 100) {
        this.wheelOmega[i] = 0;
      }
      this.wheelRot[i] = (this.wheelRot[i] + this.wheelOmega[i] * dt) % (Math.PI * 2);

      // Lockup / wheelspin indicators
      lockups[i] = brakeInput > 0.1 && slipRatio < -0.18 && speedMps > 5 ? clamp((-slipRatio - 0.18) / 0.5, 0, 1) : 0;
      spins[i] = throttleCmd > 0.1 && slipRatio > 0.16 && speedMps > 3 ? clamp((slipRatio - 0.16) / 0.6, 0, 1) : 0;

      if (cornerSurface[i] === 'kerb' && cornerContacts[i] && speedMps > 5) {
        // Derive the tactile event from actual unsprung vertical acceleration;
        // do not synthesize a time-based rumble unrelated to the contact state.
        const wheelKerbShock = clamp(
          this.wheelVertical[i].accelerationMps2 / (GRAVITY * 5),
          -1,
          1
        );
        if (Math.abs(wheelKerbShock) > Math.abs(kerbFfbShock)) kerbFfbShock = wheelKerbShock;
        maxKerbRumble = Math.max(maxKerbRumble, Math.abs(wheelKerbShock));
      }
      const scrub = clamp((Math.hypot(slipRatio, Math.sin(slipAngleRad)) - 0.12) / 0.35, 0, 1);
      if (speedMps > 5) {
        maxTireScrub = Math.max(maxTireScrub, scrub);
      }

      // Thermal & wear update
      const coldPsi = isFront ? this.setup.frontTirePressurePsi : this.setup.rearTirePressurePsi;
      const therm = stepTireThermalsAndWear(
        dt,
        this.setup.tireCompound,
        this.weather,
        tireRes.frictionPowerW,
        cornerBrakeNm * Math.abs(this.wheelOmega[i]) * 0.12,
        speedMps,
        this.surfTemp[i],
        this.coreTemp[i],
        coldPsi,
        this.tireWear[i]
      );
      this.surfTemp[i] = therm.surfaceTempC;
      this.coreTemp[i] = therm.coreTempC;
      this.tirePressure[i] = therm.pressurePsi;
      this.tireWear[i] = therm.wearPct;
    }

    // Apply every aerodynamic component at its configured body-frame centre of
    // pressure. The existing accumulator adds each corresponding r × F moment.
    if (aero.relativeAirSpeedMps > 1e-6) {
      addBodyForce(
        forceAccumulator,
        { x: aero.dragForceBodyN[0], y: aero.dragForceBodyN[1], z: aero.dragForceBodyN[2] },
        { x: aero.dragCenterBodyM[0], y: aero.dragCenterBodyM[1], z: aero.dragCenterBodyM[2] }
      );
    }
    if (Math.abs(aero.sideForceN) > 1e-9) {
      addBodyForce(
        forceAccumulator,
        { x: aero.sideForceN, y: 0, z: 0 },
        { x: aero.sideForceCenterBodyM[0], y: aero.sideForceCenterBodyM[1], z: aero.sideForceCenterBodyM[2] }
      );
    }
    addBodyForce(
      forceAccumulator,
      { x: 0, y: -aero.frontWingDownforceN, z: 0 },
      { x: aero.frontWingCenterBodyM[0], y: aero.frontWingCenterBodyM[1], z: aero.frontWingCenterBodyM[2] }
    );
    addBodyForce(
      forceAccumulator,
      { x: 0, y: -aero.rearWingDownforceN, z: 0 },
      { x: aero.rearWingCenterBodyM[0], y: aero.rearWingCenterBodyM[1], z: aero.rearWingCenterBodyM[2] }
    );
    addBodyForce(
      forceAccumulator,
      { x: 0, y: -aero.bodyFrontDownforceN, z: 0 },
      { x: aero.bodyFrontCenterBodyM[0], y: aero.bodyFrontCenterBodyM[1], z: aero.bodyFrontCenterBodyM[2] }
    );
    addBodyForce(
      forceAccumulator,
      { x: 0, y: -aero.bodyRearDownforceN, z: 0 },
      { x: aero.bodyRearCenterBodyM[0], y: aero.bodyRearCenterBodyM[1], z: aero.bodyRearCenterBodyM[2] }
    );
    addBodyForce(
      forceAccumulator,
      { x: 0, y: -aero.floorFrontDownforceN, z: 0 },
      { x: aero.floorFrontCenterBodyM[0], y: aero.floorFrontCenterBodyM[1], z: aero.floorFrontCenterBodyM[2] }
    );
    addBodyForce(
      forceAccumulator,
      { x: 0, y: -aero.floorRearDownforceN, z: 0 },
      { x: aero.diffuserCenterBodyM[0], y: aero.diffuserCenterBodyM[1], z: aero.diffuserCenterBodyM[2] }
    );

    integrateRigidBody(this.rigidBody, forceAccumulator, dt);

    // Acceleration telemetry is projected into the body axes used by HUD/telemetry.
    const accelerationBody = inverseRotateVector(
      bodyToWorld,
      this.rigidBody.accelerationWorld
    );
    const aLong = accelerationBody.z;
    const aLat = accelerationBody.x;
    const aVert = accelerationBody.y;
    this.lastAccelLongG = aLong / GRAVITY;
    this.lastAccelLatG = aLat / GRAVITY;
    this.lastAccelVertG = aVert / GRAVITY;

    this.lastAccelLongG = aLong / GRAVITY;
    this.lastAccelLatG = aLat / GRAVITY;

    // Re-query the integrated chassis position so collision, session systems and
    // telemetry use one continuous track coordinate. The legacy barrier proxy
    // resolves an off-axis rigid-body impulse instead of teleporting the CG.
    let progressQuery = this.track.query(this.x, this.z, this.trackSampleHint, this.y);
    this.trackSampleHint = progressQuery.sampleIndex;
    if (this.sessionMode !== 'skidpad') {
      let collisionChangedState = false;
      if (this.obstacleIndex.obstacleCount > 0) {
        const obstacleContacts = this.obstacleIndex.resolveContacts(this.rigidBody, {
          vehicleHalfWidthM: Math.max(
            0.9,
            Math.max(this.carSpec.chassis.frontTrackM, this.carSpec.chassis.rearTrackM) * 0.5 + 0.18
          ),
          vehicleHalfHeightM: Math.max(0.5, this.carSpec.chassis.cgHeightM + 0.22),
          vehicleHalfLengthM: this.carSpec.chassis.wheelbaseM * 0.5 + 1.35,
          maxContacts: 3,
        });
        collisionChangedState = obstacleContacts.length > 0;
      } else {
        // Compatibility fallback only for provisional legacy layouts without
        // authored obstacle segments. Canonical obstacle data supersedes this
        // generic outer-wall proxy when it exists.
        const isStreetBarrier =
          this.track.spec.theme === 'street_night' ||
          this.track.spec.theme === 'street_day' ||
          this.track.spec.theme === 'harbor_monaco';
        const barrierContact = resolveTracksideBarrierProxyContact(
          this.rigidBody,
          progressQuery,
          { barrierHeightM: isStreetBarrier ? 1.45 : 1.1 }
        );
        collisionChangedState = Boolean(barrierContact?.applied);
      }
      if (collisionChangedState) {
        progressQuery = this.track.query(this.x, this.z, this.trackSampleHint, this.y);
        this.trackSampleHint = progressQuery.sampleIndex;
      }
    }
    const progressFrac = this.track.totalLengthM > 0
      ? progressQuery.distanceAlongTrackM / this.track.totalLengthM
      : 0;

    // DRS detection is a directed crossing of its configured track coordinate.
    // The resulting eligibility is available to the next 240 Hz force evaluation.
    if (progressQuery.inPitLane) {
      this.drsDetectionPassed = false;
    } else {
      const canonicalDrsZones = this.track.spec.canonicalLayout?.drsZones;
      if (canonicalDrsZones) {
        for (const zone of canonicalDrsZones) {
          const detectionS = zone.detection.distanceFraction * this.track.totalLengthM;
          const crossingDirection = zone.detection.crossingDirection === 'both'
            ? 'both'
            : zone.detection.crossingDirection;
          if (this.track.crossedLine(
            previousWorldX,
            previousWorldZ,
            this.x,
            this.z,
            detectionS,
            crossingDirection,
            previousWorldY,
            this.y
          )) {
            this.drsDetectionPassed = true;
          }
        }
      } else {
        for (const zone of this.track.spec.drsZones) {
          const detectionS = zone.detectionStartFrac * this.track.totalLengthM;
          if (this.track.crossedForwardLine(
            previousWorldX, previousWorldZ, this.x, this.z, detectionS, 0, previousWorldY, this.y
          )) {
            this.drsDetectionPassed = true;
          }
        }
      }
  
  
    }

    // Timing and track-limit evaluation use directed line crossings between the
    // previous and current physics states, not a progress-fraction tolerance.
    const canonicalSectors = this.track.spec.canonicalLayout?.sectors;
    const s1Frac = canonicalSectors?.[0]?.distanceFraction ?? this.track.spec.sectorSplits[0];
    const s2Frac = canonicalSectors?.[1]?.distanceFraction ?? this.track.spec.sectorSplits[1];
    const startFinishFrac =
      this.track.spec.canonicalLayout?.startFinish.distanceFraction ?? 0;
    if (this.sessionMode !== 'skidpad') {
      // Track-limit rule: invalidate only when all four wheel contact projections
      // are beyond the legal road/kerb envelope. The chassis overhang alone is
      // not a violation. This is a provisional all-four-tyres rule until explicit
      // per-layout white-line/kerb boundary definitions are authored.
      let outsideTyres = 0;
      for (let wheel = 0; wheel < 4; wheel++) {
        const contact = cornerContactPositions[wheel];
        const wheelQuery = this.track.query(contact.x, contact.z, this.trackSampleHint, contact.y);
        if (wheelQuery.offTrack && !wheelQuery.inPitLane) outsideTyres++;
      }
      if (outsideTyres === 4) {
        this.lapValid = false;
      }

      const s1Crossing = progressQuery.inPitLane ? null : this.track.crossedLine(
        previousWorldX, previousWorldZ, this.x, this.z, s1Frac * this.track.totalLengthM,
        canonicalSectors?.[0]?.crossingDirection ?? 'forward',
        previousWorldY, this.y
      );
      const s2Crossing = progressQuery.inPitLane ? null : this.track.crossedLine(
        previousWorldX, previousWorldZ, this.x, this.z, s2Frac * this.track.totalLengthM,
        canonicalSectors?.[1]?.crossingDirection ?? 'forward',
        previousWorldY, this.y
      );

      if (this.currentSector === 1 && s1Crossing) {
        const eventTimeS = this.currentLapTimeS - dt * (1 - s1Crossing.stepFraction);
        const s1Time = eventTimeS - this.sectorStartTimeS;
        this.sectorTimesS[0] = s1Time;
        if (this.lapValid && (this.bestSectorTimesS[0] === null || s1Time < this.bestSectorTimesS[0])) {
          this.bestSectorTimesS[0] = s1Time;
        }
        this.sectorStartTimeS = eventTimeS;
        this.currentSector = 2;
      } else if (this.currentSector === 2 && s2Crossing) {
        const eventTimeS = this.currentLapTimeS - dt * (1 - s2Crossing.stepFraction);
        const s2Time = eventTimeS - this.sectorStartTimeS;
        this.sectorTimesS[1] = s2Time;
        if (this.lapValid && (this.bestSectorTimesS[1] === null || s2Time < this.bestSectorTimesS[1])) {
          this.bestSectorTimesS[1] = s2Time;
        }
        this.sectorStartTimeS = eventTimeS;
        this.currentSector = 3;
      }

      const startFinishCrossing = progressQuery.inPitLane ? null : this.track.crossedLine(
        previousWorldX, previousWorldZ, this.x, this.z,
        startFinishFrac * this.track.totalLengthM,
        this.track.spec.canonicalLayout?.startFinish.crossingDirection ?? 'forward',
        previousWorldY,
        this.y
      );
      const lapEventTimeS = startFinishCrossing
        ? this.currentLapTimeS - dt * (1 - startFinishCrossing.stepFraction)
        : 0;

      if (startFinishCrossing && this.currentSector === 3 && lapEventTimeS > 12) {
        const s3Time = lapEventTimeS - this.sectorStartTimeS;
        this.sectorTimesS[2] = s3Time;
        if (this.lapValid && (this.bestSectorTimesS[2] === null || s3Time < this.bestSectorTimesS[2])) {
          this.bestSectorTimesS[2] = s3Time;
        }

        const lapTime = lapEventTimeS;
        this.lastLapTimeS = lapTime;
        const sectors: [number, number, number] = [
          this.sectorTimesS[0] ?? lapTime * 0.33,
          this.sectorTimesS[1] ?? lapTime * 0.34,
          s3Time,
        ];

        const record: LapRecord = {
          lapNumber: this.currentLap,
          lapTimeS: lapTime,
          sectors,
          valid: this.lapValid,
          compound: this.setup.tireCompound,
          samples: this.currentLapSamples,
        };

        if (this.lapValid && (this.bestLapTimeS === null || lapTime < this.bestLapTimeS)) {
          this.bestLapTimeS = lapTime;
          this.bestLapSamples = this.currentLapSamples;
        }

        if (this.completedLapCallback) {
          this.completedLapCallback(record);
        }

        // Preserve the fraction of this physics step after the line crossing.
        this.currentLap++;
        this.currentLapTimeS = dt * (1 - startFinishCrossing.stepFraction);
        this.sectorStartTimeS = 0;
        this.currentSector = 1;
        this.sectorTimesS = [null, null, null];
        this.lapValid = true;
        this.drsDetectionPassed = false;
        this.currentLapSamples = [];
      }
      this.prevProgressFrac = progressFrac;
    }

    // Record telemetry sample at 20Hz
    this.telemetrySampleAccum += dt;
    if (this.telemetrySampleAccum >= 0.05) {
      this.telemetrySampleAccum -= 0.05;
      if (this.currentLapSamples.length < 4000) {
        this.currentLapSamples.push({
          t: this.currentLapTimeS,
          distM: progressQuery.distanceAlongTrackM,
          speedKph: speedMps * 3.6,
          throttle: throttleCmd,
          brake: brakeInput,
          steer: effectiveSteer,
          gear: this.gear,
          rpm: ptOut.rpm,
          latG: this.lastAccelLatG,
          longG: this.lastAccelLongG,
        });
      }
    }

    // Delta to best lap (interpolated by distance)
    let deltaToBestS = 0;
    if (this.bestLapSamples.length > 5 && this.sessionMode !== 'skidpad') {
      const dist = progressQuery.distanceAlongTrackM;
      for (let k = 0; k < this.bestLapSamples.length - 1; k++) {
        if (this.bestLapSamples[k + 1].distM >= dist) {
          const s0 = this.bestLapSamples[k];
          const s1 = this.bestLapSamples[k + 1];
          const f = (dist - s0.distM) / Math.max(0.1, s1.distM - s0.distM);
          const bestTAtDist = s0.t + f * (s1.t - s0.t);
          deltaToBestS = this.currentLapTimeS - bestTAtDist;
          break;
        }
      }
    }

    // Steering feedback uses tyre self-aligning moment and lateral response.
    // The small kerb cue is driven by measured unsprung acceleration, not a
    // synthetic oscillator; its gain is a haptic scaling approximation.
    const ffbRaw =
      (totalSelfAligningMz / 480) +
      (this.lastAccelLatG * 0.14) +
      (kerbFfbShock * 0.035);
    const ffbTorqueNormalized = clamp(ffbRaw, -1, 1);

    this.buildSnapshot(
      speedMps,
      ptOut.rpm,
      throttleCmd,
      brakeInput,
      inputs.clutch,
      aero.downforceFrontN + aero.downforceRearN,
      aero.dragN,
      aero.aeroBalanceFrontPct,
      aero.floorBottoming,
      clamp(aero.porpoisingForceN / 2500, 0, 1),
      aero.dirtyAirIntensity,
      aero.wakeDragReductionN,
      cornerSurface,
      slipRatios,
      slipAnglesDeg,
      tireNormalLoads,
      rideHeightsMm,
      suspComp,
      lockups,
      spins,
      ptOut.ersDeploying,
      ptOut.manualOverrideActive,
      drsAvailable,
      tcActive,
      absActive,
      ffbTorqueNormalized,
      maxKerbRumble,
      maxTireScrub,
      anyBottoming ? clamp(speedMps / 75, 0.3, 1) : 0,
      ack.centerSteerRad,
      progressQuery.distanceAlongTrackM,
      progressFrac,
      progressQuery.lateralOffsetM,
      progressQuery.offTrack,
      progressQuery.inPitLane,
      progressQuery.pitBoxId,
      deltaToBestS,
      trafficOutput,
      suspVel,
      cornerContactPositions,
      cornerNormalsWorld,
      cornerContacts
    );

    return this.lastSnapshot;
  }

  private buildSnapshot(
    speedMps: number,
    rpm: number,
    throttleApplied: number,
    brakeApplied: number,
    clutchApplied: number,
    downforceN: number,
    dragN: number,
    aeroBalanceFrontPct: number,
    floorBottoming: boolean,
    porpoisingIntensity: number,
    dirtyAirFactor: number,
    slipstreamGainN: number,
    surfaces: [
      CarPhysicsSnapshot['tires'][0]['surface'],
      CarPhysicsSnapshot['tires'][0]['surface'],
      CarPhysicsSnapshot['tires'][0]['surface'],
      CarPhysicsSnapshot['tires'][0]['surface']
    ],
    slipRatios: [number, number, number, number],
    slipAnglesDeg: [number, number, number, number],
    loads: [number, number, number, number],
    rideHeightsMm: [number, number, number, number],
    suspComp: [number, number, number, number],
    lockups: [number, number, number, number],
    spins: [number, number, number, number],
    ersDeploying = false,
    manualOverrideActive = false,
    drsAvailable = false,
    tcActive = false,
    absActive = false,
    ffbTorqueNormalized = 0,
    kerbRumbleIntensity = 0,
    tireScrubIntensity = 0,
    bottomingIntensity = 0,
    frontWheelSteerRad = 0,
    distanceAlongTrackM = 0,
    trackProgressFrac = 0,
    lateralOffsetM = 0,
    offTrack = false,
    inPitLane = false,
    pitBoxId: string | undefined = undefined,
    deltaToBestS = 0,
    trafficCars: CarPhysicsSnapshot['trafficCars'] = [],
    suspensionVelocitiesMps: [number, number, number, number] = [0, 0, 0, 0],
    contactPositionsWorld: [Vector3, Vector3, Vector3, Vector3] = [
      { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 },
      { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 },
    ],
    contactNormalsWorld: [Vector3, Vector3, Vector3, Vector3] = [
      { x: 0, y: 1, z: 0 }, { x: 0, y: 1, z: 0 },
      { x: 0, y: 1, z: 0 }, { x: 0, y: 1, z: 0 },
    ],
    contactStates: [boolean, boolean, boolean, boolean] = [true, true, true, true]
  ): void {
    // Snapshot attitude is copied from the integrated authoritative quaternion.
    const orientation = this.rigidBody.orientationBodyToWorld;
    const qx = orientation.x;
    const qy = orientation.y;
    const qz = orientation.z;
    const qw = orientation.w;

    const batCap = Math.max(0.001, this.carSpec.powertrain.hybrid.batteryCapacityMj);

    this.lastSnapshot = {
      timestamp: Date.now(),
      simTime: this.simTime,
      pos: [this.x, this.y, this.z],
      quat: [qx, qy, qz, qw],
      vel: [this.vx, this.vy, this.vz],
      angVel: [this.rigidBody.angularVelocityBody.x, this.rigidBody.angularVelocityBody.y, this.rigidBody.angularVelocityBody.z],
      speedMps,
      speedKph: speedMps * 3.6,
      accelLongG: this.lastAccelLongG,
      accelLatG: this.lastAccelLatG,
      accelVertG: this.lastAccelVertG,
      yawRateRadS: this.yawRate,
      pitchRad: this.pitch,
      rollRad: this.roll,
      steerWheelAngleRad: this.smoothedSteer * Math.PI, // +/- 180 deg = 360 deg F1 wheel lock
      frontWheelSteerRad,
      rpm,
      gear: this.gear,
      throttleApplied,
      brakeApplied,
      clutchApplied,
      turboBoostBar: this.turboBoostBar,
      ersBatteryPct:
        this.carSpec.powertrain.hybrid.mode === 'none'
          ? 0
          : clamp((this.ersBatteryMj / batCap) * 100, 0, 100),
      ersDeploying,
      manualOverrideActive,
      drsActive: this.drsActive,
      drsAvailable,
      activeAeroXMode: this.activeAeroXMode,
      pitLimiterActive: this.pitLimiterActive,
      tcActive,
      absActive,
      aero: this.aeroTelemetry,
      downforceN,
      dragN,
      aeroBalanceFrontPct,
      floorBottoming,
      porpoisingIntensity,
      dirtyAirFactor,
      slipstreamGainN,
      tires: [0, 1, 2, 3].map((i) => ({
        slipRatio: slipRatios[i],
        slipAngleDeg: slipAnglesDeg[i],
        loadN: loads[i],
        surfaceTempC: this.surfTemp[i],
        coreTempC: this.coreTemp[i],
        pressurePsi: this.tirePressure[i],
        wearPct: this.tireWear[i],
        surface: surfaces[i],
        contact: contactStates[i],
        rideHeightMm: rideHeightsMm[i],
        suspensionCompressionM: suspComp[i],
        suspensionVelocityMps: suspensionVelocitiesMps[i],
        contactPositionWorld: [contactPositionsWorld[i].x, contactPositionsWorld[i].y, contactPositionsWorld[i].z],
        contactNormalWorld: [contactNormalsWorld[i].x, contactNormalsWorld[i].y, contactNormalsWorld[i].z],
        wheelAngularVelRadS: this.wheelOmega[i],
        wheelAngularAccelerationRadS2: this.wheelAngularAcceleration[i],
        lockup: lockups[i],
        spin: spins[i],
      })) as CarPhysicsSnapshot['tires'],
      wheelRotationsRad: [...this.wheelRot] as [number, number, number, number],
      trackProgressFrac,
      distanceAlongTrackM,
      lateralOffsetM,
      currentLap: this.currentLap,
      currentLapTimeS: this.currentLapTimeS,
      lastLapTimeS: this.lastLapTimeS,
      bestLapTimeS: this.bestLapTimeS,
      deltaToBestS,
      currentSector: this.currentSector,
      sectorTimesS: [...this.sectorTimesS] as [number | null, number | null, number | null],
      bestSectorTimesS: [...this.bestSectorTimesS] as [number | null, number | null, number | null],
      offTrack,
      inPitLane,
      inPitBox: pitBoxId !== undefined,
      pitBoxId,
      lapValid: this.lapValid,
      ffbTorqueNormalized,
      kerbRumbleIntensity,
      tireScrubIntensity,
      bottomingIntensity,
      shiftClunkTrigger: this.shiftClunkCounter,
      trafficCars,
    };
  }
}

export { TIRE_COMPOUNDS };
