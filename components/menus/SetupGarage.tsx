'use client';

import React, { useState } from 'react';
import { RotateCcw, X } from 'lucide-react';
import { CarSetup, CarSpec, DifferentialType, TireCompoundId } from '@/engine/types';

interface SetupGarageProps {
  carSpec: CarSpec;
  setup: CarSetup;
  onChange: (next: CarSetup) => void;
  onClose: () => void;
}

export const SetupGarage: React.FC<SetupGarageProps> = ({
  carSpec,
  setup,
  onChange,
  onClose,
}) => {
  const [tab, setTab] = useState<'aero' | 'susp' | 'diff' | 'tires'>('aero');

  const update = <K extends keyof CarSetup>(key: K, val: CarSetup[K]) => {
    onChange({ ...setup, [key]: val });
  };

  const SliderRow = ({
    label,
    value,
    min,
    max,
    step,
    unit,
    onSet,
  }: {
    label: string;
    value: number;
    min: number;
    max: number;
    step: number;
    unit: string;
    onSet: (v: number) => void;
  }) => (
    <div className="flex flex-col gap-1">
      <div className="flex justify-between text-xs">
        <span className="text-slate-300">{label}</span>
        <span className="font-mono font-bold text-white">
          {value.toFixed(step < 0.1 ? 2 : step < 1 ? 1 : 0)} {unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onSet(parseFloat(e.target.value))}
        className="h-1.5 w-full accent-f1-red cursor-pointer"
      />
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-2xl rounded-2xl border border-white/15 bg-f1-panel p-6 text-white shadow-2xl">
        <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
          <div>
            <h2 className="text-lg font-bold">Engineering Setup Garage</h2>
            <p className="text-xs text-slate-400">{carSpec.name} ({carSpec.eraLabel})</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => onChange({ ...carSpec.defaultSetup })}
              className="flex items-center gap-1 rounded-lg border border-white/15 px-3 py-1.5 text-xs hover:bg-white/10"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset Baseline
            </button>
            <button onClick={onClose} className="rounded-lg p-1.5 hover:bg-white/10">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="mb-5 flex gap-2">
          {[
            ['aero', 'Aero & Ride Height'],
            ['susp', 'Suspension & Geometry'],
            ['diff', 'Differential & Brakes'],
            ['tires', 'Tires & Pressures'],
          ].map(([id, lbl]) => (
            <button
              key={id}
              onClick={() => setTab(id as typeof tab)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                tab === id
                  ? 'bg-f1-red text-white'
                  : 'bg-white/5 text-slate-300 hover:bg-white/10'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {tab === 'aero' && (
            <>
              <SliderRow
                label="Front Wing Angle"
                value={setup.frontWingAngle}
                min={5}
                max={40}
                step={1}
                unit="deg"
                onSet={(v) => update('frontWingAngle', v)}
              />
              <SliderRow
                label="Rear Wing Angle"
                value={setup.rearWingAngle}
                min={5}
                max={45}
                step={1}
                unit="deg"
                onSet={(v) => update('rearWingAngle', v)}
              />
              <SliderRow
                label="Front Ride Height"
                value={setup.frontRideHeightMm}
                min={8}
                max={40}
                step={1}
                unit="mm"
                onSet={(v) => update('frontRideHeightMm', v)}
              />
              <SliderRow
                label="Rear Ride Height"
                value={setup.rearRideHeightMm}
                min={18}
                max={65}
                step={1}
                unit="mm"
                onSet={(v) => update('rearRideHeightMm', v)}
              />
            </>
          )}

          {tab === 'susp' && (
            <>
              <SliderRow
                label="Front Spring Stiffness"
                value={setup.frontSpringRate}
                min={90}
                max={300}
                step={5}
                unit="N/mm"
                onSet={(v) => update('frontSpringRate', v)}
              />
              <SliderRow
                label="Rear Spring Stiffness"
                value={setup.rearSpringRate}
                min={90}
                max={280}
                step={5}
                unit="N/mm"
                onSet={(v) => update('rearSpringRate', v)}
              />
              <SliderRow
                label="Front Bump / Rebound"
                value={setup.frontBumpDamping}
                min={0.5}
                max={1.8}
                step={0.05}
                unit="x"
                onSet={(v) => {
                  update('frontBumpDamping', v);
                  update('frontReboundDamping', v);
                }}
              />
              <SliderRow
                label="Rear Bump / Rebound"
                value={setup.rearBumpDamping}
                min={0.5}
                max={1.8}
                step={0.05}
                unit="x"
                onSet={(v) => {
                  update('rearBumpDamping', v);
                  update('rearReboundDamping', v);
                }}
              />
              <SliderRow
                label="Front Anti-Roll Bar"
                value={setup.frontAntiRollBar}
                min={30}
                max={160}
                step={5}
                unit="N/mm"
                onSet={(v) => update('frontAntiRollBar', v)}
              />
              <SliderRow
                label="Rear Anti-Roll Bar"
                value={setup.rearAntiRollBar}
                min={30}
                max={150}
                step={5}
                unit="N/mm"
                onSet={(v) => update('rearAntiRollBar', v)}
              />
              <SliderRow
                label="Front Camber"
                value={setup.frontCamberDeg}
                min={-4.5}
                max={-1.5}
                step={0.1}
                unit="°"
                onSet={(v) => update('frontCamberDeg', v)}
              />
              <SliderRow
                label="Rear Camber"
                value={setup.rearCamberDeg}
                min={-3.0}
                max={-0.5}
                step={0.1}
                unit="°"
                onSet={(v) => update('rearCamberDeg', v)}
              />
              <SliderRow
                label="Front Toe"
                value={setup.frontToeDeg}
                min={-0.3}
                max={0.2}
                step={0.02}
                unit="°"
                onSet={(v) => update('frontToeDeg', v)}
              />
              <SliderRow
                label="Rear Toe"
                value={setup.rearToeDeg}
                min={-0.1}
                max={0.45}
                step={0.02}
                unit="°"
                onSet={(v) => update('rearToeDeg', v)}
              />
            </>
          )}

          {tab === 'diff' && (
            <>
              <div className="flex flex-col gap-1">
                <span className="text-xs text-slate-300">Differential Type</span>
                <select
                  value={setup.diffType}
                  onChange={(e) => update('diffType', e.target.value as DifferentialType)}
                  className="rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-xs"
                >
                  <option value="viscous">Viscous / Clutch LSD (F1 Spec)</option>
                  <option value="open">Open Differential</option>
                  <option value="locked">Spool / Locked</option>
                </select>
              </div>
              <SliderRow
                label="Diff On-Throttle Lock"
                value={setup.diffOnThrottle}
                min={20}
                max={100}
                step={2}
                unit="%"
                onSet={(v) => update('diffOnThrottle', v)}
              />
              <SliderRow
                label="Diff Off-Throttle Lock"
                value={setup.diffOffThrottle}
                min={15}
                max={100}
                step={2}
                unit="%"
                onSet={(v) => update('diffOffThrottle', v)}
              />
              <SliderRow
                label="Diff Preload"
                value={setup.diffPreloadNm}
                min={0}
                max={160}
                step={5}
                unit="Nm"
                onSet={(v) => update('diffPreloadNm', v)}
              />
              <SliderRow
                label="Front Brake Bias"
                value={setup.brakeBiasFront}
                min={50}
                max={66}
                step={0.5}
                unit="% F"
                onSet={(v) => update('brakeBiasFront', v)}
              />
              <SliderRow
                label="Brake Pressure"
                value={setup.brakePressurePct}
                min={70}
                max={100}
                step={1}
                unit="%"
                onSet={(v) => update('brakePressurePct', v)}
              />
            </>
          )}

          {tab === 'tires' && (
            <>
              <div className="col-span-full flex flex-wrap gap-2">
                {(['soft', 'medium', 'hard', 'inter', 'wet'] as TireCompoundId[]).map((c) => (
                  <button
                    key={c}
                    onClick={() => update('tireCompound', c)}
                    className={`rounded-lg border px-4 py-2 text-xs font-bold uppercase ${
                      setup.tireCompound === c
                        ? 'border-f1-red bg-f1-red/20 text-white'
                        : 'border-white/15 bg-white/5 text-slate-300'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
              <SliderRow
                label="Front Cold Tire Pressure"
                value={setup.frontTirePressurePsi}
                min={19}
                max={26}
                step={0.5}
                unit="PSI"
                onSet={(v) => update('frontTirePressurePsi', v)}
              />
              <SliderRow
                label="Rear Cold Tire Pressure"
                value={setup.rearTirePressurePsi}
                min={17}
                max={24}
                step={0.5}
                unit="PSI"
                onSet={(v) => update('rearTirePressurePsi', v)}
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
};
