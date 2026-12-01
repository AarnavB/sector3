'use client';

import React, { useMemo, useState } from 'react';
import { CloudRain, Flag, Play, Settings, Sliders, Sun, Trophy, Wrench } from 'lucide-react';
import { CAR_LIST } from '@/data/cars';
import { TRACK_LIST } from '@/data/tracks';
import { getPitLaneRouteCentreline } from '@/engine/physics/pitLaneGeometry';
import {
  CarEraId,
  SessionMode,
  TimeOfDay,
  TrackSpec,
  WeatherCondition,
} from '@/engine/types';

interface MainSelectorProps {
  selectedCarId: CarEraId;
  selectedTrackId: string;
  weather: WeatherCondition;
  timeOfDay: TimeOfDay;
  sessionMode: SessionMode;
  onSelectCar: (id: CarEraId) => void;
  onSelectTrack: (id: string) => void;
  onSetWeather: (w: WeatherCondition) => void;
  onSetTimeOfDay: (t: TimeOfDay) => void;
  onSetSessionMode: (m: SessionMode) => void;
  onOpenGarage: () => void;
  onOpenGraphics: () => void;
  onOpenControls: () => void;
  onStartDrive: () => void;
}

const TrackSilhouette: React.FC<{ track: TrackSpec; active: boolean }> = ({ track, active }) => {
  const path = useMemo(() => {
    const pts = track.sampledPoints ?? [];
    const pitLane = track.canonicalLayout?.pitLane;
    const pitPoints = pitLane ? getPitLaneRouteCentreline(pitLane) : [];
    if (pts.length < 4 || track.id === 'skidpad') return null;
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
    const projected = pts.filter((_, i) => i % 5 === 0);
    const toSvg = (x: number, z: number): [number, number] => [
      8 + ((x - minX) / span) * 64,
      8 + ((z - minZ) / span) * 44,
    ];
    const leftEdge = projected.map((p) => {
      const width = p.leftWidthM ?? p.width * 0.5;
      return toSvg(p.x - p.nx * width, p.z - p.nz * width);
    });
    const rightEdge = projected.map((p) => {
      const width = p.rightWidthM ?? p.width * 0.5;
      return toSvg(p.x + p.nx * width, p.z + p.nz * width);
    }).reverse();
    const roadOutline = [...leftEdge, ...rightEdge]
      .map(([x, y], idx) =>
        `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`
      )
      .join(' ') + ' Z';
    const centreline = projected
      .map((p, idx) => {
        const [x, y] = toSvg(p.x, p.z);
        return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ') + ' Z';
    const pitLanePath = pitPoints.length > 1
      ? pitPoints.map((point, idx) => {
          const [x, y] = toSvg(point.x, point.z);
          return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
        }).join(' ')
      : null;
    return { roadOutline, centreline, pitLanePath };
  }, [track]);

  return (
    <svg width="80" height="60" className="shrink-0">
      {path ? (
        <>
          <path
            d={path.roadOutline}
            fill={active ? 'rgba(0,210,190,0.16)' : 'rgba(255,255,255,0.055)'}
            stroke={active ? '#00D2BE' : 'rgba(255,255,255,0.4)'}
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
          <path
            d={path.centreline}
            fill="none"
            stroke={active ? '#00D2BE' : 'rgba(255,255,255,0.5)'}
            strokeWidth="0.8"
            strokeDasharray="1.5 1.5"
          />
          {path.pitLanePath && (
            <path
              d={path.pitLanePath}
              fill="none"
              stroke="#f59e0b"
              strokeWidth="1.1"
              strokeDasharray="2 1.5"
              strokeLinecap="round"
            />
          )}
        </>
      ) : (
        <circle cx="40" cy="30" r="18" fill="none" stroke="#00D2BE" strokeWidth="2" strokeDasharray="4 2" />
      )}
    </svg>
  );
};

export const MainSelector: React.FC<MainSelectorProps> = ({
  selectedCarId,
  selectedTrackId,
  weather,
  timeOfDay,
  sessionMode,
  onSelectCar,
  onSelectTrack,
  onSetWeather,
  onSetTimeOfDay,
  onSetSessionMode,
  onOpenGarage,
  onOpenGraphics,
  onOpenControls,
  onStartDrive,
}) => {
  const [trackFilter, setTrackFilter] = useState<'all' | 'modern' | 'classic' | 'test'>('all');

  const filteredTracks = TRACK_LIST.filter((t) =>
    trackFilter === 'all' ? true : t.category === trackFilter
  );

  return (
    <div className="fixed inset-0 z-40 flex flex-col overflow-y-auto bg-gradient-to-br from-[#07090d] via-[#0e121a] to-[#17090c] p-6 text-white">
      {/* Header */}
      <div className="mx-auto mb-6 flex w-full max-w-7xl flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="rounded bg-f1-red px-2.5 py-0.5 text-xs font-black tracking-widest">
              SECTOR 3
            </span>
            <span className="text-xs font-semibold uppercase tracking-widest text-f1-cyan">
              240Hz Motorsport Simulation
            </span>
          </div>
          <h1 className="mt-1 text-2xl font-black tracking-tight md:text-3xl">
            F1 Multi-Era Grand Prix Simulator
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={onOpenGarage}
            className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold hover:bg-white/10"
          >
            <Wrench className="h-4 w-4 text-amber-400" /> Car Setup
          </button>
          <button
            onClick={onOpenControls}
            className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold hover:bg-white/10"
          >
            <Sliders className="h-4 w-4 text-sky-400" /> Controls & Wheel
          </button>
          <button
            onClick={onOpenGraphics}
            className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold hover:bg-white/10"
          >
            <Settings className="h-4 w-4 text-purple-400" /> Graphics
          </button>
          <button
            onClick={onStartDrive}
            className="flex items-center gap-2 rounded-xl bg-f1-red px-7 py-3 text-sm font-black tracking-wider text-white shadow-lg shadow-red-600/40 ring-1 ring-white/25 transition hover:scale-[1.02] hover:bg-red-600"
          >
            <Play className="h-4 w-4 fill-current" /> START RACE
          </button>
        </div>
      </div>

      <div className="mx-auto grid w-full max-w-7xl grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Column: 6 Iconic Car Eras + Session Controls */}
        <div className="flex flex-col gap-4 lg:col-span-5">
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <h2 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-slate-300">
              <Trophy className="h-4 w-4 text-f1-red" /> Select Car Era (6 Specs)
            </h2>
            <div className="flex flex-col gap-2">
              {CAR_LIST.map((car) => {
                const active = car.id === selectedCarId;
                return (
                  <button
                    key={car.id}
                    onClick={() => onSelectCar(car.id)}
                    className={`flex flex-col gap-1 rounded-xl border p-3 text-left transition ${
                      active
                        ? 'border-f1-red bg-f1-red/15'
                        : 'border-white/10 bg-black/30 hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold">{car.name}</span>
                      <span className="rounded bg-white/10 px-2 py-0.5 font-mono text-[10px] font-bold text-f1-cyan">
                        {car.eraLabel}
                      </span>
                    </div>
                    <p className="text-[11px] leading-relaxed text-slate-400">{car.summary}</p>
                    <div className="mt-1 flex flex-wrap gap-3 font-mono text-[10px] text-slate-300">
                      <span>{car.chassis.massKg} kg</span>
                      <span>{car.powertrain.maxRpm.toLocaleString()} RPM</span>
                      <span>{car.powertrain.cylinders} Cyl</span>
                      <span>{car.powertrain.gearbox.speeds}-Spd</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Session, Weather & Time of Day */}
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-xs">
            <h3 className="mb-3 font-bold uppercase tracking-wider text-slate-300">
              Session & Track Conditions
            </h3>
            <div className="grid grid-cols-3 gap-2 mb-3">
              {(
                [
                  ['hotlap', 'Hotlap'],
                  ['traffic', 'Traffic / DRS'],
                  ['skidpad', 'Skidpad Lab'],
                ] as Array<[SessionMode, string]>
              ).map(([m, lbl]) => (
                <button
                  key={m}
                  onClick={() => onSetSessionMode(m)}
                  className={`rounded-lg py-2 font-bold ${
                    sessionMode === m ? 'bg-f1-cyan text-black' : 'bg-white/5 text-slate-300'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="mb-1 flex items-center gap-1 text-slate-400">
                  <CloudRain className="h-3.5 w-3.5" /> Weather
                </div>
                <div className="flex gap-1">
                  {(['dry', 'damp', 'wet'] as WeatherCondition[]).map((w) => (
                    <button
                      key={w}
                      onClick={() => onSetWeather(w)}
                      className={`flex-1 rounded py-1.5 capitalize font-semibold ${
                        weather === w ? 'bg-sky-500 text-black' : 'bg-white/5 text-slate-300'
                      }`}
                    >
                      {w}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="mb-1 flex items-center gap-1 text-slate-400">
                  <Sun className="h-3.5 w-3.5" /> Time of Day
                </div>
                <div className="flex gap-1">
                  {(['dawn', 'noon', 'sunset', 'night'] as TimeOfDay[]).map((t) => (
                    <button
                      key={t}
                      onClick={() => onSetTimeOfDay(t)}
                      className={`flex-1 rounded py-1.5 capitalize font-semibold ${
                        timeOfDay === t ? 'bg-amber-400 text-black' : 'bg-white/5 text-slate-300'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: All 24 Modern + 4 Classic + Skidpad Circuits */}
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 lg:col-span-7">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-slate-300">
              <Flag className="h-4 w-4 text-f1-cyan" /> Circuits ({filteredTracks.length})
            </h2>
            <div className="flex gap-1.5 text-xs">
              {[
                ['all', 'All (29)'],
                ['modern', 'Modern Calendar (24)'],
                ['classic', 'Classics (4)'],
                ['test', 'Test Lab'],
              ].map(([f, lbl]) => (
                <button
                  key={f}
                  onClick={() => setTrackFilter(f as typeof trackFilter)}
                  className={`rounded-lg px-2.5 py-1 font-semibold ${
                    trackFilter === f ? 'bg-f1-red text-white' : 'bg-white/5 text-slate-300'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="grid max-h-[650px] grid-cols-1 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2">
            {filteredTracks.map((tr) => {
              const active = tr.id === selectedTrackId;
              return (
                <button
                  key={tr.id}
                  onClick={() => onSelectTrack(tr.id)}
                  className={`flex items-center gap-3 rounded-xl border p-2.5 text-left transition ${
                    active
                      ? 'border-f1-cyan bg-f1-cyan/10'
                      : 'border-white/10 bg-black/30 hover:border-white/25'
                  }`}
                >
                  <TrackSilhouette track={tr} active={active} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      {tr.calendarRound && (
                        <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[9px] font-bold text-slate-300">
                          R{tr.calendarRound}
                        </span>
                      )}
                      {tr.category === 'classic' && (
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-300">
                          CLASSIC
                        </span>
                      )}
                    </div>
                    <div className="truncate text-xs font-bold text-white">{tr.name}</div>
                    <div className="text-[11px] text-slate-400">
                      {tr.city}, {tr.country}
                    </div>
                    <div className="mt-0.5 text-[9px] font-bold uppercase tracking-wider text-amber-300/80">
                      {tr.geometryProvenance?.confidence === 'synthetic'
                        ? 'Synthetic Test Geometry'
                        : tr.geometryProvenance?.confidence === 'provisional'
                          ? 'Provisional Reconstruction'
                          : tr.geometryProvenance?.confidence ?? 'Unclassified Geometry'}
                    </div>
                    <div className="mt-1 flex gap-2 font-mono text-[10px] text-slate-300">
                      <span>{(tr.lengthMeters / 1000).toFixed(3)} km</span>
                      <span>· {tr.drsZones.length} DRS</span>
                      {tr.floodlights && <span>· Night</span>}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Sticky Bottom Race Launch Bar */}
      <div className="sticky bottom-0 mx-auto mt-6 flex w-full max-w-7xl flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/15 bg-[#0b0e14]/95 px-5 py-3.5 shadow-2xl backdrop-blur-md">
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <div>
            <span className="text-[10px] uppercase tracking-wider text-slate-400">Selected Car</span>
            <div className="font-bold text-white">
              {CAR_LIST.find((c) => c.id === selectedCarId)?.name}
            </div>
          </div>
          <div className="h-6 w-px bg-white/15" />
          <div>
            <span className="text-[10px] uppercase tracking-wider text-slate-400">Circuit</span>
            <div className="font-bold text-f1-cyan">
              {TRACK_LIST.find((t) => t.id === selectedTrackId)?.name}
            </div>
          </div>
          <div className="h-6 w-px bg-white/15 hidden sm:block" />
          <div className="hidden sm:block">
            <span className="text-[10px] uppercase tracking-wider text-slate-400">Conditions</span>
            <div className="font-semibold capitalize text-slate-200">
              {sessionMode} · {weather} · {timeOfDay}
            </div>
          </div>
        </div>

        <button
          onClick={onStartDrive}
          className="flex items-center gap-2 rounded-xl bg-f1-red px-8 py-3 text-sm font-black tracking-wider text-white shadow-lg shadow-red-600/40 ring-1 ring-white/25 transition hover:scale-[1.02] hover:bg-red-600"
        >
          <Play className="h-4 w-4 fill-current" /> START RACE
        </button>
      </div>
    </div>
  );
};
