import { CarPhysicsSnapshot, CarSpec } from '../types';
import {
  buildExhaustSpectrum,
  calculateEngineFrequencies,
  calculateEngineMix,
} from './audioModel';

/**
 * Layered Web Audio powertrain sound engine.
 *
 * This is a deliberately richer procedural approximation until licensed
 * onboard recordings are available. Per-era harmonic profiles are applied to
 * two exhaust-bank voices, with separate crankcase, intake, turbo/ERS, road,
 * tyre and transient layers. The graph uses a compressor and broad resonances
 * rather than a single narrow, aggressively boosted filter.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private engineBus: GainNode | null = null;
  private transientBus: GainNode | null = null;

  private engineOscillators: OscillatorNode[] = [];
  private engineVoiceGains: GainNode[] = [];
  private enginePanners: StereoPannerNode[] = [];
  private engineLowShelf: BiquadFilterNode[] = [];
  private engineBodyResonance: BiquadFilterNode[] = [];
  private engineExhaustResonance: BiquadFilterNode[] = [];
  private engineAirCut: BiquadFilterNode[] = [];

  private crankOscillator: OscillatorNode | null = null;
  private crankGain: GainNode | null = null;
  private crankFilter: BiquadFilterNode | null = null;

  private whineOscillators: OscillatorNode[] = [];
  private whineGains: GainNode[] = [];
  private whineFilter: BiquadFilterNode | null = null;

  private noiseSource: AudioBufferSourceNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private intakeFilter: BiquadFilterNode | null = null;
  private intakeGain: GainNode | null = null;
  private tireFilter: BiquadFilterNode | null = null;
  private tireGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private scrapeFilter: BiquadFilterNode | null = null;
  private scrapeGain: GainNode | null = null;
  private kerbOsc: OscillatorNode | null = null;
  private kerbGain: GainNode | null = null;

  private carSpec: CarSpec;
  private muted = false;
  private volume = 0.72;
  private lastShiftCounter = 0;
  private lastBoostBar = 0;
  private previousThrottle = 0;
  private previousRpm = 0;
  private initialized = false;

  constructor(carSpec: CarSpec) {
    this.carSpec = carSpec;
  }

  public async init(): Promise<void> {
    if (this.initialized) {
      if (this.ctx?.state === 'suspended') await this.ctx.resume();
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx({ latencyHint: 'interactive' });
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.volume;

    // Peak control preserves transient attack while preventing a harsh digital edge.
    this.compressor = this.ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -18;
    this.compressor.knee.value = 18;
    this.compressor.ratio.value = 3.2;
    this.compressor.attack.value = 0.004;
    this.compressor.release.value = 0.16;

    const outputHighPass = this.ctx.createBiquadFilter();
    outputHighPass.type = 'highpass';
    outputHighPass.frequency.value = 28;
    outputHighPass.Q.value = 0.55;

    const outputLowPass = this.ctx.createBiquadFilter();
    outputLowPass.type = 'lowpass';
    outputLowPass.frequency.value = 12500;
    outputLowPass.Q.value = 0.55;

    this.masterGain.connect(this.compressor);
    this.compressor.connect(outputHighPass);
    outputHighPass.connect(outputLowPass);
    outputLowPass.connect(this.ctx.destination);

    this.engineBus = this.ctx.createGain();
    this.engineBus.gain.value = 0.92;
    this.engineBus.connect(this.masterGain);

    this.transientBus = this.ctx.createGain();
    this.transientBus.gain.value = 0.8;
    this.transientBus.connect(this.masterGain);

    this.createEngineVoices();
    this.createNoiseBed();
    this.createWhineVoices();
    this.createKerbVoice();

    this.initialized = true;
    await this.ctx.resume();
  }

  private createEngineVoices(): void {
    if (!this.ctx || !this.engineBus) return;

    const ctx = this.ctx;
    const engineBus = this.engineBus;
    const phaseOffsets = [-0.13, 0.17];
    const pans = [-0.28, 0.28];

    this.engineOscillators = [];
    this.engineVoiceGains = [];
    this.enginePanners = [];
    this.engineLowShelf = [];
    this.engineBodyResonance = [];
    this.engineExhaustResonance = [];
    this.engineAirCut = [];

    for (let index = 0; index < 2; index++) {
      const oscillator = ctx.createOscillator();
      oscillator.setPeriodicWave(this.createExhaustWave(index));
      oscillator.frequency.value = 120;

      const voiceGain = ctx.createGain();
      voiceGain.gain.value = 0;

      const panner = ctx.createStereoPanner();
      panner.pan.value = pans[index];

      const lowShelf = ctx.createBiquadFilter();
      lowShelf.type = 'lowshelf';
      lowShelf.frequency.value = 155;
      lowShelf.gain.value = 3.4;

      const body = ctx.createBiquadFilter();
      body.type = 'peaking';
      body.frequency.value = this.carSpec.audio.exhaustResonanceHz * 0.78;
      body.Q.value = 1.25;
      body.gain.value = 3.0;

      const exhaust = ctx.createBiquadFilter();
      exhaust.type = 'peaking';
      exhaust.frequency.value = this.carSpec.audio.exhaustResonanceHz * 1.55;
      exhaust.Q.value = 1.05;
      exhaust.gain.value = 1.8;

      const airCut = ctx.createBiquadFilter();
      airCut.type = 'lowpass';
      airCut.frequency.value = 6900;
      airCut.Q.value = 0.6;

      oscillator.connect(voiceGain);
      voiceGain.connect(panner);
      panner.connect(lowShelf);
      lowShelf.connect(body);
      body.connect(exhaust);
      exhaust.connect(airCut);
      airCut.connect(engineBus);

      oscillator.start();
      this.engineOscillators.push(oscillator);
      this.engineVoiceGains.push(voiceGain);
      this.enginePanners.push(panner);
      this.engineLowShelf.push(lowShelf);
      this.engineBodyResonance.push(body);
      this.engineExhaustResonance.push(exhaust);
      this.engineAirCut.push(airCut);
    }

    // Crank / block-order layer supplies the mechanical body missing from a
    // pure firing-frequency oscillator. It is kept dark and below the exhaust.
    this.crankOscillator = ctx.createOscillator();
    this.crankOscillator.type = 'triangle';
    this.crankOscillator.frequency.value = 70;

    this.crankGain = ctx.createGain();
    this.crankGain.gain.value = 0;

    this.crankFilter = ctx.createBiquadFilter();
    this.crankFilter.type = 'lowpass';
    this.crankFilter.frequency.value = 720;
    this.crankFilter.Q.value = 0.72;

    this.crankOscillator.connect(this.crankGain);
    this.crankGain.connect(this.crankFilter);
    this.crankFilter.connect(engineBus);
    this.crankOscillator.start();
  }

  private createExhaustWave(bankIndex: number): PeriodicWave {
    if (!this.ctx) throw new Error('Audio context not initialized');
    const phaseOffsets = [-0.13, 0.17];
    const spectrum = buildExhaustSpectrum(
      this.carSpec.audio.fundamentalHarmonics,
      this.carSpec.audio.raspyFactor,
      phaseOffsets[bankIndex]
    );
    return this.ctx.createPeriodicWave(spectrum.real, spectrum.imag, {
      disableNormalization: false,
    });
  }

  private createNoiseBed(): void {
    if (!this.ctx || !this.masterGain || !this.engineBus) return;
    const ctx = this.ctx;
    const length = Math.max(1, Math.floor(ctx.sampleRate * 3));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const samples = buffer.getChannelData(0);

    // Deterministic pink-ish noise: less brittle than white-noise hiss.
    let low = 0;
    let mid = 0;
    let high = 0;
    let seed = 0x52ec70;
    for (let i = 0; i < length; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const white = (seed / 0xffffffff) * 2 - 1;
      low = 0.985 * low + 0.015 * white;
      mid = 0.82 * mid + 0.18 * white;
      high = white - mid;
      samples[i] = low * 0.78 + (mid - low) * 0.58 + high * 0.09;
    }
    this.noiseBuffer = buffer;

    this.noiseSource = ctx.createBufferSource();
    this.noiseSource.buffer = buffer;
    this.noiseSource.loop = true;

    this.intakeFilter = ctx.createBiquadFilter();
    this.intakeFilter.type = 'bandpass';
    this.intakeFilter.frequency.value = 1150;
    this.intakeFilter.Q.value = 0.8;
    this.intakeGain = ctx.createGain();
    this.intakeGain.gain.value = 0;
    this.noiseSource.connect(this.intakeFilter);
    this.intakeFilter.connect(this.intakeGain);
    this.intakeGain.connect(this.engineBus);

    this.tireFilter = ctx.createBiquadFilter();
    this.tireFilter.type = 'bandpass';
    this.tireFilter.frequency.value = 1050;
    this.tireFilter.Q.value = 2.1;
    this.tireGain = ctx.createGain();
    this.tireGain.gain.value = 0;
    this.noiseSource.connect(this.tireFilter);
    this.tireFilter.connect(this.tireGain);
    this.tireGain.connect(this.masterGain);

    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'lowpass';
    this.windFilter.frequency.value = 850;
    this.windFilter.Q.value = 0.55;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    this.noiseSource.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.masterGain);

    this.scrapeFilter = ctx.createBiquadFilter();
    this.scrapeFilter.type = 'bandpass';
    this.scrapeFilter.frequency.value = 2100;
    this.scrapeFilter.Q.value = 1.0;
    this.scrapeGain = ctx.createGain();
    this.scrapeGain.gain.value = 0;
    this.noiseSource.connect(this.scrapeFilter);
    this.scrapeFilter.connect(this.scrapeGain);
    this.scrapeGain.connect(this.masterGain);

    this.noiseSource.start();
  }

  private createWhineVoices(): void {
    if (!this.ctx || !this.masterGain) return;

    const ctx = this.ctx;
    this.whineFilter = ctx.createBiquadFilter();
    this.whineFilter.type = 'bandpass';
    this.whineFilter.frequency.value = 1450;
    this.whineFilter.Q.value = 0.9;

    for (const voice of [
      { type: 'sine' as OscillatorType, gain: 0.72 },
      { type: 'triangle' as OscillatorType, gain: 0.18 },
    ]) {
      const oscillator = ctx.createOscillator();
      oscillator.type = voice.type;
      oscillator.frequency.value = 700;

      const gain = ctx.createGain();
      gain.gain.value = 0;
      oscillator.connect(gain);

      if (this.whineFilter) {
        gain.connect(this.whineFilter);
      }
      oscillator.start();
      this.whineOscillators.push(oscillator);
      this.whineGains.push(gain);
    }

    this.whineFilter.connect(this.masterGain);
  }

  private createKerbVoice(): void {
    if (!this.ctx || !this.masterGain) return;
    this.kerbOsc = this.ctx.createOscillator();
    this.kerbOsc.type = 'sawtooth';
    this.kerbOsc.frequency.value = 45;
    this.kerbGain = this.ctx.createGain();
    this.kerbGain.gain.value = 0;
    const kerbFilter = this.ctx.createBiquadFilter();
    kerbFilter.type = 'lowpass';
    kerbFilter.frequency.value = 260;
    kerbFilter.Q.value = 0.6;
    this.kerbOsc.connect(this.kerbGain);
    this.kerbGain.connect(kerbFilter);
    kerbFilter.connect(this.masterGain);
    this.kerbOsc.start();
  }

  public setCarSpec(spec: CarSpec): void {
    this.carSpec = spec;
    if (!this.ctx) return;

    for (let index = 0; index < this.engineOscillators.length; index++) {
      this.engineOscillators[index].setPeriodicWave(this.createExhaustWave(index));
    }

    const resonance = Math.max(90, spec.audio.exhaustResonanceHz);
    this.engineBodyResonance.forEach((filter, index) => {
      filter.frequency.setTargetAtTime(
        resonance * (index === 0 ? 0.78 : 0.91),
        this.ctx!.currentTime,
        0.04
      );
      filter.Q.setTargetAtTime(
        Math.max(0.8, Math.min(2.2, spec.audio.exhaustQ * 0.32)),
        this.ctx!.currentTime,
        0.04
      );
    });
    this.engineExhaustResonance.forEach((filter) => {
      filter.frequency.setTargetAtTime(resonance * 1.55, this.ctx!.currentTime, 0.04);
    });
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        muted ? 0 : this.volume,
        this.ctx.currentTime,
        0.04
      );
    }
  }

  public setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setTargetAtTime(
        this.volume,
        this.ctx.currentTime,
        0.04
      );
    }
  }

  public update(snapshot: CarPhysicsSnapshot, paused: boolean): void {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;

    if (paused) {
      this.fadeToZero(now);
      return;
    }

    const pt = this.carSpec.powertrain;
    const mix = calculateEngineMix({
      rpm: snapshot.rpm,
      idleRpm: pt.idleRpm,
      maxRpm: pt.maxRpm,
      throttle: snapshot.throttleApplied,
      previousThrottle: this.previousThrottle,
    });
    const frequencies = calculateEngineFrequencies(
      snapshot.rpm,
      pt.cylinders,
      pt.idleRpm,
      pt.maxRpm
    );

    const frequencySmoothing = 0.018;
    const gainSmoothing = 0.055;

    // Two exhaust banks use the same firing order but separate pulse contours.
    this.engineOscillators.forEach((oscillator, index) => {
      oscillator.frequency.setTargetAtTime(
        frequencies.firingHz * (index === 0 ? 0.999 : 1.001),
        now,
        frequencySmoothing
      );
      this.engineVoiceGains[index]?.gain.setTargetAtTime(
        mix.combustionGain * (index === 0 ? 0.52 : 0.48),
        now,
        gainSmoothing
      );
    });

    this.crankOscillator?.frequency.setTargetAtTime(
      frequencies.crankHz,
      now,
      frequencySmoothing
    );
    this.crankGain?.gain.setTargetAtTime(mix.mechanicalGain, now, gainSmoothing);
    this.crankFilter?.frequency.setTargetAtTime(
      420 + mix.rpmFraction * 540,
      now,
      0.09
    );

    // Exhaust character changes with engine speed/load. Keep formants broad;
    // narrow high-Q peaks were a major source of the previous "tinny" timbre.
    const baseResonance = Math.max(90, this.carSpec.audio.exhaustResonanceHz);
    this.engineBodyResonance.forEach((filter, index) => {
      filter.frequency.setTargetAtTime(
        baseResonance * (0.72 + mix.rpmFraction * 0.34) * (index === 0 ? 0.92 : 1.04),
        now,
        0.075
      );
      filter.gain.setTargetAtTime(2.6 + mix.load * 1.5, now, 0.09);
    });
    this.engineExhaustResonance.forEach((filter) => {
      filter.frequency.setTargetAtTime(
        baseResonance * (1.35 + mix.rpmFraction * 0.4),
        now,
        0.08
      );
      filter.gain.setTargetAtTime(1.2 + this.carSpec.audio.raspyFactor * 1.2, now, 0.1);
    });
    this.engineAirCut.forEach((filter) => {
      filter.frequency.setTargetAtTime(4300 + mix.rpmFraction * 3000, now, 0.12);
    });

    // Induction roar rises with throttle and RPM and gives the engine a sense of load.
    this.intakeFilter?.frequency.setTargetAtTime(
      550 + mix.rpmFraction * 1450,
      now,
      0.08
    );
    this.intakeGain?.gain.setTargetAtTime(mix.intakeGain, now, 0.06);

    // Turbo and hybrid whine are only audible on powertrains that have them.
    const boostFactor = pt.turbo.enabled
      ? Math.max(0, snapshot.turboBoostBar / Math.max(0.1, pt.turbo.maxBoostBar))
      : 0;
    const hybridActivity = pt.hybrid.mode !== 'none' && snapshot.ersDeploying ? 1 : 0;
    const whineBase = this.carSpec.audio.whinePitchHz || (pt.hybrid.mode !== 'none' ? 620 : 0);
    const whineFrequency = whineBase * (0.55 + mix.rpmFraction * 0.72 + boostFactor * 0.72);
    const whineLevel =
      (this.carSpec.audio.whineGain * (0.14 + boostFactor * 0.56) +
        hybridActivity * 0.12) *
      (pt.turbo.enabled || pt.hybrid.mode !== 'none' ? 0.32 : 0);
    this.whineOscillators.forEach((oscillator, index) => {
      oscillator.frequency.setTargetAtTime(
        whineFrequency * (index === 0 ? 1 : 2.015),
        now,
        0.035
      );
      this.whineGains[index]?.gain.setTargetAtTime(
        whineLevel * (index === 0 ? 0.72 : 0.28),
        now,
        0.06
      );
    });

    if (
      pt.turbo.enabled &&
      this.lastBoostBar > 0.75 &&
      snapshot.turboBoostBar < this.lastBoostBar - 0.04 &&
      snapshot.throttleApplied < 0.18
    ) {
      this.triggerBlowOff(boostFactor);
    }
    this.lastBoostBar = snapshot.turboBoostBar;

    if (snapshot.shiftClunkTrigger !== this.lastShiftCounter) {
      this.lastShiftCounter = snapshot.shiftClunkTrigger;
      this.triggerShiftClunk();
    }

    // Overrun texture is a short release transient, not a constant high sine.
    if (
      this.previousThrottle > 0.72 &&
      snapshot.throttleApplied < 0.12 &&
      mix.rpmFraction > 0.58
    ) {
      this.triggerOverrun(mix.overrun);
    }

    const maxLock = Math.max(...snapshot.tires.map((tire) => tire.lockup));
    const tireLevel = Math.max(
      snapshot.tireScrubIntensity * 0.14,
      maxLock * 0.23
    );
    this.tireFilter?.frequency.setTargetAtTime(850 + maxLock * 900, now, 0.04);
    this.tireGain?.gain.setTargetAtTime(tireLevel, now, 0.05);

    this.kerbOsc?.frequency.setTargetAtTime(
      36 + snapshot.speedKph * 0.16,
      now,
      0.035
    );
    this.kerbGain?.gain.setTargetAtTime(
      snapshot.kerbRumbleIntensity * 0.2,
      now,
      0.04
    );

    this.scrapeGain?.gain.setTargetAtTime(
      snapshot.bottomingIntensity * 0.12,
      now,
      0.045
    );

    const speedFraction = Math.min(1, snapshot.speedKph / 350);
    this.windFilter?.frequency.setTargetAtTime(
      500 + speedFraction * 2200,
      now,
      0.12
    );
    this.windGain?.gain.setTargetAtTime(
      speedFraction * speedFraction * 0.13,
      now,
      0.12
    );

    this.previousThrottle = snapshot.throttleApplied;
    this.previousRpm = snapshot.rpm;
  }

  private fadeToZero(now: number): void {
    const timeConstant = 0.06;
    this.engineVoiceGains.forEach((gain) =>
      gain.gain.setTargetAtTime(0, now, timeConstant)
    );
    this.crankGain?.gain.setTargetAtTime(0, now, timeConstant);
    this.intakeGain?.gain.setTargetAtTime(0, now, timeConstant);
    this.whineGains.forEach((gain) => gain.gain.setTargetAtTime(0, now, timeConstant));
    this.tireGain?.gain.setTargetAtTime(0, now, timeConstant);
    this.windGain?.gain.setTargetAtTime(0, now, timeConstant);
    this.kerbGain?.gain.setTargetAtTime(0, now, timeConstant);
    this.scrapeGain?.gain.setTargetAtTime(0, now, timeConstant);
  }

  private triggerShiftClunk(): void {
    if (!this.ctx || !this.transientBus || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const clunkLevel = this.carSpec.powertrain.gearbox.seamless ? 0.055 : 0.15;

    const low = this.ctx.createOscillator();
    low.type = 'triangle';
    low.frequency.setValueAtTime(145, now);
    low.frequency.exponentialRampToValueAtTime(42, now + 0.09);

    const high = this.ctx.createOscillator();
    high.type = 'sine';
    high.frequency.setValueAtTime(520, now);
    high.frequency.exponentialRampToValueAtTime(150, now + 0.035);

    const envelope = this.ctx.createGain();
    envelope.gain.setValueAtTime(clunkLevel, now);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1150;

    const noiseEnvelope = this.ctx.createGain();
    noiseEnvelope.gain.setValueAtTime(clunkLevel * 0.7, now);
    noiseEnvelope.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);

    low.connect(envelope);
    high.connect(envelope);
    envelope.connect(this.transientBus);
    noise.connect(filter);
    filter.connect(noiseEnvelope);
    noiseEnvelope.connect(this.transientBus);

    low.start(now);
    high.start(now);
    noise.start(now);
    low.stop(now + 0.13);
    high.stop(now + 0.05);
    noise.stop(now + 0.055);

    low.onended = () => low.disconnect();
    high.onended = () => high.disconnect();
    noise.onended = () => noise.disconnect();
  }

  private triggerBlowOff(boost: number): void {
    if (!this.ctx || !this.transientBus || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2300 + boost * 900, now);
    filter.frequency.exponentialRampToValueAtTime(850, now + 0.19);
    filter.Q.value = 0.95;

    const envelope = this.ctx.createGain();
    envelope.gain.setValueAtTime(0.075 + boost * 0.045, now);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);

    noise.connect(filter);
    filter.connect(envelope);
    envelope.connect(this.transientBus);
    noise.start(now);
    noise.stop(now + 0.21);
    noise.onended = () => noise.disconnect();
  }

  private triggerOverrun(intensity: number): void {
    if (!this.ctx || !this.transientBus || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(650 + Math.random() * 450, now);
    filter.frequency.exponentialRampToValueAtTime(1900, now + 0.055);
    filter.Q.value = 1.15;

    const envelope = this.ctx.createGain();
    const level = 0.012 + intensity * 0.035;
    envelope.gain.setValueAtTime(level, now);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);

    noise.connect(filter);
    filter.connect(envelope);
    envelope.connect(this.transientBus);
    noise.start(now);
    noise.stop(now + 0.07);
    noise.onended = () => noise.disconnect();
  }

  public dispose(): void {
    const oscillators = [
      ...this.engineOscillators,
      ...(this.crankOscillator ? [this.crankOscillator] : []),
      ...this.whineOscillators,
      ...(this.kerbOsc ? [this.kerbOsc] : []),
    ];

    for (const oscillator of oscillators) {
      try {
        oscillator.stop();
      } catch {
        // An oscillator may already have stopped during context teardown.
      }
      oscillator.disconnect();
    }

    try {
      this.noiseSource?.stop();
      this.noiseSource?.disconnect();
      this.ctx?.close();
    } catch {
      // Ignore cleanup errors during unmount.
    }

    this.initialized = false;
    this.ctx = null;
  }
}
