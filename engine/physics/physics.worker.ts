import {
  AeroEnvironment,
  AssistSettings,
  CarSetup,
  CarSpec,
  ControlInputs,
  LapRecord,
  SessionMode,
  TrackSpec,
  WeatherCondition,
} from '../types';
import { FIXED_DT, VehicleDynamicsEngine } from './vehicleDynamics';

export type WorkerInboundMessage =
  | {
      type: 'init';
      carSpec: CarSpec;
      trackSpec: TrackSpec;
      weather: WeatherCondition;
      sessionMode: SessionMode;
      assists: AssistSettings;
    }
  | { type: 'setCar'; carSpec: CarSpec; setup?: CarSetup }
  | { type: 'setSetup'; setup: CarSetup }
  | { type: 'setTrack'; trackSpec: TrackSpec; sessionMode: SessionMode }
  | { type: 'setWeather'; weather: WeatherCondition }
  | { type: 'setAeroEnvironment'; environment: AeroEnvironment }
  | { type: 'setAssists'; assists: AssistSettings }
  | { type: 'inputs'; inputs: ControlInputs }
  | { type: 'reset'; startSpeedMps?: number }
  | { type: 'pause'; paused: boolean };

let engine: VehicleDynamicsEngine | null = null;
let paused = false;
let latestInputs: ControlInputs = {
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

let accumulator = 0;
let lastWallTime = performance.now();
let snapshotCounter = 0;

function onLapCompleted(lap: LapRecord) {
  self.postMessage({ type: 'lapCompleted', lap });
}

function tickLoop() {
  const now = performance.now();
  const frameDt = Math.min(0.05, (now - lastWallTime) / 1000);
  lastWallTime = now;

  if (engine && !paused) {
    accumulator += frameDt;
    let steps = 0;
    while (accumulator >= FIXED_DT && steps < 12) {
      engine.step(latestInputs, FIXED_DT);
      accumulator -= FIXED_DT;
      steps++;
      snapshotCounter++;
      // Emit snapshot at 120Hz (every 2nd 240Hz physics step) for smooth interpolation
      if (snapshotCounter % 2 === 0) {
        self.postMessage({
          type: 'snapshot',
          snapshot: engine.getSnapshot(),
        });
      }
    }
  }
}

// 4ms timer drives the 240Hz accumulator reliably in Web Worker
setInterval(tickLoop, 4);

self.onmessage = (event: MessageEvent<WorkerInboundMessage>) => {
  const msg = event.data;
  switch (msg.type) {
    case 'init': {
      engine = new VehicleDynamicsEngine(
        msg.carSpec,
        msg.trackSpec,
        msg.weather,
        msg.sessionMode,
        msg.assists,
        onLapCompleted
      );
      lastWallTime = performance.now();
      accumulator = 0;
      self.postMessage({ type: 'snapshot', snapshot: engine.getSnapshot() });
      break;
    }
    case 'setCar': {
      engine?.setCarSpec(msg.carSpec, msg.setup);
      if (engine) self.postMessage({ type: 'snapshot', snapshot: engine.getSnapshot() });
      break;
    }
    case 'setSetup': {
      engine?.setSetup(msg.setup);
      break;
    }
    case 'setTrack': {
      engine?.setTrack(msg.trackSpec, msg.sessionMode);
      if (engine) self.postMessage({ type: 'snapshot', snapshot: engine.getSnapshot() });
      break;
    }
    case 'setWeather': {
      engine?.setWeather(msg.weather);
      break;
    }
    case 'setAeroEnvironment': {
      engine?.setAeroEnvironment(msg.environment);
      break;
    }
    case 'setAssists': {
      engine?.setAssists(msg.assists);
      break;
    }
    case 'inputs': {
      latestInputs = msg.inputs;
      break;
    }
    case 'reset': {
      engine?.resetCar(msg.startSpeedMps ?? 0);
      if (engine) self.postMessage({ type: 'snapshot', snapshot: engine.getSnapshot() });
      break;
    }
    case 'pause': {
      paused = msg.paused;
      lastWallTime = performance.now();
      break;
    }
  }
};
