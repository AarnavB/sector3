import { CarPhysicsSnapshot, CarSpec } from '../types';

/**
 * Procedural Web Audio API F1 synthesizer:
 * - Cylinder-count & firing-order engine synthesis + exhaust resonance
 * - Turbo spool & blow-off valve chirp
 * - MGU-K electric whine
 * - Gear-shift clunk & ignition-cut pop
 * - Kerb rumble, tire scrub/lockup squeal, floor bottoming scrape, and wind rush
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;

  // Engine bank
  private oscPrimary: OscillatorNode | null = null;
  private oscHarmonic2: OscillatorNode | null = null;
  private oscHarmonic3: OscillatorNode | null = null;
  private oscSub: OscillatorNode | null = null;
  private shaper: WaveShaperNode | null = null;
  private exhaustFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  // Turbo / MGU-K whine
  private whineOsc: OscillatorNode | null = null;
  private whineGain: GainNode | null = null;

  // Noise sources (wind, tire squeal, kerb, scrape)
  private noiseSource: AudioBufferSourceNode | null = null;
  private tireFilter: BiquadFilterNode | null = null;
  private tireGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;

  private kerbOsc: OscillatorNode | null = null;
  private kerbGain: GainNode | null = null;

  private scrapeFilter: BiquadFilterNode | null = null;
  private scrapeGain: GainNode | null = null;

  private carSpec: CarSpec;
  private muted = false;
  private volume = 0.65;
  private lastShiftCounter = 0;
  private lastBoostBar = 0;
  private initialized = false;

  constructor(carSpec: CarSpec) {
    this.carSpec = carSpec;
  }

  public async init(): Promise<void> {
    if (this.initialized) {
      if (this.ctx?.state === 'suspended') {
        await this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.volume;
    this.masterGain.connect(this.ctx.destination);

    // Waveshaper for raspy exhaust harmonic saturation
    this.shaper = this.ctx.createWaveShaper();
    this.updateWaveshaper(this.carSpec.audio.raspyFactor);

    this.exhaustFilter = this.ctx.createBiquadFilter();
    this.exhaustFilter.type = 'peaking';
    this.exhaustFilter.frequency.value = this.carSpec.audio.exhaustResonanceHz;
    this.exhaustFilter.Q.value = this.carSpec.audio.exhaustQ;
    this.exhaustFilter.gain.value = 9;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.0;

    this.shaper.connect(this.exhaustFilter);
    this.exhaustFilter.connect(this.engineGain);
    this.engineGain.connect(this.masterGain);

    // Engine oscillators
    this.oscPrimary = this.ctx.createOscillator();
    this.oscPrimary.type = 'sawtooth';
    const g1 = this.ctx.createGain();
    g1.gain.value = 0.45;
    this.oscPrimary.connect(g1);
    g1.connect(this.shaper);

    this.oscHarmonic2 = this.ctx.createOscillator();
    this.oscHarmonic2.type = 'triangle';
    const g2 = this.ctx.createGain();
    g2.gain.value = 0.32;
    this.oscHarmonic2.connect(g2);
    g2.connect(this.shaper);

    this.oscHarmonic3 = this.ctx.createOscillator();
    this.oscHarmonic3.type = 'sawtooth';
    const g3 = this.ctx.createGain();
    g3.gain.value = 0.18;
    this.oscHarmonic3.connect(g3);
    g3.connect(this.shaper);

    this.oscSub = this.ctx.createOscillator();
    this.oscSub.type = 'sine';
    const gSub = this.ctx.createGain();
    gSub.gain.value = 0.35;
    this.oscSub.connect(gSub);
    gSub.connect(this.engineGain);

    this.oscPrimary.start();
    this.oscHarmonic2.start();
    this.oscHarmonic3.start();
    this.oscSub.start();

    // Turbo / MGU-K whine
    this.whineOsc = this.ctx.createOscillator();
    this.whineOsc.type = 'sine';
    this.whineGain = this.ctx.createGain();
    this.whineGain.gain.value = 0;
    this.whineOsc.connect(this.whineGain);
    this.whineGain.connect(this.masterGain);
    this.whineOsc.start();

    // Shared white/pink noise buffer for tire squeal, wind, bottoming sparks/scrape
    const bufLen = this.ctx.sampleRate * 2;
    const noiseBuf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    let b0 = 0;
    for (let i = 0; i < bufLen; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.96 * b0 + white * 0.04;
      data[i] = white * 0.5 + b0 * 2.0;
    }

    this.noiseSource = this.ctx.createBufferSource();
    this.noiseSource.buffer = noiseBuf;
    this.noiseSource.loop = true;

    this.tireFilter = this.ctx.createBiquadFilter();
    this.tireFilter.type = 'bandpass';
    this.tireFilter.frequency.value = 1150;
    this.tireFilter.Q.value = 5.2;
    this.tireGain = this.ctx.createGain();
    this.tireGain.gain.value = 0;
    this.noiseSource.connect(this.tireFilter);
    this.tireFilter.connect(this.tireGain);
    this.tireGain.connect(this.masterGain);

    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = 'lowpass';
    this.windFilter.frequency.value = 650;
    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0;
    this.noiseSource.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.masterGain);

    this.scrapeFilter = this.ctx.createBiquadFilter();
    this.scrapeFilter.type = 'bandpass';
    this.scrapeFilter.frequency.value = 2600;
    this.scrapeFilter.Q.value = 1.6;
    this.scrapeGain = this.ctx.createGain();
    this.scrapeGain.gain.value = 0;
    this.noiseSource.connect(this.scrapeFilter);
    this.scrapeFilter.connect(this.scrapeGain);
    this.scrapeGain.connect(this.masterGain);

    this.noiseSource.start();

    // Kerb rumble oscillator
    this.kerbOsc = this.ctx.createOscillator();
    this.kerbOsc.type = 'triangle';
    this.kerbOsc.frequency.value = 48;
    this.kerbGain = this.ctx.createGain();
    this.kerbGain.gain.value = 0;
    this.kerbOsc.connect(this.kerbGain);
    this.kerbGain.connect(this.masterGain);
    this.kerbOsc.start();

    this.initialized = true;
  }

  private updateWaveshaper(raspy: number): void {
    if (!this.shaper) return;
    const n = 256;
    const curve = new Float32Array(n);
    const k = 1.5 + raspy * 12;
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = ((3 + k) * x * 20 * (Math.PI / 180)) / (Math.PI + k * Math.abs(x));
    }
    this.shaper.curve = curve;
  }

  public setCarSpec(spec: CarSpec): void {
    this.carSpec = spec;
    if (this.exhaustFilter) {
      this.exhaustFilter.frequency.value = spec.audio.exhaustResonanceHz;
      this.exhaustFilter.Q.value = spec.audio.exhaustQ;
    }
    this.updateWaveshaper(spec.audio.raspyFactor);
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.volume, this.ctx.currentTime, 0.03);
    }
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.03);
    }
  }

  public update(snap: CarPhysicsSnapshot, paused: boolean): void {
    if (!this.initialized || !this.ctx) return;
    if (paused) {
      this.engineGain?.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
      this.whineGain?.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
      this.tireGain?.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
      this.windGain?.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
      this.kerbGain?.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
      this.scrapeGain?.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
      return;
    }

    const now = this.ctx.currentTime;
    const pt = this.carSpec.powertrain;

    // 4-stroke firing frequency = (RPM / 60) * (cylinders / 2)
    // Firing order irregularity imparts subtle harmonic offset
    const firingOrderWeight = (pt.firingOrder[0] + pt.firingOrder[1]) * 0.002;
    const firingHz = Math.max(25, (snap.rpm / 60) * (pt.cylinders / 2));

    this.oscPrimary?.frequency.setTargetAtTime(firingHz, now, 0.015);
    this.oscHarmonic2?.frequency.setTargetAtTime(firingHz * (1.5 + firingOrderWeight), now, 0.015);
    this.oscHarmonic3?.frequency.setTargetAtTime(firingHz * 2.0, now, 0.015);
    this.oscSub?.frequency.setTargetAtTime(firingHz * 0.5, now, 0.015);

    const loadVol = 0.14 + snap.throttleApplied * 0.22;
    const rpmNorm = snap.rpm / pt.maxRpm;
    this.engineGain?.gain.setTargetAtTime(loadVol * (0.65 + 0.35 * rpmNorm), now, 0.02);

    // Exhaust resonance sweeps upward with RPM
    const resHz = this.carSpec.audio.exhaustResonanceHz * (0.7 + 0.85 * rpmNorm);
    this.exhaustFilter?.frequency.setTargetAtTime(resHz, now, 0.03);

    // Turbo spool & MGU-K whine
    if (this.whineOsc && this.whineGain) {
      const baseWhine = this.carSpec.audio.whinePitchHz || 700;
      const boostFactor = Math.max(0, snap.turboBoostBar / 2.5);
      const ersFactor = snap.ersDeploying ? 0.55 : 0.12;
      const whineFreq = baseWhine * (0.45 + 0.9 * rpmNorm + 0.4 * boostFactor);
      const whineVol =
        this.carSpec.audio.whineGain * (0.25 * rpmNorm + 0.45 * boostFactor + ersFactor) * 0.22;
      this.whineOsc.frequency.setTargetAtTime(whineFreq, now, 0.02);
      this.whineGain.gain.setTargetAtTime(whineVol, now, 0.03);
    }

    // Blow-off valve flutter when lifting off high turbo boost
    if (
      pt.turbo.enabled &&
      pt.turbo.blowOffWhine > 0.5 &&
      this.lastBoostBar > 1.2 &&
      snap.throttleApplied < 0.12
    ) {
      this.triggerBlowOff();
    }
    this.lastBoostBar = snap.turboBoostBar;

    // Gear-shift clunk
    if (snap.shiftClunkTrigger !== this.lastShiftCounter) {
      this.lastShiftCounter = snap.shiftClunkTrigger;
      this.triggerShiftClunk();
    }

    // Tire scrub & lockup squeal
    const maxLock = Math.max(...snap.tires.map((t) => t.lockup));
    const tireLevel = Math.max(snap.tireScrubIntensity * 0.18, maxLock * 0.25);
    this.tireFilter?.frequency.setTargetAtTime(950 + maxLock * 650, now, 0.03);
    this.tireGain?.gain.setTargetAtTime(tireLevel, now, 0.025);

    // Kerb rumble
    this.kerbOsc?.frequency.setTargetAtTime(38 + snap.speedKph * 0.18, now, 0.02);
    this.kerbGain?.gain.setTargetAtTime(snap.kerbRumbleIntensity * 0.24, now, 0.02);

    // Floor bottoming titanium scrape
    this.scrapeGain?.gain.setTargetAtTime(snap.bottomingIntensity * 0.16, now, 0.02);

    // Wind rush
    const speedFrac = Math.min(1, snap.speedKph / 340);
    this.windFilter?.frequency.setTargetAtTime(300 + speedFrac * 1800, now, 0.04);
    this.windGain?.gain.setTargetAtTime(speedFrac * speedFrac * 0.14, now, 0.04);
  }

  private triggerShiftClunk(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.065);
    const clunkLevel = this.carSpec.powertrain.gearbox.seamless ? 0.12 : 0.28;
    g.gain.setValueAtTime(clunkLevel, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  private triggerBlowOff(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(2800, now);
    osc.frequency.exponentialRampToValueAtTime(1250, now + 0.16);
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  public dispose(): void {
    try {
      this.oscPrimary?.stop();
      this.oscHarmonic2?.stop();
      this.oscHarmonic3?.stop();
      this.oscSub?.stop();
      this.whineOsc?.stop();
      this.noiseSource?.stop();
      this.kerbOsc?.stop();
      this.ctx?.close();
    } catch {
      // ignore cleanup errors
    }
    this.initialized = false;
  }
}
