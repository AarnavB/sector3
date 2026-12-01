'use client';

import React, { useState } from 'react';
import { X } from 'lucide-react';
import { CarPhysicsSnapshot, LapRecord } from '@/engine/types';

interface TelemetryViewerProps {
  laps: LapRecord[];
  snapshot: CarPhysicsSnapshot | null;
  onClose: () => void;
}

export const TelemetryViewer: React.FC<TelemetryViewerProps> = ({ laps, snapshot, onClose }) => {
  const [selectedIdx, setSelectedIdx] = useState(laps.length > 0 ? laps.length - 1 : 0);
  const lap = laps[selectedIdx] ?? null;

  const buildTracePath = (
    samples: LapRecord['samples'],
    getVal: (s: LapRecord['samples'][0]) => number,
    minV: number,
    maxV: number,
    width: number,
    height: number
  ) => {
    if (samples.length < 2) return '';
    const maxDist = Math.max(1, samples[samples.length - 1].distM);
    return samples
      .map((s, i) => {
        const x = (s.distM / maxDist) * width;
        const norm = (getVal(s) - minV) / Math.max(1e-4, maxV - minV);
        const y = height - Math.max(0, Math.min(1, norm)) * height;
        return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-4xl rounded-2xl border border-white/15 bg-f1-panel p-6 text-white shadow-2xl">
        <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
          <div>
            <h2 className="text-lg font-bold">Post-Session Telemetry Traces</h2>
            <p className="text-xs text-slate-400">Speed, Throttle, Brake, Steering & Lateral G Traces</p>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 hover:bg-white/10">
            <X className="h-5 w-5" />
          </button>
        </div>

        {snapshot && (
          <section className="mb-4 max-h-64 overflow-y-auto rounded-xl border border-cyan-500/30 bg-black/50 p-3 font-mono text-[11px]">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold tracking-wider text-f1-cyan">LIVE AERO INSPECTOR · PHYSICS WORKER SNAPSHOT</span>
              <span className="text-slate-400">t={snapshot.simTime.toFixed(3)}s · ρ={snapshot.aero.dynamicPressurePa > 0 ? (snapshot.aero.dynamicPressurePa * 2 / Math.max(1e-6, snapshot.aero.relativeAirSpeedMps ** 2)).toFixed(3) : '—'} kg/m³</span>
            </div>
            <div className="grid grid-cols-2 gap-x-5 gap-y-1.5 md:grid-cols-4">
              <div>Relative air: <b className="text-white">{snapshot.aero.relativeAirSpeedMps.toFixed(1)} m/s</b></div>
              <div>Dynamic pressure: <b className="text-white">{snapshot.aero.dynamicPressurePa.toFixed(0)} Pa</b></div>
              <div>Total downforce: <b className="text-white">{snapshot.aero.totalDownforceN.toFixed(0)} N</b></div>
              <div>Balance: <b className="text-white">{snapshot.aero.aeroBalanceFrontPct.toFixed(1)}% F</b></div>
              <div>Front axle: <b className="text-white">{snapshot.aero.downforceFrontN.toFixed(0)} N</b></div>
              <div>Rear axle: <b className="text-white">{snapshot.aero.downforceRearN.toFixed(0)} N</b></div>
              <div>Drag: <b className="text-white">{snapshot.aero.dragN.toFixed(0)} N</b></div>
              <div>CdA: <b className="text-white">{snapshot.aero.dragAreaCdA.toFixed(3)} m²</b></div>
              <div>Front wing: <b className="text-white">{snapshot.aero.frontWingDownforceN.toFixed(0)} N</b></div>
              <div>Rear wing: <b className="text-white">{snapshot.aero.rearWingDownforceN.toFixed(0)} N</b></div>
              <div>Floor F/R: <b className="text-white">{snapshot.aero.floorFrontDownforceN.toFixed(0)} / {snapshot.aero.floorRearDownforceN.toFixed(0)} N</b></div>
              <div>Body F/R: <b className="text-white">{snapshot.aero.bodyFrontDownforceN.toFixed(0)} / {snapshot.aero.bodyRearDownforceN.toFixed(0)} N</b></div>
              <div>Floor RH F/R: <b className="text-white">{snapshot.aero.frontRideHeightMm.toFixed(1)} / {snapshot.aero.rearRideHeightMm.toFixed(1)} mm</b></div>
              <div>Floor response F/R: <b className="text-white">{snapshot.aero.floorPerformanceFront.toFixed(2)} / {snapshot.aero.floorPerformanceRear.toFixed(2)}</b></div>
              <div>Wake / losses: <b className="text-white">{(snapshot.aero.dirtyAirIntensity * 100).toFixed(0)}% · {(snapshot.aero.dirtyAirFrontLoss * 100).toFixed(0)} / {(snapshot.aero.dirtyAirRearLoss * 100).toFixed(0)}%</b></div>
              <div>DRS / active: <b className="text-white">{(snapshot.aero.drsDeployment * 100).toFixed(0)} / {(snapshot.aero.activeAeroDeployment * 100).toFixed(0)}%</b></div>
              <div>Drag components: <b className="text-white">{snapshot.aero.bodyDragN.toFixed(0)} / {snapshot.aero.exposedWheelDragN.toFixed(0)} / {snapshot.aero.coolingDragN.toFixed(0)} N</b></div>
              <div>Wing / induced drag: <b className="text-white">{snapshot.aero.wingDragN.toFixed(0)} / {snapshot.aero.inducedDragN.toFixed(0)} N</b></div>
              <div>Moments P/R/Y: <b className="text-white">{snapshot.aero.pitchMomentNm.toFixed(0)} / {snapshot.aero.rollMomentNm.toFixed(0)} / {snapshot.aero.yawMomentNm.toFixed(0)} Nm</b></div>
            </div>
            <div className="mt-2 border-t border-white/10 pt-2 text-slate-400">
              CP body coordinates (x, y, z) m · FW [{snapshot.aero.centersOfPressure.frontWingBodyM.map((v) => v.toFixed(2)).join(', ')}] · RW [{snapshot.aero.centersOfPressure.rearWingBodyM.map((v) => v.toFixed(2)).join(', ')}] · Floor [{snapshot.aero.centersOfPressure.floorFrontBodyM.map((v) => v.toFixed(2)).join(', ')}] · Diffuser [{snapshot.aero.centersOfPressure.diffuserBodyM.map((v) => v.toFixed(2)).join(', ')}]
            </div>
            <div className="mt-1 text-slate-500">
              Relative airflow body XYZ: [{snapshot.aero.relativeAirVelocityBodyMps.map((v) => v.toFixed(2)).join(', ')}] m/s · wake drag saving {snapshot.aero.wakeDragReductionN.toFixed(1)} N
            </div>
          </section>
        )}

        {laps.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-400">
            Complete at least one full lap to inspect distance-synced telemetry traces.
          </div>
        ) : (
          <>
            <div className="mb-4 flex flex-wrap gap-2">
              {laps.map((l, idx) => (
                <button
                  key={l.lapNumber}
                  onClick={() => setSelectedIdx(idx)}
                  className={`rounded-lg border px-3 py-1.5 font-mono text-xs ${
                    idx === selectedIdx
                      ? 'border-f1-red bg-f1-red/20 text-white'
                      : 'border-white/10 bg-white/5 text-slate-300'
                  }`}
                >
                  Lap {l.lapNumber}: {l.lapTimeS.toFixed(3)}s {!l.valid ? '(INV)' : ''}
                </button>
              ))}
            </div>

            {lap && (
              <div className="flex flex-col gap-3">
                <div className="rounded-xl border border-white/10 bg-black/40 p-3">
                  <div className="mb-1 text-[11px] font-bold text-f1-cyan">SPEED (0 – 360 KPH)</div>
                  <svg viewBox="0 0 800 120" className="h-28 w-full">
                    <path
                      d={buildTracePath(lap.samples, (s) => s.speedKph, 0, 360, 800, 120)}
                      fill="none"
                      stroke="#00D2BE"
                      strokeWidth="2"
                    />
                  </svg>
                </div>

                <div className="rounded-xl border border-white/10 bg-black/40 p-3">
                  <div className="mb-1 flex gap-4 text-[11px] font-bold">
                    <span className="text-emerald-400">THROTTLE (0–100%)</span>
                    <span className="text-rose-400">BRAKE (0–100%)</span>
                  </div>
                  <svg viewBox="0 0 800 90" className="h-24 w-full">
                    <path
                      d={buildTracePath(lap.samples, (s) => s.throttle, 0, 1, 800, 90)}
                      fill="none"
                      stroke="#00E676"
                      strokeWidth="2"
                    />
                    <path
                      d={buildTracePath(lap.samples, (s) => s.brake, 0, 1, 800, 90)}
                      fill="none"
                      stroke="#E10600"
                      strokeWidth="2"
                    />
                  </svg>
                </div>

                <div className="rounded-xl border border-white/10 bg-black/40 p-3">
                  <div className="mb-1 flex gap-4 text-[11px] font-bold">
                    <span className="text-amber-300">STEERING (-100% to +100%)</span>
                    <span className="text-purple-300">LATERAL G (-5G to +5G)</span>
                  </div>
                  <svg viewBox="0 0 800 90" className="h-24 w-full">
                    <line x1="0" y1="45" x2="800" y2="45" stroke="rgba(255,255,255,0.15)" />
                    <path
                      d={buildTracePath(lap.samples, (s) => s.steer, -1, 1, 800, 90)}
                      fill="none"
                      stroke="#FFB800"
                      strokeWidth="1.8"
                    />
                    <path
                      d={buildTracePath(lap.samples, (s) => s.latG, -5, 5, 800, 90)}
                      fill="none"
                      stroke="#C084FC"
                      strokeWidth="1.8"
                    />
                  </svg>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
