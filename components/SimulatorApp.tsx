'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CAR_SPECS } from '@/data/cars';
import { TRACK_SPECS } from '@/data/tracks';
import { SoundEngine } from '@/engine/audio/SoundEngine';
import { GRAPHICS_PRESETS } from '@/engine/graphics/presets';
import {
  createRenderSnapshot,
  createSnapshotHistory,
  type SnapshotHistory,
  type RenderSnapshot,
} from '@/engine/graphics/snapshotInterpolation';
import { DEFAULT_INPUT_SETTINGS, InputManager } from '@/engine/input/InputManager';
import type { WorkerInboundMessage } from '@/engine/physics/physics.worker';
import {
  AssistSettings,
  CameraMode,
  CarEraId,
  CarPhysicsSnapshot,
  CarSetup,
  GraphicsSettings,
  InputSettings,
  LapRecord,
  SessionMode,
  TimeOfDay,
  WeatherCondition,
} from '@/engine/types';
import { F1Hud } from './hud/F1Hud';
import { ControlsModal } from './menus/ControlsModal';
import { GraphicsSettingsModal } from './menus/GraphicsSettingsModal';
import { MainSelector } from './menus/MainSelector';
import { SetupGarage } from './menus/SetupGarage';
import { TelemetryViewer } from './menus/TelemetryViewer';
import { RaceCanvas } from './scene/RaceCanvas';

const CAMERA_ORDER: CameraMode[] = ['chase', 'tcam', 'cockpit', 'nose', 'trackside'];

export const SimulatorApp: React.FC = () => {
  const [selectedCarId, setSelectedCarId] = useState<CarEraId>('2024_ground_effect');
  const [selectedTrackId, setSelectedTrackId] = useState<string>('spa');
  const [weather, setWeather] = useState<WeatherCondition>('dry');
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>('noon');
  const [sessionMode, setSessionMode] = useState<SessionMode>('hotlap');

  const [setup, setSetup] = useState<CarSetup>(() => ({ ...CAR_SPECS['2024_ground_effect'].defaultSetup }));
  const [graphics, setGraphics] = useState<GraphicsSettings>(() => ({ ...GRAPHICS_PRESETS.high }));
  const [inputSettings, setInputSettings] = useState<InputSettings>(() => ({ ...DEFAULT_INPUT_SETTINGS }));
  const [assists, setAssists] = useState<AssistSettings>({
    tractionControl: 'medium',
    abs: true,
    racingLine: '3d',
    autoShift: true,
    pitLimiter: false,
    steeringAssist: 0.15,
  });

  const [cameraMode, setCameraMode] = useState<CameraMode>('tcam');
  const [inMenu, setInMenu] = useState<boolean>(true);
  const [modal, setModal] = useState<'none' | 'garage' | 'graphics' | 'controls' | 'telemetry'>('none');
  const [muted, setMuted] = useState<boolean>(false);

  const [hudSnapshot, setHudSnapshot] = useState<CarPhysicsSnapshot | null>(null);
  const [completedLaps, setCompletedLaps] = useState<LapRecord[]>([]);
  const [fps, setFps] = useState<number>(60);
  const [frameTimeMs, setFrameTimeMs] = useState<number>(16.7);

  // Authoritative simulation snapshot remains the source for HUD, audio and FFB.
  const snapshotRef = useRef<CarPhysicsSnapshot | null>(null);
  // Rendering consumes a separate, delayed interpolation timeline.
  const snapshotHistoryRef = useRef<SnapshotHistory>(createSnapshotHistory());
  const renderSnapshotRef = useRef<RenderSnapshot | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const soundRef = useRef<SoundEngine | null>(null);
  const inputRef = useRef<InputManager | null>(null);

  const carSpec = useMemo(() => CAR_SPECS[selectedCarId], [selectedCarId]);
  const trackSpec = useMemo(() => TRACK_SPECS[selectedTrackId] ?? TRACK_SPECS['spa'], [selectedTrackId]);

  const postToWorker = useCallback((msg: WorkerInboundMessage) => {
    workerRef.current?.postMessage(msg);
  }, []);

  const clearRenderSnapshotHistory = useCallback(() => {
    snapshotHistoryRef.current = createSnapshotHistory();
    renderSnapshotRef.current = null;
  }, []);

  // Initialize 240Hz Physics Web Worker, Audio, and Input Manager
  useEffect(() => {
    const sound = new SoundEngine(CAR_SPECS['2024_ground_effect']);
    soundRef.current = sound;

    const input = new InputManager(DEFAULT_INPUT_SETTINGS);
    inputRef.current = input;
    const detachInput = input.attach();

    const worker = new Worker(
      new URL('../engine/physics/physics.worker.ts', import.meta.url),
      { type: 'module' }
    );
    workerRef.current = worker;

    let lastHudUpdate = 0;
    worker.onmessage = (evt: MessageEvent<{ type: string; snapshot?: CarPhysicsSnapshot; lap?: LapRecord }>) => {
      if (evt.data.type === 'snapshot' && evt.data.snapshot) {
        const snapshot = evt.data.snapshot;
        const now = performance.now();
        const history = snapshotHistoryRef.current;

        // Reset interpolation across a simulation-time rewind (e.g. a full reset).
        if (!history.current || snapshot.simTime < history.current.simTime) {
          history.previous = snapshot;
          history.current = snapshot;
          history.previousReceivedAtMs = now - 1000 / 120;
          history.currentReceivedAtMs = now;
          renderSnapshotRef.current = createRenderSnapshot(snapshot);
        } else if (snapshot !== history.current) {
          history.previous = history.current;
          history.previousReceivedAtMs = history.currentReceivedAtMs;
          history.current = snapshot;
          history.currentReceivedAtMs = now;
        }

        snapshotRef.current = snapshot;
        if (now - lastHudUpdate >= 33) {
          lastHudUpdate = now;
          setHudSnapshot(evt.data.snapshot);
        }
      } else if (evt.data.type === 'lapCompleted' && evt.data.lap) {
        const lap = evt.data.lap;
        setCompletedLaps((prev) => [...prev, lap]);
      }
    };

    worker.postMessage({
      type: 'init',
      carSpec: CAR_SPECS['2024_ground_effect'],
      trackSpec: TRACK_SPECS['spa'],
      weather: 'dry',
      sessionMode: 'hotlap',
      assists: {
        tractionControl: 'medium',
        abs: true,
        racingLine: '3d',
        autoShift: true,
        pitLimiter: false,
        steeringAssist: 0.15,
      },
    } satisfies WorkerInboundMessage);

    return () => {
      detachInput();
      worker.terminate();
      sound.dispose();
    };
  }, []);

  // Wire InputManager callbacks
  useEffect(() => {
    if (!inputRef.current) return;
    inputRef.current.onCameraCycle = () => {
      setCameraMode((prev) => CAMERA_ORDER[(CAMERA_ORDER.indexOf(prev) + 1) % CAMERA_ORDER.length]);
    };
    inputRef.current.onResetCar = () => {
      clearRenderSnapshotHistory();
      postToWorker({ type: 'reset', startSpeedMps: 0 });
    };
  }, [postToWorker, clearRenderSnapshotHistory]);

  // Input polling & Audio/FFB rAF loop
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    const loop = () => {
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const paused = inMenu || modal !== 'none';
      const snap = snapshotRef.current;

      if (!paused && inputRef.current) {
        const ctrl = inputRef.current.poll(dt, snap?.speedKph ?? 0);
        postToWorker({ type: 'inputs', inputs: ctrl });

        if (snap) {
          soundRef.current?.update(snap, false);
          const maxLock = Math.max(...snap.tires.map((t) => t.lockup));
          inputRef.current.sendForceFeedback(
            snap.ffbTorqueNormalized,
            snap.kerbRumbleIntensity,
            maxLock
          );
        }
      } else if (snap) {
        soundRef.current?.update(snap, true);
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [inMenu, modal, postToWorker]);

  // Pause physics worker when in menu or modal
  useEffect(() => {
    postToWorker({ type: 'pause', paused: inMenu || modal !== 'none' });
  }, [inMenu, modal, postToWorker]);

  const handleSelectCar = (id: CarEraId) => {
    clearRenderSnapshotHistory();
    setSelectedCarId(id);
    const nextSpec = CAR_SPECS[id];
    const nextSetup = {
      ...nextSpec.defaultSetup,
      tireCompound: weather === 'wet' ? 'wet' : weather === 'damp' ? 'inter' : nextSpec.defaultSetup.tireCompound,
    };
    setSetup(nextSetup);
    soundRef.current?.setCarSpec(nextSpec);
    postToWorker({ type: 'setCar', carSpec: nextSpec, setup: nextSetup });
  };

  const handleSelectTrack = (id: string) => {
    clearRenderSnapshotHistory();
    setSelectedTrackId(id);
    const tr = TRACK_SPECS[id];
    if (tr) {
      setTimeOfDay(tr.defaultTimeOfDay);
      const nextMode: SessionMode = id === 'skidpad' ? 'skidpad' : sessionMode === 'skidpad' ? 'hotlap' : sessionMode;
      setSessionMode(nextMode);
      setCompletedLaps([]);
      postToWorker({ type: 'setTrack', trackSpec: tr, sessionMode: nextMode });
    }
  };

  const handleSetSessionMode = (mode: SessionMode) => {
    clearRenderSnapshotHistory();
    setSessionMode(mode);
    if (mode === 'skidpad') {
      setSelectedTrackId('skidpad');
      postToWorker({ type: 'setTrack', trackSpec: TRACK_SPECS['skidpad'], sessionMode: 'skidpad' });
    } else {
      const targetTrack = selectedTrackId === 'skidpad' ? TRACK_SPECS['spa'] : trackSpec;
      if (selectedTrackId === 'skidpad') setSelectedTrackId('spa');
      postToWorker({ type: 'setTrack', trackSpec: targetTrack, sessionMode: mode });
    }
  };

  const handleSetWeather = (w: WeatherCondition) => {
    setWeather(w);
    postToWorker({ type: 'setWeather', weather: w });
    const autoCompound = w === 'wet' ? 'wet' : w === 'damp' ? 'inter' : 'soft';
    const nextSetup = { ...setup, tireCompound: autoCompound } as CarSetup;
    setSetup(nextSetup);
    postToWorker({ type: 'setSetup', setup: nextSetup });
  };

  const handleChangeSetup = (next: CarSetup) => {
    setSetup(next);
    postToWorker({ type: 'setSetup', setup: next });
  };

  const handleChangeAssists = (next: AssistSettings) => {
    setAssists(next);
    postToWorker({ type: 'setAssists', assists: next });
  };

  const handleChangeInputs = (next: InputSettings) => {
    setInputSettings(next);
    inputRef.current?.setSettings(next);
  };

  const handleStartDrive = async () => {
    await soundRef.current?.init();
    setInMenu(false);
    setModal('none');
  };

  const handleToggleMute = async () => {
    await soundRef.current?.init();
    const next = !muted;
    setMuted(next);
    soundRef.current?.setMuted(next);
  };

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-f1-dark">
      {/* 3D WebGL2 Canvas */}
      <RaceCanvas
        carSpec={carSpec}
        trackSpec={trackSpec}
        weather={weather}
        timeOfDay={timeOfDay}
        cameraMode={cameraMode}
        graphics={graphics}
        assists={assists}
        renderSnapshotRef={renderSnapshotRef}
        snapshotHistoryRef={snapshotHistoryRef}
        onFpsSample={(f, ms) => {
          setFps(f);
          setFrameTimeMs(ms);
        }}
      />

      {/* Live Driving HUD */}
      {!inMenu && (
        <F1Hud
          snapshot={hudSnapshot}
          carSpec={carSpec}
          trackSpec={trackSpec}
          compound={setup.tireCompound}
          cameraMode={cameraMode}
          sessionMode={sessionMode}
          graphics={graphics}
          fps={fps}
          frameTimeMs={frameTimeMs}
          muted={muted}
          onToggleMute={handleToggleMute}
          onCycleCamera={() =>
            setCameraMode((prev) => CAMERA_ORDER[(CAMERA_ORDER.indexOf(prev) + 1) % CAMERA_ORDER.length])
          }
          onResetCar={() => {
            clearRenderSnapshotHistory();
            postToWorker({ type: 'reset', startSpeedMps: 0 });
          }}
          onOpenGarage={() => setModal('garage')}
          onOpenGraphics={() => setModal('graphics')}
          onOpenControls={() => setModal('controls')}
          onOpenTelemetry={() => setModal('telemetry')}
          onOpenMenu={() => setInMenu(true)}
        />
      )}

      {/* Paddock Launcher Menu */}
      {inMenu && modal === 'none' && (
        <MainSelector
          selectedCarId={selectedCarId}
          selectedTrackId={selectedTrackId}
          weather={weather}
          timeOfDay={timeOfDay}
          sessionMode={sessionMode}
          onSelectCar={handleSelectCar}
          onSelectTrack={handleSelectTrack}
          onSetWeather={handleSetWeather}
          onSetTimeOfDay={setTimeOfDay}
          onSetSessionMode={handleSetSessionMode}
          onOpenGarage={() => setModal('garage')}
          onOpenGraphics={() => setModal('graphics')}
          onOpenControls={() => setModal('controls')}
          onStartDrive={handleStartDrive}
        />
      )}

      {/* Modals */}
      {modal === 'garage' && (
        <SetupGarage
          carSpec={carSpec}
          setup={setup}
          onChange={handleChangeSetup}
          onClose={() => setModal('none')}
        />
      )}

      {modal === 'graphics' && (
        <GraphicsSettingsModal
          settings={graphics}
          onChange={setGraphics}
          onClose={() => setModal('none')}
        />
      )}

      {modal === 'controls' && (
        <ControlsModal
          inputSettings={inputSettings}
          assists={assists}
          onChangeInputs={handleChangeInputs}
          onChangeAssists={handleChangeAssists}
          onConnectWebHID={async () => (inputRef.current ? inputRef.current.connectWebHIDWheel() : null)}
          onClose={() => setModal('none')}
        />
      )}

      {modal === 'telemetry' && (
        <TelemetryViewer
          laps={completedLaps}
          snapshot={hudSnapshot}
          onClose={() => setModal('none')}
        />
      )}
    </main>
  );
};
