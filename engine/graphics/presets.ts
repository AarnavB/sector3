import * as THREE from 'three';
import { GraphicsPresetId, GraphicsSettings } from '../types';

export const GRAPHICS_PRESETS: Record<GraphicsPresetId, GraphicsSettings> = {
  ultra: {
    preset: 'ultra',
    resolutionScale: 1.25,
    shadowResolution: 4096,
    shadowDistance: 240,
    reflectionQuality: 'dynamic',
    particleDensity: 1.0,
    tracksideLodDistance: 650,
    postProcessing: true,
    bloom: true,
    motionBlur: true,
    antialiasing: 'msaa',
    fpsLimit: 0,
    showFpsOverlay: true,
    showHalo: true,
    renderRubberMarbles: true,
    heatShimmer: true,
  },
  high: {
    preset: 'high',
    resolutionScale: 1.0,
    shadowResolution: 2048,
    shadowDistance: 160,
    reflectionQuality: 'static',
    particleDensity: 0.75,
    tracksideLodDistance: 450,
    postProcessing: true,
    bloom: true,
    motionBlur: false,
    antialiasing: 'msaa',
    fpsLimit: 0,
    showFpsOverlay: true,
    showHalo: true,
    renderRubberMarbles: true,
    heatShimmer: true,
  },
  medium: {
    preset: 'medium',
    resolutionScale: 0.9,
    shadowResolution: 1024,
    shadowDistance: 110,
    reflectionQuality: 'static',
    particleDensity: 0.45,
    tracksideLodDistance: 300,
    postProcessing: true,
    bloom: false,
    motionBlur: false,
    antialiasing: 'fxaa',
    fpsLimit: 60,
    showFpsOverlay: true,
    showHalo: true,
    renderRubberMarbles: false,
    heatShimmer: false,
  },
  low: {
    preset: 'low',
    resolutionScale: 0.75,
    shadowResolution: 512,
    shadowDistance: 70,
    reflectionQuality: 'off',
    particleDensity: 0.2,
    tracksideLodDistance: 180,
    postProcessing: false,
    bloom: false,
    motionBlur: false,
    antialiasing: 'off',
    fpsLimit: 60,
    showFpsOverlay: true,
    showHalo: true,
    renderRubberMarbles: false,
    heatShimmer: false,
  },
  potato: {
    preset: 'potato',
    resolutionScale: 0.55,
    shadowResolution: 0,
    shadowDistance: 0,
    reflectionQuality: 'off',
    particleDensity: 0,
    tracksideLodDistance: 110,
    postProcessing: false,
    bloom: false,
    motionBlur: false,
    antialiasing: 'off',
    fpsLimit: 30,
    showFpsOverlay: true,
    showHalo: true,
    renderRubberMarbles: false,
    heatShimmer: false,
  },
};

/**
 * WebGPU-ready material abstraction layer: produces MeshPhysicalMaterial on High/Ultra
 * and lightweight MeshStandardMaterial / MeshLambertMaterial on Low/Potato.
 */
export function createAdaptiveCarMaterial(
  color: string,
  metalness: number,
  roughness: number,
  quality: GraphicsSettings,
  clearcoat = 0.85
): THREE.Material {
  if (quality.preset === 'ultra' || quality.preset === 'high') {
    return new THREE.MeshPhysicalMaterial({
      color,
      metalness,
      roughness,
      clearcoat,
      clearcoatRoughness: 0.12,
      envMapIntensity: quality.reflectionQuality === 'dynamic' ? 1.4 : 0.9,
    });
  }
  if (quality.preset === 'medium' || quality.preset === 'low') {
    return new THREE.MeshStandardMaterial({
      color,
      metalness: metalness * 0.7,
      roughness: Math.max(0.25, roughness),
    });
  }
  return new THREE.MeshLambertMaterial({ color });
}

/**
 * Procedural CanvasTexture generator for carbon fiber weave & weathered asphalt PBR maps.
 */
export function createCarbonWeaveTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#14161a';
  ctx.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 8) {
    for (let x = 0; x < 64; x += 8) {
      const diag = ((x + y) / 8) % 2 === 0;
      ctx.fillStyle = diag ? '#22262e' : '#0f1115';
      ctx.fillRect(x, y, 4, 8);
      ctx.fillStyle = diag ? '#191d24' : '#262b34';
      ctx.fillRect(x + 4, y, 4, 8);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  return tex;
}

export function createAsphaltTexture(wet: boolean, marbles: boolean): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = wet ? '#1a1e24' : '#26282d';
  ctx.fillRect(0, 0, 256, 256);

  // Aggregate grain
  for (let i = 0; i < 4500; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const v = 30 + Math.floor(Math.random() * 35);
    ctx.fillStyle = `rgb(${v},${v},${v + 2})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Darkened racing groove in center + rubber marbles near edges
  const grad = ctx.createLinearGradient(0, 0, 256, 0);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(0.35, 'rgba(10,10,12,0.32)');
  grad.addColorStop(0.5, 'rgba(8,8,10,0.42)');
  grad.addColorStop(0.65, 'rgba(10,10,12,0.32)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  if (marbles) {
    ctx.fillStyle = 'rgba(10,10,12,0.75)';
    for (let i = 0; i < 160; i++) {
      const edgeX = Math.random() < 0.5 ? 12 + Math.random() * 44 : 200 + Math.random() * 44;
      const y = Math.random() * 256;
      ctx.fillRect(edgeX, y, 2.5, 3);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 280);
  return tex;
}
