'use client';

import React, { useMemo } from 'react';
import {
  Activity,
  Camera,
  Gauge,
  RotateCcw,
  Settings,
  Sliders,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import { getPitLaneRouteCentreline, getPitBoxWorldPose } from '@/engine/physics/pitLaneGeometry';
import {
  CameraMode,
  CarPhysicsSnapshot,
  CarSpec,
  GraphicsSettings,
  SessionMode,
  TireCompoundId,
  TrackSpec,
} from '@/engine/types';

interface F1HudProps {
  snapshot: CarPhysicsSnapshot | null;
  carSpec: CarSpec;
  trackSpec: TrackSpec;
  compound: TireCompoundId;
  cameraMode: CameraMode;
  sessionMode: SessionMode;
  graphics: GraphicsSettings;
  fps: number;
  frameTimeMs: number;
  muted: boolean;
  onToggleMute: () => void;
  onCycleCamera: () => void;
  onResetCar: () => void;
  onOpenGarage: () => void;
  onOpenGraphics: () => void;
  onOpenControls: () => void;
  onOpenTelemetry: () => void;
  onOpenMenu: () => void;
}

function formatLapTime(sec: number | null): string {
  if (sec === null || !Number.isFinite(sec)) return '--:--.---';
  const mins = Math.floor(sec / 60);
  const rem = sec - mins * 60;
  return `${mins}:${rem < 10 ? '0' : ''}${rem.toFixed(3)}`;
}

function tempColorClass(tempC: number): string {
  if (tempC < 65) return 'text-sky-400 border-sky-500/50 bg-sky-950/50';
  if (tempC <= 112) return 'text-emerald-400 border-emerald-500/50 bg-emerald-950/50';
  return 'text-rose-400 border-rose-500/50 bg-rose-950/50';
}

const COMPOUND_BADGE: Record<TireCompoundId, { label: string; color: string }> = {
  soft: { label: 'S', color: 'border-red-500 text-red-400' },
  medium: { label: 'M', color: 'border-amber-400 text-amber-300' },
  hard: { label: 'H', color: 'border-slate-200 text-slate-100' },
  inter: { label: 'I', color: 'border-emerald-400 text-emerald-300' },
  wet: { label: 'W', color: 'border-sky-400 text-sky-300' },
};

export const F1Hud: React.FC<F1HudProps> = ({
  snapshot,
  carSpec,
  trackSpec,
  compound,
  cameraMode,
  sessionMode,
  graphics,
  fps,
  frameTimeMs,
  muted,
  onToggleMute,
  onCycleCamera,
  onResetCar,
  onOpenGarage,
  onOpenGraphics,
  onOpenControls,
  onOpenTelemetry,
  onOpenMenu,
}) => {
  const minimapPath = useMemo(() => {
    const pts = trackSpec.sampledPoints ?? [];
    const pitLane = trackSpec.canonicalLayout?.pitLane;
    const pitPoints = pitLane ? getPitLaneRouteCentreline(pitLane) : [];
    if (pts.length < 4 || trackSpec.id === 'skidpad') return null;
    let minX = Infinity,
      maxX = -Infinity,
      minZ = Infinity,
      maxZ = -Infinity;
    for (const p of [...pts, ...pitPoints]) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    const span = Math.max(maxX - minX, maxZ - minZ, 1);
    const pad = 12;
    const size = 120 - pad * 2;
    const toSvg = (x: number, z: number): [number, number] => [
      pad + ((x - minX) / span) * size,
      pad + ((z - minZ) / span) * size,
    ];
    const mapSamples = pts.filter((_, i) => i % 4 === 0);
    const centerPath = mapSamples
      .map((p, idx) => {
        const [sx, sy] = toSvg(p.x, p.z);
        return `${idx === 0 ? 'M' : 'L'}${sx.toFixed(1)},${sy.toFixed(1)}`;
      })
      .join(' ') + ' Z';
    const leftEdge = mapSamples.map((p) => {
      const leftWidth = p.leftWidthM ?? p.width * 0.5;
      return toSvg(p.x - p.nx * leftWidth, p.z - p.nz * leftWidth);
    });
    const rightEdge = mapSamples.map((p) => {
      const rightWidth = p.rightWidthM ?? p.width * 0.5;
      return toSvg(p.x + p.nx * rightWidth, p.z + p.nz * rightWidth);
    }).reverse();
    const roadOutline = [...leftEdge, ...rightEdge]
      .map(([sx, sy], idx) =>
        `${idx === 0 ? 'M' : 'L'}${sx.toFixed(1)},${sy.toFixed(1)}`
      )
      .join(' ') + ' Z';

    const sampleAtFraction = (fraction: number) => {
      const wrapped = ((fraction % 1) + 1) % 1;
      return pts[Math.min(pts.length - 1, Math.floor(wrapped * pts.length))];
    };
    const lineAtFraction = (fraction: number) => {
      const p = sampleAtFraction(fraction);
      const leftWidth = p.leftWidthM ?? p.width * 0.5;
      const rightWidth = p.rightWidthM ?? p.width * 0.5;
      const a = toSvg(
        p.x - p.nx * leftWidth,
        p.z - p.nz * leftWidth
      );
      const b = toSvg(
        p.x + p.nx * rightWidth,
        p.z + p.nz * rightWidth
      );
      return { x1: a[0], y1: a[1], x2: b[0], y2: b[1] };
    };
    const sectorFractions = trackSpec.canonicalLayout
      ? trackSpec.canonicalLayout.sectors.map((sector) => sector.distanceFraction)
      : trackSpec.sectorSplits;
    const startFinishFraction = trackSpec.canonicalLayout?.startFinish.distanceFraction ?? 0;
    const drsZoneFractions = trackSpec.canonicalLayout
      ? trackSpec.canonicalLayout.drsZones.map((zone) => ({
          zoneStartFrac: zone.zoneStartFraction,
          zoneEndFrac: zone.zoneEndFraction,
          coversEntireLap: zone.coversEntireLap === true,
          direction: zone.direction,
        }))
      : trackSpec.drsZones.map((zone) => ({
          ...zone,
          zoneStartFrac: ((zone.zoneStartFrac % 1) + 1) % 1,
          zoneEndFrac: ((zone.zoneEndFrac % 1) + 1) % 1,
          coversEntireLap: Math.abs(zone.zoneEndFrac - zone.zoneStartFrac) >= 1 - 1e-9,
          direction: 'forward' as const,
        }));
    const sectorMarkers = sectorFractions.map(lineAtFraction);
    const startFinish = lineAtFraction(startFinishFraction);
    const drsPaths = drsZoneFractions.map((zone) => {
      const start = Math.floor((((zone.zoneStartFrac % 1) + 1) % 1) * pts.length);
      const end = Math.floor((((zone.zoneEndFrac % 1) + 1) % 1) * pts.length);
      const points: Array<[number, number]> = [];
      let index = start;
      const step = zone.direction === 'reverse' ? -1 : 1;
      for (let count = 0; count < pts.length; count++) {
        const p = pts[index];
        points.push(toSvg(p.x, p.z));
        if (!zone.coversEntireLap && index === end) break;
        index = (index + step + pts.length) % pts.length;
      }
      return points.map(([x, y], idx) =>
        `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`
      ).join(' ');
    });
    const pitLanePath = pitPoints.length > 1
      ? pitPoints.map((point, idx) => {
          const [x, y] = toSvg(point.x, point.z);
          return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
        }).join(' ')
      : null;
    const pitBoxMarkers = pitLane?.pitBoxes.map((box) => {
      const pose = getPitBoxWorldPose(pitLane, box);
      const [x, y] = toSvg(pose.center.x, pose.center.z);
      return { id: box.id, x, y };
    }) ?? [];
    return { d: centerPath, roadOutline, toSvg, sectorMarkers, startFinish, drsPaths, pitLanePath, pitBoxMarkers };
  }, [trackSpec]);

  const rpmFrac = snapshot
    ? Math.min(1, Math.max(0, (snapshot.rpm - carSpec.powertrain.idleRpm) / (carSpec.powertrain.maxRpm - carSpec.powertrain.idleRpm)))
    : 0;

  const badge = COMPOUND_BADGE[compound];

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-4 select-none">
      {/* TOP BAR */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-Left: Timing & Sectors */}
        <div className="pointer-events-auto flex flex-col gap-2 rounded-xl border border-white/10 bg-f1-dark/80 px-4 py-3 backdrop-blur-md">
          <div className="flex items-center gap-3">
            <span className="rounded bg-f1-red px-2 py-0.5 text-[11px] font-bold tracking-wider text-white uppercase">
              {carSpec.eraLabel}
            </span>
            <span className="text-xs font-semibold text-slate-300">{trackSpec.name}</span>
            {snapshot && !snapshot.lapValid && (
              <span className="rounded bg-rose-600/80 px-1.5 py-0.5 text-[10px] font-bold text-white">
                TRACK LIMITS (INVALID)
              </span>
            )}
            {snapshot?.pitLimiterActive && (
              <span className="rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-black">
                PIT LIMITER {Math.round(trackSpec.canonicalLayout?.pitLane?.speedLimitKph ?? trackSpec.pitSpeedLimitKph)}
              </span>
            )}
            {snapshot?.inPitBox && (
              <span className="rounded bg-yellow-300 px-1.5 py-0.5 text-[10px] font-bold text-black">
                PIT BOX
              </span>
            )}
          </div>

          <div className="flex items-baseline gap-5 font-mono">
            <div>
              <div className="text-[10px] uppercase text-slate-400">Lap {snapshot?.currentLap ?? 1}</div>
              <div className="text-2xl font-bold tracking-tight text-white">
                {formatLapTime(snapshot?.currentLapTimeS ?? 0)}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase text-slate-400">Delta</div>
              <div
                className={`text-lg font-bold ${
                  (snapshot?.deltaToBestS ?? 0) <= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {snapshot?.bestLapTimeS
                  ? `${snapshot.deltaToBestS >= 0 ? '+' : ''}${snapshot.deltaToBestS.toFixed(3)}`
                  : '---'}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase text-slate-400">Best</div>
              <div className="text-sm font-semibold text-purple-300">
                {formatLapTime(snapshot?.bestLapTimeS ?? null)}
              </div>
            </div>
          </div>

          {/* Sector Splits */}
          <div className="flex items-center gap-2 font-mono text-[11px]">
            {[0, 1, 2].map((sIdx) => {
              const t = snapshot?.sectorTimesS[sIdx] ?? null;
              const best = snapshot?.bestSectorTimesS[sIdx] ?? null;
              const isBest = t !== null && best !== null && t <= best + 0.001;
              return (
                <div
                  key={sIdx}
                  className={`rounded px-2 py-0.5 border ${
                    isBest
                      ? 'border-purple-500/60 bg-purple-950/60 text-purple-300'
                      : t !== null
                      ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-300'
                      : 'border-white/10 bg-white/5 text-slate-400'
                  }`}
                >
                  S{sIdx + 1}: {t !== null ? t.toFixed(2) : '--.--'}
                </div>
              );
            })}
          </div>
        </div>

        {/* Top-Right: Minimap + FPS + Quick Action Toolbar */}
        <div className="flex flex-col items-end gap-2">
          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-xl border border-white/10 bg-f1-dark/80 p-1.5 backdrop-blur-md">
            <button
              onClick={onCycleCamera}
              className="flex items-center gap-1.5 rounded-lg bg-white/5 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/15"
              title="Cycle Camera (C)"
            >
              <Camera className="h-3.5 w-3.5 text-f1-cyan" />
              <span className="uppercase">{cameraMode}</span>
            </button>
            <button
              onClick={onOpenGarage}
              className="flex items-center gap-1.5 rounded-lg bg-white/5 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/15"
            >
              <Wrench className="h-3.5 w-3.5 text-amber-400" />
              Setup
            </button>
            <button
              onClick={onOpenControls}
              className="flex items-center gap-1.5 rounded-lg bg-white/5 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/15"
            >
              <Sliders className="h-3.5 w-3.5 text-sky-400" />
              Controls
            </button>
            <button
              onClick={onOpenGraphics}
              className="flex items-center gap-1.5 rounded-lg bg-white/5 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/15"
            >
              <Settings className="h-3.5 w-3.5 text-purple-400" />
              Graphics
            </button>
            <button
              onClick={onOpenTelemetry}
              className="flex items-center gap-1.5 rounded-lg bg-white/5 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/15"
            >
              <Activity className="h-3.5 w-3.5 text-emerald-400" />
              Telemetry
            </button>
            <button
              onClick={onResetCar}
              className="rounded-lg bg-white/5 p-1.5 text-slate-200 hover:bg-white/15"
              title="Reset Car (X)"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={onToggleMute}
              className="rounded-lg bg-white/5 p-1.5 text-slate-200 hover:bg-white/15"
              title="Toggle Sound"
            >
              {muted ? <VolumeX className="h-3.5 w-3.5 text-rose-400" /> : <Volume2 className="h-3.5 w-3.5 text-emerald-400" />}
            </button>
            <button
              onClick={onOpenMenu}
              className="rounded-lg bg-f1-red px-2.5 py-1.5 text-xs font-bold text-white hover:bg-red-700"
            >
              Paddock
            </button>
          </div>

          <div className="flex items-start gap-2">
            {graphics.showFpsOverlay && (
              <div className="rounded-lg border border-white/10 bg-f1-dark/80 px-2.5 py-1.5 font-mono text-[11px] text-slate-300 backdrop-blur-md">
                <div>
                  <span className="font-bold text-emerald-400">{fps}</span> FPS ({frameTimeMs} ms)
                </div>
                <div className="text-[10px] text-slate-400 uppercase">
                  {graphics.preset} · 240Hz Phys
                </div>
              </div>
            )}

            {minimapPath && snapshot && (
              <div className="rounded-xl border border-white/10 bg-f1-dark/80 p-2 backdrop-blur-md">
                <svg width="120" height="120" className="overflow-visible">
                  <path
                    d={minimapPath.roadOutline}
                    fill="rgba(255,255,255,0.08)"
                    stroke="rgba(255,255,255,0.42)"
                    strokeWidth="1.2"
                    strokeLinejoin="round"
                  />
                  {minimapPath.drsPaths.map((d, index) => (
                    <path
                      key={`drs-${index}`}
                      d={d}
                      fill="none"
                      stroke="#00D2BE"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                    />
                  ))}
                  {minimapPath.sectorMarkers.map((line, index) => (
                    <line
                      key={`sector-${index}`}
                      {...line}
                      stroke="#94a3b8"
                      strokeWidth="1"
                      strokeDasharray="2 2"
                    />
                  ))}
                  <line
                    {...minimapPath.startFinish}
                    stroke="#ffffff"
                    strokeWidth="2"
                  />
                  {minimapPath.pitLanePath && (
                    <path
                      d={minimapPath.pitLanePath}
                      fill="none"
                      stroke="#f59e0b"
                      strokeWidth="1.8"
                      strokeDasharray="3 2"
                      strokeLinecap="round"
                    />
                  )}
                  {minimapPath.pitBoxMarkers.map((marker) => (
                    <circle
                      key={marker.id}
                      cx={marker.x}
                      cy={marker.y}
                      r="1.8"
                      fill="#fbbf24"
                      stroke="#111827"
                      strokeWidth="0.7"
                    />
                  ))}
                  <path
                    d={minimapPath.d}
                    fill="none"
                    stroke="rgba(255,255,255,0.55)"
                    strokeWidth="0.8"
                    strokeDasharray="1.5 2"
                  />
                  {snapshot.trafficCars.map((tc) => {
                    const [sx, sy] = minimapPath.toSvg(tc.pos[0], tc.pos[2]);
                    const [qx, qy, qz, qw] = tc.quat;
                    const forwardX = 2 * (qx * qz + qw * qy);
                    const forwardZ = 1 - 2 * (qx * qx + qy * qy);
                    const [fx, fy] = minimapPath.toSvg(
                      tc.pos[0] + forwardX * 7,
                      tc.pos[2] + forwardZ * 7
                    );
                    return (
                      <g key={tc.id}>
                        <line x1={sx} y1={sy} x2={fx} y2={fy} stroke={tc.color} strokeWidth="1.5" strokeLinecap="round" />
                        <circle cx={sx} cy={sy} r="3.2" fill={tc.color} />
                      </g>
                    );
                  })}
                  {(() => {
                    const [px, py] = minimapPath.toSvg(snapshot.pos[0], snapshot.pos[2]);
                    const [qx, qy, qz, qw] = snapshot.quat;
                    const forwardX = 2 * (qx * qz + qw * qy);
                    const forwardZ = 1 - 2 * (qx * qx + qy * qy);
                    const [fx, fy] = minimapPath.toSvg(
                      snapshot.pos[0] + forwardX * 12,
                      snapshot.pos[2] + forwardZ * 12
                    );
                    return (
                      <g>
                        <line x1={px} y1={py} x2={fx} y2={fy} stroke="#E10600" strokeWidth="2" strokeLinecap="round" />
                        <circle cx={px} cy={py} r="4.8" fill="#E10600" stroke="#fff" strokeWidth="1.5" />
                      </g>
                    );
                  })()}
                </svg>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* SKIDPAD ENGINEERING TELEMETRY PANEL */}
      {sessionMode === 'skidpad' && snapshot && (
        <div className="self-start rounded-xl border border-cyan-500/30 bg-f1-dark/85 p-3 font-mono text-xs backdrop-blur-md">
          <div className="mb-1.5 flex items-center gap-1.5 font-bold text-f1-cyan">
            <Gauge className="h-3.5 w-3.5" /> VEHICLE DYNAMICS LAB (240Hz)
          </div>
          <div className="grid grid-cols-3 gap-x-4 gap-y-1 text-[11px]">
            <div>Lat G: <span className="font-bold text-white">{snapshot.accelLatG.toFixed(2)}G</span></div>
            <div>Long G: <span className="font-bold text-white">{snapshot.accelLongG.toFixed(2)}G</span></div>
            <div>Aero DF: <span className="font-bold text-white">{Math.round(snapshot.downforceN)} N</span></div>
            <div>Drag: <span className="font-bold text-white">{Math.round(snapshot.dragN)} N</span></div>
            <div>Aero Bal: <span className="font-bold text-white">{snapshot.aeroBalanceFrontPct.toFixed(1)}% F</span></div>
            <div>Floor response F/R: <span className="font-bold text-white">{snapshot.aero.floorPerformanceFront.toFixed(2)} / {snapshot.aero.floorPerformanceRear.toFixed(2)}</span></div>
            <div>RH F/R: <span className="font-bold text-white">{snapshot.tires[0].rideHeightMm.toFixed(1)}/{snapshot.tires[2].rideHeightMm.toFixed(1)} mm</span></div>
            <div>Slip Ang F: <span className="font-bold text-white">{snapshot.tires[0].slipAngleDeg.toFixed(1)}°</span></div>
            <div>Slip Ang R: <span className="font-bold text-white">{snapshot.tires[2].slipAngleDeg.toFixed(1)}°</span></div>
          </div>
        </div>
      )}

      {/* BOTTOM ROW: TIRES + STEERING DISPLAY + FFB/AERO */}
      <div className="flex items-end justify-between gap-4">
        {/* Bottom-Left: 4-Corner Tire Temps, Pressure & Wear */}
        <div className="rounded-xl border border-white/10 bg-f1-dark/80 p-3 backdrop-blur-md">
          <div className="mb-2 flex items-center justify-between gap-4">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Tires (Surf / Core)
            </span>
            <span
              className={`flex h-5 w-5 items-center justify-center rounded-full border-2 text-[10px] font-bold ${badge.color}`}
            >
              {badge.label}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5 font-mono text-[11px]">
            {['FL', 'FR', 'RL', 'RR'].map((lbl, idx) => {
              const t = snapshot?.tires[idx];
              const sTemp = t ? Math.round(t.surfaceTempC) : 70;
              const cTemp = t ? Math.round(t.coreTempC) : 72;
              const wear = t ? Math.round(100 - t.wearPct) : 100;
              return (
                <div
                  key={lbl}
                  className={`rounded border px-2 py-1 ${tempColorClass(sTemp)}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold">{lbl}</span>
                    <span>{wear}%</span>
                  </div>
                  <div className="text-[10px] opacity-90">
                    {sTemp}° / {cTemp}°C
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Bottom-Center: F1 RPM LEDs, Gear, Speed, Pedals, ERS/DRS/Boost */}
        <div className="flex flex-col items-center rounded-2xl border border-white/15 bg-f1-dark/90 px-6 py-3 backdrop-blur-md">
          {/* 15 Shift LEDs */}
          <div className="mb-2 flex items-center gap-1.5">
            {Array.from({ length: 15 }).map((_, idx) => {
              const thresh = (idx + 1) / 15;
              const lit = rpmFrac >= thresh * 0.92;
              const color =
                idx < 5
                  ? 'bg-emerald-400 shadow-emerald-400/80'
                  : idx < 10
                  ? 'bg-rose-500 shadow-rose-500/80'
                  : 'bg-sky-400 shadow-sky-400/80';
              return (
                <div
                  key={idx}
                  className={`h-2.5 w-2.5 rounded-full transition-all ${
                    lit ? `${color} shadow-[0_0_8px]` : 'bg-white/10'
                  }`}
                />
              );
            })}
          </div>

          <div className="flex items-center gap-6 font-mono">
            {/* Brake / Throttle bars */}
            <div className="flex items-end gap-1.5 h-14">
              <div className="flex flex-col items-center gap-0.5">
                <div className="h-11 w-2.5 overflow-hidden rounded bg-white/10 flex flex-col justify-end">
                  <div
                    className="w-full bg-rose-500"
                    style={{ height: `${(snapshot?.brakeApplied ?? 0) * 100}%` }}
                  />
                </div>
                <span className="text-[9px] text-slate-400">BRK</span>
              </div>
              <div className="flex flex-col items-center gap-0.5">
                <div className="h-11 w-2.5 overflow-hidden rounded bg-white/10 flex flex-col justify-end">
                  <div
                    className="w-full bg-emerald-400"
                    style={{ height: `${(snapshot?.throttleApplied ?? 0) * 100}%` }}
                  />
                </div>
                <span className="text-[9px] text-slate-400">THR</span>
              </div>
            </div>

            {/* Gear */}
            <div className="flex h-14 w-12 items-center justify-center rounded-lg border border-white/15 bg-black/50 text-4xl font-black text-white">
              {snapshot
                ? snapshot.gear === 0
                  ? 'N'
                  : snapshot.gear === -1
                  ? 'R'
                  : snapshot.gear
                : 1}
            </div>

            {/* Speed & RPM */}
            <div className="min-w-[96px]">
              <div className="text-3xl font-black leading-none text-white">
                {Math.round(snapshot?.speedKph ?? 0)}
                <span className="ml-1 text-xs font-normal text-slate-400">KPH</span>
              </div>
              <div className="mt-1 text-xs text-slate-300">
                {Math.round(snapshot?.rpm ?? 0).toLocaleString()} RPM
              </div>
            </div>

            {/* Aero / Hybrid / Boost badges */}
            <div className="flex flex-col gap-1 min-w-[110px]">
              {carSpec.aero.activeAeroMode === 'drs' && (
                <div
                  className={`rounded px-2 py-0.5 text-center text-[10px] font-bold ${
                    snapshot?.drsActive
                      ? 'bg-emerald-500 text-black'
                      : snapshot?.drsAvailable
                      ? 'border border-emerald-400 text-emerald-300'
                      : 'bg-white/5 text-slate-500'
                  }`}
                >
                  DRS {snapshot?.drsActive ? 'OPEN' : snapshot?.drsAvailable ? 'READY' : 'LOCKED'}
                </div>
              )}
              {carSpec.aero.activeAeroMode === 'xz_active' && (
                <div
                  className={`rounded px-2 py-0.5 text-center text-[10px] font-bold ${
                    snapshot?.activeAeroXMode
                      ? 'bg-f1-cyan text-black'
                      : 'border border-amber-400/60 text-amber-300'
                  }`}
                >
                  {snapshot?.activeAeroXMode ? 'X-MODE (LOW DRAG)' : 'Z-MODE (HIGH DF)'}
                </div>
              )}
              {carSpec.powertrain.turbo.enabled && carSpec.id === '1988_turbo' && (
                <div className="rounded bg-amber-500/20 px-2 py-0.5 text-center text-[10px] font-bold text-amber-300">
                  BOOST {snapshot?.turboBoostBar.toFixed(2)} BAR
                </div>
              )}
              {carSpec.powertrain.hybrid.mode !== 'none' && (
                <div className="flex flex-col gap-0.5">
                  <div className="flex justify-between text-[9px] text-slate-400">
                    <span>{snapshot?.manualOverrideActive ? 'OVERRIDE' : 'ERS'}</span>
                    <span>{Math.round(snapshot?.ersBatteryPct ?? 0)}%</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded bg-white/10">
                    <div
                      className={`h-full ${
                        snapshot?.manualOverrideActive
                          ? 'bg-amber-400'
                          : snapshot?.ersDeploying
                          ? 'bg-f1-cyan'
                          : 'bg-sky-400'
                      }`}
                      style={{ width: `${snapshot?.ersBatteryPct ?? 0}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Bottom-Right: G-Force Traction Circle, Assists & FFB Meter */}
        <div className="flex items-end gap-2.5">
          {/* G-Force Traction Circle */}
          <div className="hidden sm:flex flex-col items-center rounded-xl border border-white/10 bg-f1-dark/80 p-2.5 backdrop-blur-md">
            <div className="mb-1 text-[9px] font-bold tracking-wider text-slate-400">G-FORCE</div>
            <div className="relative h-14 w-14 rounded-full border border-white/15 bg-black/50">
              <div className="absolute inset-x-0 top-1/2 h-px bg-white/10" />
              <div className="absolute inset-y-0 left-1/2 w-px bg-white/10" />
              <div
                className="absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-f1-cyan shadow-[0_0_8px_#00D2BE]"
                style={{
                  left: `${50 - Math.max(-45, Math.min(45, (snapshot?.accelLatG ?? 0) * 9))}%`,
                  top: `${50 - Math.max(-45, Math.min(45, (snapshot?.accelLongG ?? 0) * 9))}%`,
                }}
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5 rounded-xl border border-white/10 bg-f1-dark/80 p-3 font-mono text-[11px] backdrop-blur-md">
          <div className="flex items-center gap-2">
            <span
              className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                snapshot?.tcActive ? 'bg-amber-400 text-black' : 'bg-white/10 text-slate-400'
              }`}
            >
              TC
            </span>
            <span
              className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                snapshot?.absActive ? 'bg-amber-400 text-black' : 'bg-white/10 text-slate-400'
              }`}
            >
              ABS
            </span>
            {snapshot && snapshot.slipstreamGainN > 25 && (
              <span className="rounded bg-f1-cyan/20 px-1.5 py-0.5 text-[10px] font-bold text-f1-cyan">
                SLIPSTREAM
              </span>
            )}
          </div>
          <div>
            <div className="mb-0.5 flex justify-between text-[10px] text-slate-400">
              <span>FFB TORQUE</span>
              <span>{((snapshot?.ffbTorqueNormalized ?? 0) * 100).toFixed(0)}%</span>
            </div>
            <div className="relative h-1.5 w-32 overflow-hidden rounded bg-white/10">
              <div
                className="absolute top-0 h-full bg-f1-cyan"
                style={{
                  left: (snapshot?.ffbTorqueNormalized ?? 0) >= 0 ? '50%' : `${50 + (snapshot?.ffbTorqueNormalized ?? 0) * 50}%`,
                  width: `${Math.abs(snapshot?.ffbTorqueNormalized ?? 0) * 50}%`,
                }}
              />
            </div>
          </div>
          <div className="text-[10px] text-slate-400">
            W/S Gas/Brk · A/D Steer · Q/E Shift · R DRS/Aero · Space ERS
          </div>
          </div>
        </div>
      </div>
    </div>
  );
};
