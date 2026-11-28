'use client';

import React from 'react';
import { X } from 'lucide-react';
import { GRAPHICS_PRESETS } from '@/engine/graphics/presets';
import { AntialiasingMode, GraphicsPresetId, GraphicsSettings, ReflectionQuality } from '@/engine/types';

interface GraphicsSettingsModalProps {
  settings: GraphicsSettings;
  onChange: (next: GraphicsSettings) => void;
  onClose: () => void;
}

export const GraphicsSettingsModal: React.FC<GraphicsSettingsModalProps> = ({
  settings,
  onChange,
  onClose,
}) => {
  const applyPreset = (preset: GraphicsPresetId) => {
    onChange({ ...GRAPHICS_PRESETS[preset] });
  };

  const update = <K extends keyof GraphicsSettings>(key: K, value: GraphicsSettings[K]) => {
    onChange({ ...settings, [key]: value });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-2xl rounded-2xl border border-white/15 bg-f1-panel p-6 text-white shadow-2xl">
        <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
          <div>
            <h2 className="text-lg font-bold">Graphics & Scalability Engine</h2>
            <p className="text-xs text-slate-400">Live-applied quality presets from Ultra to Potato/Compatibility</p>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 hover:bg-white/10">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Presets */}
        <div className="mb-5 flex flex-wrap gap-2">
          {(['ultra', 'high', 'medium', 'low', 'potato'] as GraphicsPresetId[]).map((p) => (
            <button
              key={p}
              onClick={() => applyPreset(p)}
              className={`rounded-lg px-3.5 py-2 text-xs font-bold uppercase transition ${
                settings.preset === p
                  ? 'bg-f1-red text-white'
                  : 'bg-white/5 text-slate-300 hover:bg-white/15'
              }`}
            >
              {p === 'potato' ? 'Potato / Compat' : p}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
          <div>
            <div className="mb-1 flex justify-between">
              <span>Render Resolution Scale</span>
              <span className="font-mono font-bold">{settings.resolutionScale.toFixed(2)}x</span>
            </div>
            <input
              type="range"
              min={0.5}
              max={1.5}
              step={0.05}
              value={settings.resolutionScale}
              onChange={(e) => update('resolutionScale', parseFloat(e.target.value))}
              className="w-full accent-f1-red"
            />
          </div>

          <div>
            <div className="mb-1 flex justify-between">
              <span>Particle Density (Sparks/Spray/Smoke)</span>
              <span className="font-mono font-bold">{Math.round(settings.particleDensity * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.particleDensity}
              onChange={(e) => update('particleDensity', parseFloat(e.target.value))}
              className="w-full accent-f1-red"
            />
          </div>

          <div>
            <label className="mb-1 block text-slate-300">Shadow Resolution</label>
            <select
              value={settings.shadowResolution}
              onChange={(e) => update('shadowResolution', Number(e.target.value) as GraphicsSettings['shadowResolution'])}
              className="w-full rounded-lg border border-white/15 bg-black/40 px-3 py-2"
            >
              <option value={0}>Off</option>
              <option value={512}>512px (Low)</option>
              <option value={1024}>1024px (Medium)</option>
              <option value={2048}>2048px (High)</option>
              <option value={4096}>4096px (Ultra)</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-slate-300">Reflections</label>
            <select
              value={settings.reflectionQuality}
              onChange={(e) => update('reflectionQuality', e.target.value as ReflectionQuality)}
              className="w-full rounded-lg border border-white/15 bg-black/40 px-3 py-2"
            >
              <option value="off">Off</option>
              <option value="static">Static Environment Cubemap</option>
              <option value="dynamic">Dynamic PBR Clearcoat</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-slate-300">Anti-Aliasing</label>
            <select
              value={settings.antialiasing}
              onChange={(e) => update('antialiasing', e.target.value as AntialiasingMode)}
              className="w-full rounded-lg border border-white/15 bg-black/40 px-3 py-2"
            >
              <option value="msaa">MSAA</option>
              <option value="fxaa">FXAA</option>
              <option value="off">Off</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-slate-300">Trackside LOD Distance</label>
            <input
              type="range"
              min={100}
              max={800}
              step={25}
              value={settings.tracksideLodDistance}
              onChange={(e) => update('tracksideLodDistance', Number(e.target.value))}
              className="w-full accent-f1-red"
            />
          </div>

          <div className="col-span-full grid grid-cols-2 gap-2 pt-2 md:grid-cols-3">
            {[
              ['postProcessing', 'Post-Processing'],
              ['bloom', 'ACES Bloom'],
              ['motionBlur', 'Speed Vignette'],
              ['renderRubberMarbles', 'Track Rubber Marbles'],
              ['showHalo', 'Cockpit Halo Visible'],
              ['showFpsOverlay', 'Live FPS & Frame Time'],
            ].map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 rounded-lg bg-white/5 px-3 py-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(settings[key as keyof GraphicsSettings])}
                  onChange={(e) =>
                    update(key as keyof GraphicsSettings, e.target.checked as never)
                  }
                  className="accent-f1-red"
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
