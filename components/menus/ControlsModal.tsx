'use client';

import React, { useState } from 'react';
import { Gamepad2, Keyboard, Mouse, Usb, X } from 'lucide-react';
import {
  AssistSettings,
  InputDeviceType,
  InputSettings,
  KeyBindings,
  TractionControlMode,
} from '@/engine/types';
import { HIDDeviceInfo } from '@/engine/input/InputManager';

interface ControlsModalProps {
  inputSettings: InputSettings;
  assists: AssistSettings;
  onChangeInputs: (next: InputSettings) => void;
  onChangeAssists: (next: AssistSettings) => void;
  onConnectWebHID: () => Promise<HIDDeviceInfo | null>;
  onClose: () => void;
}

export const ControlsModal: React.FC<ControlsModalProps> = ({
  inputSettings,
  assists,
  onChangeInputs,
  onChangeAssists,
  onConnectWebHID,
  onClose,
}) => {
  const [hidStatus, setHidStatus] = useState<string | null>(null);
  const [bindingTarget, setBindingTarget] = useState<keyof KeyBindings | null>(null);

  const handleBindKey = (key: keyof KeyBindings) => {
    setBindingTarget(key);
    const listener = (e: KeyboardEvent) => {
      e.preventDefault();
      onChangeInputs({
        ...inputSettings,
        keyBindings: { ...inputSettings.keyBindings, [key]: e.code },
      });
      setBindingTarget(null);
      window.removeEventListener('keydown', listener);
    };
    window.addEventListener('keydown', listener);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-white/15 bg-f1-panel p-6 text-white shadow-2xl">
        <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
          <div>
            <h2 className="text-lg font-bold">Controls, Wheel Calibration & Driving Assists</h2>
            <p className="text-xs text-slate-400">Keyboard, Mouse, Gamepad API & WebHID Steering Wheel Support</p>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 hover:bg-white/10">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Input Device Selector */}
        <div className="mb-5 grid grid-cols-2 gap-2 md:grid-cols-4">
          {[
            { id: 'keyboard', label: 'Keyboard', icon: Keyboard },
            { id: 'mouse', label: 'Mouse Steer', icon: Mouse },
            { id: 'gamepad', label: 'Gamepad', icon: Gamepad2 },
            { id: 'wheel', label: 'Wheel & Pedals', icon: Usb },
          ].map((d) => {
            const Icon = d.icon;
            return (
              <button
                key={d.id}
                onClick={() => onChangeInputs({ ...inputSettings, device: d.id as InputDeviceType })}
                className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-bold transition ${
                  inputSettings.device === d.id
                    ? 'border-f1-red bg-f1-red/20 text-white'
                    : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                }`}
              >
                <Icon className="h-4 w-4" />
                {d.label}
              </button>
            );
          })}
        </div>

        {/* Wheel & Pedals Calibration */}
        {inputSettings.device === 'wheel' && (
          <div className="mb-5 rounded-xl border border-cyan-500/30 bg-cyan-950/20 p-4 text-xs">
            <div className="mb-3 flex items-center justify-between">
              <span className="font-bold text-f1-cyan">WebHID / Multi-Axis Wheel Calibration</span>
              <button
                onClick={async () => {
                  const res = await onConnectWebHID();
                  setHidStatus(res ? `Connected: ${res.productName}` : 'Using Gamepad Multi-Axis Fallback');
                }}
                className="rounded-lg bg-f1-cyan px-3 py-1 font-bold text-black hover:opacity-90"
              >
                Pair WebHID Wheel
              </button>
            </div>
            {hidStatus && <div className="mb-2 text-emerald-300">{hidStatus}</div>}
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
              <div>
                <div className="flex justify-between">
                  <span>Steering Lock</span>
                  <span className="font-mono">{inputSettings.calibration.steeringLockDeg}°</span>
                </div>
                <input
                  type="range"
                  min={180}
                  max={900}
                  step={30}
                  value={inputSettings.calibration.steeringLockDeg}
                  onChange={(e) =>
                    onChangeInputs({
                      ...inputSettings,
                      calibration: { ...inputSettings.calibration, steeringLockDeg: Number(e.target.value) },
                    })
                  }
                  className="w-full accent-f1-cyan"
                />
              </div>
              <div>
                <div className="flex justify-between">
                  <span>FFB Gain</span>
                  <span className="font-mono">{Math.round(inputSettings.calibration.ffbGain * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.05}
                  value={inputSettings.calibration.ffbGain}
                  onChange={(e) =>
                    onChangeInputs({
                      ...inputSettings,
                      calibration: { ...inputSettings.calibration, ffbGain: Number(e.target.value) },
                    })
                  }
                  className="w-full accent-f1-cyan"
                />
              </div>
              <div>
                <div className="flex justify-between">
                  <span>Brake Gamma</span>
                  <span className="font-mono">{inputSettings.calibration.brakeGamma.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0.6}
                  max={2.2}
                  step={0.05}
                  value={inputSettings.calibration.brakeGamma}
                  onChange={(e) =>
                    onChangeInputs({
                      ...inputSettings,
                      calibration: { ...inputSettings.calibration, brakeGamma: Number(e.target.value) },
                    })
                  }
                  className="w-full accent-f1-cyan"
                />
              </div>
            </div>
          </div>
        )}

        {/* Keyboard & Mouse Tuning */}
        <div className="mb-5 grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
          <div className="rounded-xl border border-white/10 bg-white/5 p-3">
            <h3 className="mb-2 font-bold text-slate-200">Steering Curve & Keybinds</h3>
            <div className="mb-2">
              <div className="flex justify-between">
                <span>Keyboard Steer Speed</span>
                <span className="font-mono">{inputSettings.keyboardSteerSpeed.toFixed(1)}</span>
              </div>
              <input
                type="range"
                min={1.0}
                max={4.0}
                step={0.1}
                value={inputSettings.keyboardSteerSpeed}
                onChange={(e) =>
                  onChangeInputs({ ...inputSettings, keyboardSteerSpeed: Number(e.target.value) })
                }
                className="w-full accent-f1-red"
              />
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(Object.keys(inputSettings.keyBindings) as Array<keyof KeyBindings>).map((k) => (
                <button
                  key={k}
                  onClick={() => handleBindKey(k)}
                  className="flex items-center justify-between rounded bg-black/40 px-2 py-1 text-[11px] hover:bg-white/10"
                >
                  <span className="capitalize text-slate-400">{k}</span>
                  <span className="font-mono font-bold text-white">
                    {bindingTarget === k ? 'Press key...' : inputSettings.keyBindings[k]}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Assists */}
          <div className="rounded-xl border border-white/10 bg-white/5 p-3">
            <h3 className="mb-2 font-bold text-slate-200">Driving Assists</h3>
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <span>Traction Control</span>
                <select
                  value={assists.tractionControl}
                  onChange={(e) =>
                    onChangeAssists({ ...assists, tractionControl: e.target.value as TractionControlMode })
                  }
                  className="rounded border border-white/15 bg-black/40 px-2 py-1"
                >
                  <option value="off">Off (Raw)</option>
                  <option value="medium">Medium</option>
                  <option value="full">Full</option>
                </select>
              </div>
              <div className="flex items-center justify-between">
                <span>Dynamic Racing Line</span>
                <select
                  value={assists.racingLine}
                  onChange={(e) =>
                    onChangeAssists({ ...assists, racingLine: e.target.value as AssistSettings['racingLine'] })
                  }
                  className="rounded border border-white/15 bg-black/40 px-2 py-1"
                >
                  <option value="off">Off</option>
                  <option value="2d">2D Surface</option>
                  <option value="3d">3D Braking Ribbons</option>
                </select>
              </div>
              <label className="flex items-center justify-between cursor-pointer">
                <span>Anti-Lock Brakes (ABS)</span>
                <input
                  type="checkbox"
                  checked={assists.abs}
                  onChange={(e) => onChangeAssists({ ...assists, abs: e.target.checked })}
                  className="accent-f1-red"
                />
              </label>
              <label className="flex items-center justify-between cursor-pointer">
                <span>Automatic Gearbox</span>
                <input
                  type="checkbox"
                  checked={assists.autoShift}
                  onChange={(e) => onChangeAssists({ ...assists, autoShift: e.target.checked })}
                  className="accent-f1-red"
                />
              </label>
              <div>
                <div className="flex justify-between">
                  <span>Steering Assist</span>
                  <span className="font-mono">{Math.round(assists.steeringAssist * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={assists.steeringAssist}
                  onChange={(e) =>
                    onChangeAssists({ ...assists, steeringAssist: Number(e.target.value) })
                  }
                  className="w-full accent-f1-red"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
