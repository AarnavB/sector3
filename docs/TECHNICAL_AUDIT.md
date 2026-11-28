# Sector3 technical audit and rebuild baseline

Audit date: 2026-11-28  
Audited ref: `main` at `d53133b4ddca7a054d59135a199958d5125ad1e8`  
Work branch: `rebuild/hyperrealistic-foundation`

## Executive assessment

Sector3 is a compact Next.js / React / Three.js simulator prototype with a substantial amount of useful functionality already present. It has six vehicle-era specifications, 29 circuit entries (including the skidpad), a 240 Hz fixed-step worker, per-wheel tyre and suspension calculations, aero and hybrid powertrain models, setup controls, several camera modes, Web Audio synthesis, a multi-panel HUD, and a telemetry viewer.

It is a valuable baseline, but the repository does **not** currently substantiate the claim of a professional-grade or hyperrealistic Formula simulator. Important physical effects are heuristic approximations; the current car and venue geometry is procedurally assembled from simplified primitives/blueprints; and the sound engine synthesizes tones rather than using licensed onboard recordings.

This audit intentionally separates implemented behaviour from validated fidelity. Numerical constants in the current model must not be described as measured current-Formula data without a traceable source.

## Baseline architecture and preserved functionality

| Area | Existing implementation | Baseline assessment |
|---|---|---|
| Application | Next.js App Router, React, TypeScript | Preserve |
| 3D rendering | Three.js through React Three Fiber and Drei | Preserve; improve asset/material/LOD pipeline |
| Physics | Web Worker, fixed `1/240 s` step | Preserve as deterministic baseline |
| Vehicle state | World position/velocity plus scalar yaw, pitch, roll and rates; snapshot quaternion composed from those angles | Not yet a full 6-DoF quaternion rigid-body integrator |
| Tyres | Hand-parameterised Magic Formula, heuristic load/temperature/pressure/wear multipliers and friction-ellipse combined slip | Useful prototype; parameters unvalidated |
| Suspension | Four corner spring/damper/anti-roll/bump-stop calculations | Useful prototype; geometry and chassis coupling simplified |
| Aerodynamics | Wing, floor, rake, dirty-air, slipstream, DRS and X-mode approximations | Useful prototype; no CFD/wind-tunnel calibration |
| Powertrain | Torque lookup, gear ratios, shift cut, turbo state, differential and simplified ERS | Useful prototype; some systems are approximated |
| Tracks | Compact straight/turn blueprints compiled into closed Catmull–Rom samples | Drivable procedural routes; not surveyed circuit geometry |
| Audio | Web Audio oscillators, filters and looping noise sources | Synthetic sound design, not authentic recordings |
| HUD / telemetry | Live snapshots drive lap timing, sectors, minimap, tyres, pedals, speed, gear, aero and FFB displays | Valuable state wiring to preserve |
| Controls | Keyboard/gamepad/wheel input and force-feedback output path | Preserve and validate per device |
| Sessions | Hotlap, traffic and skidpad; dry/damp/wet and time-of-day selections | Preserve |

## High-priority technical findings

### 1. Physics architecture

- `engine/physics/vehicleDynamics.ts` integrates world translation and yaw/pitch/roll as separate scalar channels. `buildSnapshot()` composes those channels into a quaternion for downstream rendering, but the quaternion is not currently the authoritative rotational state.
- The body has separate scalar yaw/pitch/roll damping and moment equations. There is no complete body-frame inertia tensor integration or general 3D torque-to-angular-acceleration solution.
- Wheel forces are evaluated individually, but the chassis/suspension coupling is quasi-static in several places. Aero normal-load contribution is apportioned to the four tyres using a simplified split.
- The worker runs a 240 Hz accumulator and emits snapshots every two physics steps (nominally 120 Hz). The render components smooth toward the newest snapshot, but there is no explicit time-based previous/current snapshot interpolation yet.
- Barrier handling in `vehicleDynamics.ts` clamps the car back toward a lateral track boundary and reflects velocity with fixed multipliers. This is a containment response, not geometry-based collision dynamics, and can appear as a positional correction/teleport.
- The fixed-step worker limits each timer pass to 12 steps. Backlog/overrun behaviour is not surfaced as a diagnostic, so prolonged saturation should be measured rather than assumed stable.

### 2. Tyre model

- `pacejka.ts` uses per-compound peak friction and B/C/E-like coefficients alongside heuristic multipliers for load, temperature, pressure, wear, surface and weather.
- Load sensitivity is a single power curve around a fixed reference load. Temperature and pressure factors are simple bounded curves. Wet-slick aquaplaning is driven mainly by speed and weather rather than water depth, tyre tread capacity and local water film.
- Combined slip is projected through a friction ellipse blended with the pure-slip curves. Transient carcass response, relaxation length and validated aligning-moment curves are not represented.
- These parameters are authored simulation values, not measured tyre datasets. No public/traceable source or calibration procedure is currently recorded in the repository.

### 3. Circuits and geometry

- `data/tracksModern.ts`, `tracksClassic.ts` and `trackBuilder.ts` define compact turn/straight sequences. `compileCircuit()` distributes closure error and scales the generated plan-view perimeter to the listed official length.
- Closure and length scaling can make an approximate outline look plausible, but do not reproduce a surveyed circuit centreline, corner radii, elevation profile, banking, kerbs, pit lane or local collision assets.
- `trackSpatial.ts` resamples a Catmull–Rom spline at approximately 2.5 m and calculates curvature/target speed from a simplified horizontal tangent difference and fixed lateral/braking/acceleration assumptions.
- The renderer, physics and minimap already consume the shared sampled track representation in several important paths. This is the right direction for a single source of truth, but the source data itself must be replaced with traceable reference geometry before any venue can be called accurate.

### 4. Rendering and vehicle assets

- `ProceduralF1Car.tsx` builds the primary car from custom extrusions and basic meshes, including a monocoque silhouette, nose, sidepods, wings, wheels, suspension arms, halo and driver helmet. It is much more detailed than a box proxy but remains procedural approximation rather than an accurate CAD-derived racing car.
- `ProceduralTrack.tsx` generates road, kerbs, runoff, barriers and repeated generic venue scenery from track samples and a venue theme. Venue-specific environments and authentic infrastructure are not yet established.
- The asphalt/carbon textures in `graphics/presets.ts` are procedurally painted CanvasTextures. The high/ultra presets use physical materials, but this alone does not provide a measured material/lighting pipeline or photorealistic reflections.
- Traffic vehicles are currently low-detail mesh proxies in `RaceCanvas.tsx`; they are not full car models.

### 5. Audio and licensing

- `SoundEngine.ts` explicitly implements oscillator-based engine synthesis, harmonic layers, noise sources and simple turbo/kerb effects. It does not contain an authenticated recording or multi-layer onboard audio bank.
- No clear recording licences, asset provenance manifest or circuit-data licence manifest were found in the audited source files. Do not download or redistribute onboard recordings, commercial CAD, broadcast assets or third-party circuit scans without rights.
- A recording-driven engine system requires assets with explicit use rights and a documented mapping to the vehicle-era profiles.

### 6. HUD, telemetry and application integration

- `SimulatorApp.tsx` already routes physics snapshots to the HUD, audio, force feedback and rendering. It deliberately limits the React HUD update rate while keeping a mutable latest-snapshot reference for frame loops.
- `F1Hud.tsx` already shows timing, sector splits, delta, circuit minimap, tyre temperatures/wear, throttle/brake, speed, gear, RPM, DRS/active aero, turbo, ERS, G-force and FFB status. It is functionally useful and should be redesigned without replacing live values with mocks.
- There are no explicit fuel-load, brake-temperature, battery-temperature or detailed four-wheel thermal/pressure fields in the current snapshot contract. Such panels must be backed by new simulated state before being exposed as live telemetry.
- Existing setup controls already update the worker's `CarSetup`; their parameter semantics and force effects need validation before presenting them as calibrated real-car controls.

## Baseline validation limitations

The current `engine/physics/__tests__/verifyPhysics.ts` checks all track sample counts and a relatively permissive closure gap, representative tyre force ordering, one aero downforce/stall case, and six-car acceleration/lateral-G assertions. Passing those assertions would demonstrate internal consistency against the current implementation, not real-world fidelity.

Required future validation evidence:

1. Independent acceleration, braking, skidpad and cornering references with vehicle configuration, conditions and uncertainty recorded.
2. Tyre force/load/slip/temperature curves compared with traceable published or licensed data.
3. Suspension frequency response, bump-stop and ride-height data.
4. Aero force/balance maps across speed, ride height, pitch, yaw and roll.
5. Powertrain torque/power, shift and energy budget checks per era.
6. Circuit centreline/elevation/camber/width comparison against licensed or open reference data.
7. Determinism, energy accounting, long-duration stability and timestep sensitivity tests.
8. Browser profiling across supported GPUs and every graphics preset.

## Immediate implementation slice

This branch adds explicit render-time interpolation for physics snapshots. The worker remains the authoritative fixed-step simulation; the HUD/audio/FFB continue to consume the latest true simulation snapshot; the car, camera and traffic render from a time-aligned interpolation of the previous/current worker snapshots. The intent is to reduce visible temporal stepping without introducing variable-delta physics or modifying the physics integrator.

## Staged rebuild plan

1. Add deterministic simulation diagnostics and a testable snapshot interpolation layer.
2. Establish authoritative, licensed track datasets and a validated shared circuit geometry schema.
3. Move to a body-frame rigid-body state with quaternion orientation, angular momentum/inertia tensor and coupled suspension/tyre forces.
4. Calibrate tyre, aero, brake, drivetrain and thermal models against traceable data.
5. Replace procedural proxy cars and scenery with licensed or original high-quality assets, LODs and physically based materials.
6. Replace oscillator-first engine audio with a recording-layer system whose asset licences are documented.
7. Rebuild HUD and all menus from the Figma design system, wiring every value to actual simulation state.
8. Expand telemetry and validation to cover the full handling envelope, weather, impacts, long sessions and hardware performance.

## Figma design work

Figma design file: [Sector3 — Hyperrealistic Simulator Redesign](https://www.figma.com/design/kKIdPKk4wGmFHJxZ4oZnPM)

Created in the file: colour and spacing variable collections, a seven-style typography ramp, action-button/metric-cell/section-header components, paddock and vehicle archive artboards, circuit selection and setup artboards, plus a 1920×1080 cockpit HUD and pause overlay.

**Figma limitation:** the connected Starter plan reached its MCP call limit during the design task. The final two artboards were created on the file's initial page because of a page-selection issue, and the remaining graphics/settings, controls, telemetry and results screens have not been completed or verified. The file is therefore a partial design deliverable, not a finished ten-screen UI specification.
