'use client';

import React, { useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Environment, Sky, Stars } from '@react-three/drei';
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing';
import * as THREE from 'three';
import {
  AssistSettings,
  CameraMode,
  CarSpec,
  GraphicsSettings,
  TimeOfDay,
  TrackSpec,
  WeatherCondition,
} from '@/engine/types';
import {
  calculateInterpolationAlpha,
  createRenderSnapshot,
  interpolateRenderSnapshot,
  type RenderSnapshot,
  type SnapshotHistory,
} from '@/engine/graphics/snapshotInterpolation';
import { CameraRig } from './CameraRig';
import { ProceduralF1Car } from './ProceduralF1Car';
import { ProceduralTrack } from './ProceduralTrack';

interface RaceCanvasProps {
  carSpec: CarSpec;
  trackSpec: TrackSpec;
  weather: WeatherCondition;
  timeOfDay: TimeOfDay;
  cameraMode: CameraMode;
  graphics: GraphicsSettings;
  assists: AssistSettings;
  renderSnapshotRef: React.MutableRefObject<RenderSnapshot | null>;
  snapshotHistoryRef: React.MutableRefObject<SnapshotHistory>;
  onFpsSample: (fps: number, frameTimeMs: number) => void;
}

const FpsSampler: React.FC<{
  onFpsSample: (fps: number, frameTimeMs: number) => void;
}> = ({ onFpsSample }) => {
  const frames = useRef(0);
  const accum = useRef(0);

  useFrame((_, delta) => {
    frames.current++;
    accum.current += delta;
    if (accum.current >= 0.5) {
      const fps = frames.current / accum.current;
      const ft = (accum.current / frames.current) * 1000;
      onFpsSample(Math.round(fps), Number(ft.toFixed(1)));
      frames.current = 0;
      accum.current = 0;
    }
  });
  return null;
};

const TrafficCarsRenderer: React.FC<{
  snapshotRef: React.MutableRefObject<RenderSnapshot | null>;
}> = ({ snapshotRef }) => {
  const refs = useRef<Array<THREE.Group | null>>([]);

  useFrame(() => {
    const snap = snapshotRef.current;
    if (!snap) return;
    snap.trafficCars.forEach((tc, i) => {
      const grp = refs.current[i];
      if (!grp) return;
      grp.position.set(tc.pos[0], tc.pos[1] + 0.12, tc.pos[2]);
      grp.quaternion.set(tc.quat[0], tc.quat[1], tc.quat[2], tc.quat[3]);
    });
  });

  return (
    <>
      {[0, 1, 2].map((idx) => (
        <group
          key={idx}
          ref={(el) => {
            refs.current[idx] = el;
          }}
        >
          <mesh position={[0, 0.28, 0]} castShadow>
            <boxGeometry args={[0.9, 0.38, 4.4]} />
            <meshStandardMaterial
              color={idx === 0 ? '#00D2BE' : idx === 1 ? '#FF8000' : '#DC0000'}
              metalness={0.5}
              roughness={0.25}
            />
          </mesh>
          <mesh position={[0, 0.14, 2.2]}>
            <boxGeometry args={[1.85, 0.05, 0.45]} />
            <meshStandardMaterial color="#181a1f" />
          </mesh>
          <mesh position={[0, 0.85, -2.1]}>
            <boxGeometry args={[1.0, 0.12, 0.35]} />
            <meshStandardMaterial color="#181a1f" />
          </mesh>
        </group>
      ))}
    </>
  );
};

const SnapshotInterpolationDriver: React.FC<{
  historyRef: React.MutableRefObject<SnapshotHistory>;
  renderSnapshotRef: React.MutableRefObject<RenderSnapshot | null>;
}> = ({ historyRef, renderSnapshotRef }) => {
  const outputRef = useRef<RenderSnapshot | null>(null);

  useFrame(() => {
    const history = historyRef.current;
    const current = history.current;
    if (!current) return;

    if (!history.previous || renderSnapshotRef.current === null || !outputRef.current) {
      outputRef.current = createRenderSnapshot(current);
      renderSnapshotRef.current = outputRef.current;
      return;
    }

    const alpha = calculateInterpolationAlpha(
      history.previousReceivedAtMs,
      history.currentReceivedAtMs,
      performance.now()
    );
    interpolateRenderSnapshot(history.previous, current, alpha, outputRef.current);
    renderSnapshotRef.current = outputRef.current;
  });

  return null;
};

export const RaceCanvas: React.FC<RaceCanvasProps> = ({
  carSpec,
  trackSpec,
  weather,
  timeOfDay,
  cameraMode,
  graphics,
  assists,
  renderSnapshotRef,
  snapshotHistoryRef,
  onFpsSample,
}) => {
  const sunConfig = useMemo(() => {
    switch (timeOfDay) {
      case 'dawn':
        return { pos: [120, 22, -160] as [number, number, number], intensity: 1.5, sky: '#24304a', color: '#ffaa77' };
      case 'sunset':
        return { pos: [-160, 18, 120] as [number, number, number], intensity: 1.8, sky: '#2a1f36', color: '#ff7e47' };
      case 'night':
        return { pos: [40, 120, -60] as [number, number, number], intensity: 0.75, sky: '#070a12', color: '#a3b8e8' };
      case 'noon':
      default:
        return { pos: [110, 160, 90] as [number, number, number], intensity: 2.5, sky: '#7098c8', color: '#fff8ec' };
    }
  }, [timeOfDay]);

  const fogColor = weather === 'wet' ? '#3a4654' : sunConfig.sky;

  return (
    <Canvas
      shadows={graphics.shadowResolution > 0}
      dpr={graphics.resolutionScale}
      gl={{
        antialias: graphics.antialiasing === 'msaa',
        powerPreference: 'high-performance',
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: timeOfDay === 'night' ? 1.35 : 1.05,
      }}
      camera={{ fov: cameraMode === 'cockpit' ? 68 : 58, near: 0.1, far: 4500 }}
      className="h-full w-full"
    >
      <color attach="background" args={[sunConfig.sky]} />
      <fog attach="fog" args={[fogColor, 180, weather === 'wet' ? 700 : 1800]} />

      {timeOfDay === 'night' ? (
        <Stars radius={600} depth={50} count={2500} factor={3} fade />
      ) : (
        <Sky
          sunPosition={sunConfig.pos}
          turbidity={weather === 'wet' ? 10 : 4}
          rayleigh={timeOfDay === 'sunset' ? 3 : 1.2}
        />
      )}

      <ambientLight intensity={timeOfDay === 'night' ? 0.55 : 0.45} />
      <hemisphereLight
        args={[
          timeOfDay === 'night' ? '#1e293b' : '#b7d4f5',
          timeOfDay === 'night' ? '#0f172a' : '#2d3a28',
          timeOfDay === 'night' ? 0.35 : 0.55,
        ]}
      />
      <directionalLight
        position={sunConfig.pos}
        intensity={sunConfig.intensity}
        color={sunConfig.color}
        castShadow={graphics.shadowResolution > 0}
        shadow-mapSize-width={Math.max(256, graphics.shadowResolution)}
        shadow-mapSize-height={Math.max(256, graphics.shadowResolution)}
        shadow-camera-near={10}
        shadow-camera-far={600}
        shadow-camera-left={-graphics.shadowDistance}
        shadow-camera-right={graphics.shadowDistance}
        shadow-camera-top={graphics.shadowDistance}
        shadow-camera-bottom={-graphics.shadowDistance}
      />

      {graphics.reflectionQuality !== 'off' && (
        <Environment preset={timeOfDay === 'night' ? 'night' : 'sunset'} />
      )}

      <ProceduralTrack
        track={trackSpec}
        weather={weather}
        graphics={graphics}
        assists={assists}
      />

      <SnapshotInterpolationDriver
        historyRef={snapshotHistoryRef}
        renderSnapshotRef={renderSnapshotRef}
      />

      <ProceduralF1Car
        carSpec={carSpec}
        snapshotRef={renderSnapshotRef}
        graphics={graphics}
        weather={weather}
        isCockpitView={cameraMode === 'cockpit'}
      />

      <TrafficCarsRenderer snapshotRef={renderSnapshotRef} />

      <CameraRig cameraMode={cameraMode} snapshotRef={renderSnapshotRef} track={trackSpec} />
      <FpsSampler onFpsSample={onFpsSample} />

      {graphics.postProcessing && (
        <EffectComposer multisampling={graphics.antialiasing === 'msaa' ? 4 : 0}>
          <Bloom
            intensity={graphics.bloom ? 0.55 : 0}
            luminanceThreshold={0.85}
            mipmapBlur
          />
          <Vignette eskil={false} offset={0.22} darkness={graphics.motionBlur ? 0.48 : 0.25} />
        </EffectComposer>
      )}
    </Canvas>
  );
};
