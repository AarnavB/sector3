export type CarEraId =
  | '2026_spec'
  | '2024_ground_effect'
  | '2012_v8'
  | '2004_v10'
  | '1993_v12'
  | '1988_turbo';

export type TireCompoundId = 'soft' | 'medium' | 'hard' | 'inter' | 'wet';

export type WeatherCondition = 'dry' | 'damp' | 'wet';

export type TimeOfDay = 'dawn' | 'noon' | 'sunset' | 'night';

export type SessionMode = 'hotlap' | 'traffic' | 'skidpad';

export type CameraMode = 'cockpit' | 'tcam' | 'nose' | 'chase' | 'trackside';

export type SurfaceType = 'asphalt' | 'kerb' | 'grass' | 'gravel' | 'pit';

export type DifferentialType = 'open' | 'viscous' | 'locked';

export type GraphicsPresetId = 'ultra' | 'high' | 'medium' | 'low' | 'potato';

export type ReflectionQuality = 'off' | 'static' | 'dynamic';

export type AntialiasingMode = 'msaa' | 'fxaa' | 'off';

export type TractionControlMode = 'off' | 'medium' | 'full';

export type InputDeviceType = 'keyboard' | 'mouse' | 'gamepad' | 'wheel';

export interface GraphicsSettings {
  preset: GraphicsPresetId;
  resolutionScale: number; // 0.5 to 1.5
  shadowResolution: 0 | 512 | 1024 | 2048 | 4096;
  shadowDistance: number;
  reflectionQuality: ReflectionQuality;
  particleDensity: number; // 0 to 1
  tracksideLodDistance: number; // meters
  postProcessing: boolean;
  bloom: boolean;
  motionBlur: boolean;
  antialiasing: AntialiasingMode;
  fpsLimit: 0 | 30 | 60 | 120 | 144;
  showFpsOverlay: boolean;
  showHalo: boolean;
  renderRubberMarbles: boolean;
  heatShimmer: boolean;
}

export interface AssistSettings {
  tractionControl: TractionControlMode;
  abs: boolean;
  racingLine: 'off' | '2d' | '3d';
  autoShift: boolean;
  pitLimiter: boolean;
  steeringAssist: number; // 0 to 1
}

export interface KeyBindings {
  throttle: string;
  brake: string;
  steerLeft: string;
  steerRight: string;
  shiftUp: string;
  shiftDown: string;
  drsOrActiveAero: string;
  ersBoost: string;
  pitLimiter: string;
  cameraCycle: string;
  resetCar: string;
}

export interface WheelPedalCalibration {
  steeringLockDeg: number; // e.g., 360 for F1
  steeringDeadzone: number; // 0..0.15
  steeringLinearity: number; // 0.5..2.0 (gamma)
  throttleDeadzone: number;
  throttleGamma: number;
  brakeDeadzone: number;
  brakeGamma: number;
  clutchDeadzone: number;
  ffbGain: number; // 0..1.5
  ffbMinForce: number; // 0..0.2
  invertSteerAxis: boolean;
  invertThrottleAxis: boolean;
  invertBrakeAxis: boolean;
  steerAxisIndex: number;
  throttleAxisIndex: number;
  brakeAxisIndex: number;
  clutchAxisIndex: number;
}

export interface InputSettings {
  device: InputDeviceType;
  keyboardSteerSpeed: number; // 1.0 - 4.0
  keyboardTapSmoothing: number; // 0 - 1
  mouseSensitivity: number; // 0.3 - 2.5
  gamepadRumble: boolean;
  keyBindings: KeyBindings;
  calibration: WheelPedalCalibration;
}

export interface CarSetup {
  frontWingAngle: number; // degrees / clicks (0..40)
  rearWingAngle: number; // degrees / clicks (0..45)
  frontRideHeightMm: number; // mm
  rearRideHeightMm: number; // mm
  frontSpringRate: number; // N/mm
  rearSpringRate: number; // N/mm
  frontBumpDamping: number; // 0.3..2.0 multiplier
  frontReboundDamping: number;
  rearBumpDamping: number;
  rearReboundDamping: number;
  frontAntiRollBar: number; // N/mm equivalent
  rearAntiRollBar: number;
  frontCamberDeg: number; // negative e.g. -3.5
  rearCamberDeg: number; // negative e.g. -1.8
  frontToeDeg: number; // negative = toe out
  rearToeDeg: number; // positive = toe in
  diffType: DifferentialType;
  diffOnThrottle: number; // 10..100 %
  diffOffThrottle: number; // 10..100 %
  diffPreloadNm: number; // 0..200 Nm
  brakeBiasFront: number; // 50..68 %
  brakePressurePct: number; // 70..100 %
  tireCompound: TireCompoundId;
  frontTirePressurePsi: number; // 19..26 psi
  rearTirePressurePsi: number; // 17..24 psi
}

export interface PowertrainSpec {
  typeName: string;
  cylinders: 6 | 8 | 10 | 12;
  displacementLiters: number;
  firingOrder: number[];
  idleRpm: number;
  maxRpm: number;
  shiftRpm: number;
  peakIcePowerKw: number;
  torqueCurve: Array<[number, number]>; // [rpm, Nm]
  engineBrakingTorqueNm: number;
  turbo: {
    enabled: boolean;
    maxBoostBar: number;
    spoolRate: number; // 1/s (slower = more lag)
    lagFactor: number; // 0..1
    blowOffWhine: number; // 0..1
  };
  hybrid: {
    mode: 'none' | 'kers' | 'mgu_kh' | 'split_50_50';
    electricPowerKw: number;
    batteryCapacityMj: number;
    maxDeployPerLapMj: number;
    harvestBrakingEfficiency: number;
    manualOverrideBoostKw: number; // 2026 override mode
  };
  gearbox: {
    speeds: 6 | 7 | 8;
    seamless: boolean;
    shiftTimeMs: number;
    ratios: number[]; // length = speeds
    finalDrive: number;
  };
}

export interface AeroRideHeightMap {
  /** Monotonically increasing ride-height samples in millimetres. */
  frontRideHeightMm: number[];
  rearRideHeightMm: number[];
  /** Effective downforce coefficient areas (C × A, m²), indexed [front sample][rear sample]. */
  frontDownforceAreaM2: number[][];
  rearDownforceAreaM2: number[][];
}

export interface AeroCenterOfPressureSpec {
  /** Each point is metres from sprung-mass CG in body axes (+X left, +Y up, +Z forward). */
  frontWingBodyM?: [number, number, number];
  rearWingBodyM?: [number, number, number];
  floorFrontBodyM?: [number, number, number];
  diffuserBodyM?: [number, number, number];
  dragBodyM?: [number, number, number];
  sideForceBodyM?: [number, number, number];
}

export interface AeroDragAreaSpec {
  /** Optional legacy installation CdA split; if bodyCdA is omitted it uses the residual after wheel/cooling CdA. */
  bodyCdA?: number;
  exposedWheelsCdA?: number;
  coolingCdA?: number;
}

export interface AeroSpec {
  /** Legacy baseline total drag coefficient area in m² when dragAreas is absent. */
  baseDragAreaCdA: number;
  /** Positive effective coefficient area (C × A, m²) for baseline downforce. */
  baseLiftCoeffClA: number;
  /** Effective coefficient-area slope (m²/degree) at the configured wing angle. */
  frontWingClPerDeg: number;
  rearWingClPerDeg: number;
  wingCdPerDeg: number;
  groundEffect: {
    enabled: boolean;
    peakClA: number;
    optimalRideHeightMm: number;
    stallRideHeightMm: number;
    sensitivitySlope: number;
    /** Retained for old configuration compatibility; no artificial porpoising force is generated. */
    porpoisingTendency: number;
    /** Optional vehicle-specific measured or explicitly provisional 2D ride-height map. */
    rideHeightMap?: AeroRideHeightMap;
  };
  blownDiffuserFactor: number;
  activeAeroMode: 'none' | 'drs' | 'xz_active';
  drsDragReduction: number;
  drsRearDownforceReduction: number;
  xModeDragReduction: number;
  xModeDownforceReduction: number;
  aeroBalanceBaseFrontPct: number;
  dirtyAirSensitivity: number;
  /** Optional split of baseline drag area; absent means the legacy baseline remains unresolved. */
  dragAreas?: AeroDragAreaSpec;
  /** Optional centres of pressure relative to the sprung-mass CG. */
  centersOfPressure?: AeroCenterOfPressureSpec;
  /** Reference area (m²) and finite-wing induced-drag parameters. */
  referenceAreaM2?: number;
  effectiveAspectRatio?: number;
  oswaldEfficiency?: number;
  /** Optional side-force coefficient area (m²); fallback is provisional and documented. */
  sideForceAreaM2?: number;
}

export interface AeroEnvironment {
  airDensityKgM3: number;
  /** Wind velocity in world axes, m/s, using the same +X/+Y/+Z convention as the chassis. */
  windVelocityWorldMps: [number, number, number];
}

export interface AeroCenterOfPressureTelemetry {
  frontWingBodyM: [number, number, number];
  rearWingBodyM: [number, number, number];
  floorFrontBodyM: [number, number, number];
  diffuserBodyM: [number, number, number];
  dragBodyM: [number, number, number];
  sideForceBodyM: [number, number, number];
}

export interface AeroTelemetry {
  airDensityKgM3: number;
  dynamicPressurePa: number;
  dragForceBodyN: [number, number, number];
  relativeAirSpeedMps: number;
  relativeAirVelocityBodyMps: [number, number, number];
  downforceFrontN: number;
  downforceRearN: number;
  totalDownforceN: number;
  frontWingDownforceN: number;
  rearWingDownforceN: number;
  bodyFrontDownforceN: number;
  bodyRearDownforceN: number;
  floorFrontDownforceN: number;
  floorRearDownforceN: number;
  dragN: number;
  dragAreaCdA: number;
  bodyDragN: number;
  exposedWheelDragN: number;
  coolingDragN: number;
  wingDragN: number;
  inducedDragN: number;
  sideForceN: number;
  aeroBalanceFrontPct: number;
  frontRideHeightMm: number;
  rearRideHeightMm: number;
  floorPerformanceFront: number;
  floorPerformanceRear: number;
  drsDeployment: number;
  activeAeroDeployment: number;
  dirtyAirIntensity: number;
  dirtyAirFrontLoss: number;
  dirtyAirRearLoss: number;
  wakeDragReductionN: number;
  pitchMomentNm: number;
  rollMomentNm: number;
  yawMomentNm: number;
  centersOfPressure: AeroCenterOfPressureTelemetry;
}

export interface ChassisSpec {
  massKg: number; // including driver
  wheelbaseM: number;
  frontTrackM: number;
  rearTrackM: number;
  cgHeightM: number;
  weightDistFrontPct: number;
  inertiaYawKgM2: number; // about body +Y
  inertiaPitchKgM2: number; // about body +X
  inertiaRollKgM2: number; // about body +Z
  steeringMaxWheelAngleDeg: number;
  ackermannFactor: number; // 0..1
  casterDeg: number;
  trailM: number;
  tireRadiusFrontM: number;
  tireRadiusRearM: number;
  tireWidthFrontM: number;
  tireWidthRearM: number;
  hasHalo: boolean;
  groovedTires: boolean;
}

export interface CarVisualSpec {
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  liveryName: string;
  noseStyle: 'high' | 'low' | 'stepped' | 'sloped' | 'compact2026';
  rearWingStyle: 'wide_low' | 'tall_narrow' | 'curved_modern' | 'active_2026';
  sidepodStyle: 'slim_downwash' | 'undercut' | 'boxy_classic' | 'coke_bottle';
  wheelCovers: boolean;
  steeringWheelStyle: 'modern_oled' | 'v8_led' | 'v10_lcd' | 'classic_round';
}

export interface CarSpec {
  id: CarEraId;
  name: string;
  eraLabel: string;
  year: number;
  summary: string;
  chassis: ChassisSpec;
  aero: AeroSpec;
  powertrain: PowertrainSpec;
  defaultSetup: CarSetup;
  visual: CarVisualSpec;
  audio: {
    fundamentalHarmonics: number[];
    exhaustResonanceHz: number;
    exhaustQ: number;
    raspyFactor: number;
    whinePitchHz: number;
    whineGain: number;
  };
}

export type TrackVenueTheme =
  | 'desert_night'
  | 'street_night'
  | 'street_day'
  | 'park_city'
  | 'forest_hills'
  | 'coastal_dunes'
  | 'mountain_alpine'
  | 'stadium_flat'
  | 'harbor_monaco'
  | 'proving_ground';

export interface TrackNode {
  x: number;
  y: number; // elevation
  z: number;
  width: number;
  bankingDeg: number;
  camberDeg?: number;
  kerbLeft: boolean;
  kerbRight: boolean;
  runoffLeft: 'grass' | 'gravel' | 'tarmac';
  runoffRight: 'grass' | 'gravel' | 'tarmac';
  speedHintKph?: number;
}

export interface DrsZoneDef {
  id: string;
  detectionStartFrac: number; // 0..1
  zoneStartFrac: number;
  zoneEndFrac: number;
}

export interface TrackGeometryProvenance {
  /** How the source geometry was obtained; do not infer this from venue metadata. */
  method: 'surveyed' | 'open-geospatial' | 'official-reference' | 'manual-reconstruction' | 'synthetic-test' | 'custom-user';
  /** Confidence in the physical geometry, not in the circuit name or advertised lap length. */
  confidence: 'verified' | 'reconstructed' | 'provisional' | 'synthetic';
  sourceName: string;
  sourceUrl?: string;
  licence?: string;
  datasetVersion?: string;
  notes: string;
}

export type TrackBoundaryFeatureKind =
  | 'white-line'
  | 'kerb-edge'
  | 'grass-edge'
  | 'gravel-edge'
  | 'runoff-edge'
  | 'wall';

export type TrackObstacleKind =
  | 'concrete-wall'
  | 'armco'
  | 'tyre-barrier'
  | 'tecpro'
  | 'pit-wall'
  | 'fixed-obstacle';

export interface TrackSurfacePhysicalProperties {
  /** Dry peak friction coefficient; requires reference calibration before use. */
  dryFrictionCoefficient?: number;
  /** Ratio applied to dry friction when wet; requires calibration. */
  wetGripRatio?: number;
  rollingResistanceCoefficient?: number;
  roughnessRmsM?: number;
  waterRetentionFactor?: number;
  drainageCoefficient?: number;
  thermalConductivityWmK?: number;
}

export interface TrackSurfaceDefinition {
  id: string;
  type: SurfaceType;
  calibrationStatus: 'unvalidated' | 'reference-calibrated';
  physicalProperties?: TrackSurfacePhysicalProperties;
  notes: string;
}

export interface TrackCanonicalCentrelinePoint {
  id: string;
  x: number;
  y: number;
  z: number;
  leftWidthM: number;
  rightWidthM: number;
  bankingRad: number;
  camberRad: number;
  roadSurfaceId: string;
  kerbLeftProfileId?: string;
  kerbRightProfileId?: string;
  runoffLeftSurfaceId: string;
  runoffRightSurfaceId: string;
  speedHintKph?: number;
}

export interface TrackKerbProfile {
  id: string;
  shape: 'painted-flat' | 'raised-linear' | 'serrated' | 'aggressive-block';
  widthM: number;
  innerHeightM: number;
  outerHeightM: number;
  surfaceId: string;
  calibrationStatus: 'unvalidated' | 'reference-calibrated';
  notes: string;
}

export interface TrackBoundaryDefinition {
  id: string;
  side: 'left' | 'right';
  kind: TrackBoundaryFeatureKind;
  source: 'road-cross-section' | 'explicit-survey';
  notes: string;
}

export interface TrackObstacleSegment {
  id: string;
  kind: TrackObstacleKind;
  start: { x: number; y: number; z: number };
  end: { x: number; y: number; z: number };
  heightM: number;
  thicknessM: number;
  restitution: number;
  friction: number;
  deformable: boolean;
  source: 'surveyed' | 'manual-reconstruction' | 'custom-user';
}

export interface TrackLineReference {
  id: string;
  kind: 'start-finish' | 'sector' | 'drs-detection' | 'pit-entry' | 'pit-exit';
  /** Fraction of the compiled centreline arc length; runtime resolves this to metres. */
  distanceFraction: number;
  crossingDirection: 'forward' | 'reverse' | 'both';
}

export interface TrackDrsZoneReference {
  id: string;
  detection: TrackLineReference;
  zoneStartFraction: number;
  zoneEndFraction: number;
  /** True when the DRS zone intentionally covers the complete lap (legacy 0 -> 1). */
  coversEntireLap?: boolean;
  direction: 'forward' | 'reverse';
}

export interface TrackPitLaneConnector {
  id: string;
  kind: 'entry' | 'exit';
  /** Ordered travel path: main-track attachment -> pit lane for entry, pit lane -> main track for exit. */
  centreline: TrackCanonicalCentrelinePoint[];
  /** Main-track arc-length fraction at the connector's circuit attachment. */
  mainTrackDistanceFraction: number;
  /** Signed offset from the main-track centreline; positive is right of forward travel. */
  mainTrackLateralOffsetM: number;
}

export interface TrackPitBoxDefinition {
  id: string;
  /** Normalised arc-length position along the pit-lane centreline (not the connectors). */
  distanceFraction: number;
  /** Signed offset from the pit-lane centreline; positive is right of pit-lane travel. */
  lateralOffsetM: number;
  /** Box dimensions along / across the pit-lane direction. */
  lengthM: number;
  widthM: number;
  /** Heading adjustment relative to the local pit-lane tangent. */
  headingOffsetRad: number;
}

export interface TrackPitLaneGeometry {
  id: string;
  centreline: TrackCanonicalCentrelinePoint[];
  leftWidthM: number;
  rightWidthM: number;
  /** Stable references retained for external data compatibility; must match connector.id. */
  entryConnectorId: string;
  exitConnectorId: string;
  entryConnector: TrackPitLaneConnector;
  exitConnector: TrackPitLaneConnector;
  /** Deprecated ID mirror retained for old pit-box catalogue integrations. */
  pitBoxIds: string[];
  pitBoxes: TrackPitBoxDefinition[];
  speedLimitKph: number;
}

export interface TrackGridSlotDefinition {
  id: string;
  distanceFraction: number;
  lateralOffsetM: number;
  headingOffsetRad: number;
}

export interface CanonicalTrackLayout {
  schemaVersion: 1;
  layoutId: string;
  revision: number;
  units: 'metres-radians-seconds';
  coordinateSystem: 'right-handed-world-y-up';
  provenance: TrackGeometryProvenance;
  centreline: TrackCanonicalCentrelinePoint[];
  surfaceMaterials: TrackSurfaceDefinition[];
  kerbProfiles: TrackKerbProfile[];
  boundaries: TrackBoundaryDefinition[];
  obstacles: TrackObstacleSegment[];
  pitLane: TrackPitLaneGeometry | null;
  startFinish: TrackLineReference;
  sectors: TrackLineReference[];
  drsZones: TrackDrsZoneReference[];
  gridSlots: TrackGridSlotDefinition[];
}

export interface TrackSpec {
  /** Physical atmosphere for the session; visuals/weather alone do not set aero conditions. */
  aeroEnvironment?: AeroEnvironment;
  id: string;
  name: string;
  country: string;
  city: string;
  category: 'modern' | 'classic' | 'test';
  calendarRound?: number;
  lengthMeters: number;
  lapsDefault: number;
  defaultTimeOfDay: TimeOfDay;
  floodlights: boolean;
  theme: TrackVenueTheme;
  sectorSplits: [number, number]; // fractions e.g. [0.33, 0.67]
  drsZones: DrsZoneDef[];
  pitLaneEntryFrac: number;
  pitLaneExitFrac: number;
  pitSpeedLimitKph: number;
  lapRecordDisplay: string;
  nodes: TrackNode[];
  /** Canonical layout source. Optional only for compatibility with legacy custom tracks during migration. */
  canonicalLayout?: CanonicalTrackLayout;
  /** Provenance and confidence for the authoring geometry; required for verified catalogue data. */
  geometryProvenance?: TrackGeometryProvenance;
  sampledPoints?: TrackSamplePoint[];
}

export interface TrackSamplePoint {
  s: number; // arc length meters
  frac: number; // 0..1
  x: number;
  y: number;
  z: number;
  tx: number; // unit tangent
  ty: number;
  tz: number;
  nx: number; // unit right vector (lateral)
  ny: number;
  nz: number;
  ux: number; // unit surface up
  uy: number;
  uz: number;
  width: number;
  /** Optional asymmetric cross-section widths; fall back to width / 2 for legacy tracks. */
  leftWidthM?: number;
  rightWidthM?: number;
  /** Road cross-slope/camber in radians, applied with banking to the surface frame. */
  camberRad?: number;
  roadSurfaceId?: string;
  kerbLeftProfileId?: string;
  kerbRightProfileId?: string;
  kerbLeftSurfaceId?: string;
  kerbRightSurfaceId?: string;
  runoffLeftSurfaceId?: string;
  runoffRightSurfaceId?: string;
  bankingRad: number;
  curvature: number;
  kerbLeft: boolean;
  kerbRight: boolean;
  runoffLeft: 'grass' | 'gravel' | 'tarmac';
  runoffRight: 'grass' | 'gravel' | 'tarmac';
  targetSpeedMps: number;
}

export interface TireTelemetry {
  slipRatio: number;
  slipAngleDeg: number;
  loadN: number;
  surfaceTempC: number;
  coreTempC: number;
  pressurePsi: number;
  wearPct: number; // 0 = fresh, 100 = worn out
  surface: SurfaceType;
  contact?: boolean; // false when suspension is at full droop and the tyre is airborne
  rideHeightMm: number;
  suspensionCompressionM: number;
  suspensionVelocityMps: number;
  contactPositionWorld: [number, number, number];
  contactNormalWorld: [number, number, number];
  wheelAngularVelRadS: number;
  wheelAngularAccelerationRadS2: number;
  lockup: number; // 0..1
  spin: number; // 0..1
}

export interface CarPhysicsSnapshot {
  timestamp: number;
  simTime: number;
  // World transform
  pos: [number, number, number];
  quat: [number, number, number, number]; // body-to-world x, y, z, w
  vel: [number, number, number]; // world-space m/s
  angVel: [number, number, number]; // body-frame rad/s: +X pitch, +Y yaw, +Z roll
  // Local dynamics
  speedMps: number;
  speedKph: number;
  accelLongG: number;
  accelLatG: number;
  accelVertG: number;
  yawRateRadS: number;
  pitchRad: number;
  rollRad: number;
  steerWheelAngleRad: number;
  frontWheelSteerRad: number;
  // Powertrain
  rpm: number;
  gear: number; // -1 = R, 0 = N, 1..8
  throttleApplied: number;
  brakeApplied: number;
  clutchApplied: number;
  turboBoostBar: number;
  ersBatteryPct: number;
  ersDeploying: boolean;
  manualOverrideActive: boolean;
  drsActive: boolean;
  drsAvailable: boolean;
  activeAeroXMode: boolean;
  pitLimiterActive: boolean;
  tcActive: boolean;
  absActive: boolean;
  // Aero: top-level legacy values remain available; component diagnostics are authoritative here.
  aero: AeroTelemetry;
  downforceN: number;
  dragN: number;
  aeroBalanceFrontPct: number;
  floorBottoming: boolean;
  porpoisingIntensity: number;
  dirtyAirFactor: number; // 0 = clean, 1 = heavy wake
  slipstreamGainN: number;
  // 4 corners: FL, FR, RL, RR
  tires: [TireTelemetry, TireTelemetry, TireTelemetry, TireTelemetry];
  wheelRotationsRad: [number, number, number, number];
  // Track / Timing
  trackProgressFrac: number;
  distanceAlongTrackM: number;
  lateralOffsetM: number;
  currentLap: number;
  currentLapTimeS: number;
  lastLapTimeS: number | null;
  bestLapTimeS: number | null;
  deltaToBestS: number;
  currentSector: 1 | 2 | 3;
  sectorTimesS: [number | null, number | null, number | null];
  bestSectorTimesS: [number | null, number | null, number | null];
  offTrack: boolean;
  inPitLane: boolean;
  /** True while the chassis reference point occupies an authored pit-box rectangle. */
  inPitBox?: boolean;
  pitBoxId?: string;
  lapValid: boolean;
  // FFB & Audio signals
  ffbTorqueNormalized: number; // -1..1
  kerbRumbleIntensity: number; // 0..1
  tireScrubIntensity: number; // 0..1
  bottomingIntensity: number; // 0..1
  shiftClunkTrigger: number; // incrementing counter
  // Traffic AI cars (for slipstream / dirty air)
  trafficCars: Array<{
    id: number;
    pos: [number, number, number];
    quat: [number, number, number, number];
    speedKph: number;
    progressFrac: number;
    color: string;
  }>;
}

export interface TelemetrySample {
  t: number;
  distM: number;
  speedKph: number;
  throttle: number;
  brake: number;
  steer: number;
  gear: number;
  rpm: number;
  latG: number;
  longG: number;
}

export interface LapRecord {
  lapNumber: number;
  lapTimeS: number;
  sectors: [number, number, number];
  valid: boolean;
  compound: TireCompoundId;
  samples: TelemetrySample[];
}

export interface ControlInputs {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (right) to +1 (left) or standard convention; we'll document clearly
  clutch: number; // 0..1
  shiftUp: boolean;
  shiftDown: boolean;
  drsToggle: boolean;
  ersBoost: boolean;
  pitLimiterToggle: boolean;
}
