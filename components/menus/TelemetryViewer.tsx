'use client';

import React, { useState } from 'react';
import { X } from 'lucide-react';
import { LapRecord } from '@/engine/types';

interface TelemetryViewerProps {
  laps: LapRecord[];
  onClose: () => void;
}

export const TelemetryViewer: React.FC<TelemetryViewerProps> = ({ laps, onClose }) => {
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
