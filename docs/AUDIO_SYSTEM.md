# Sector3 audio system notes

## Current implementation

The audio path is a procedural Web Audio model. It is designed to respond to the live physics snapshot and distinguish the existing engine-era profiles, but it is not a substitute for authenticated onboard recordings.

The previous implementation had four primary engine oscillators and one strongly boosted high-Q exhaust peak. It did not consume each car's authored `fundamentalHarmonics` array. That combination encouraged a narrow, bright, oscillator-like sound.

The replacement in `engine/audio/SoundEngine.ts` builds the engine from:

- Two stereo exhaust-bank voices using a per-era PeriodicWave spectrum.
- A dedicated crank / engine-block tone, pitched from crankshaft RPM rather than combustion-event frequency.
- Broader exhaust body and formant resonances with a gentler high-frequency cut.
- An intake/induction noise layer that follows throttle and RPM.
- Turbo and hybrid whine layers that only activate for relevant powertrains.
- Independent tyre scrub, wind, kerb, floor scrape, gear-change, blow-off and overrun transient layers.
- A compressor and output filtering stage to control sharp peaks and excessive high-frequency energy.

The six existing audio profiles are used as authored sound-design controls. Their arrays and resonance values are not measured engine spectra and must not be presented as such.

## Audio test

Run:

```bash
npm run test:audio
```

The tests cover firing-event frequency for V8/V10/V12 examples, per-era harmonic profile differences and load-dependent mix behaviour.

## Recording assets and rights

No third-party audio file has been copied into the repository by this change. Before adding recordings, the project needs a source-asset manifest with:

- Exact source URL and creator.
- Original file identifier and file hash.
- Explicit licence (CC0, CC-BY with attribution, or a written commercial licence).
- Licence text/version and date verified.
- Whether modification, looping, redistribution in a game build and commercial use are allowed.
- The vehicle era and acoustic role for which the recording is suitable.

A search located potentially relevant Freesound/Pixabay engine recordings, including a CC0 field recording described as a 2012 Formula-era V8 start/acceleration. Those clips are not yet integrated: short starts and trackside pass-bys are not clean, continuously loopable onboard RPM layers, and each original file still needs to be obtained and reviewed before it can be used as an engine bed.

## Next recording-driven milestone

The eventual recording system should use separate RPM/load bands (idle, low, mid, high, overrun), with loop points verified for phase/energy continuity, crossfades, per-layer EQ and era-specific intake/exhaust microphones. Use a clean onboard recording for the main combustion bed; keep the current procedural model for transient synthesis and for vehicle states without suitable samples. Do not retune a pass-by recording as though it were a clean onboard engine loop.
