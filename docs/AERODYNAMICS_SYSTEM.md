# Sector3 Aerodynamics System

**Branch:** `rebuild/hyperrealistic-foundation`  
**Pre-implementation audit revision:** `9deb71964950f34c88da66296e65e90d0a8d5315`  
**Audit date:** 2026-12-01  
**Status:** Stage 4 implementation authored; runtime, test and deployment verification is pending.

## 1. Existing architecture audited

The Stage 4 audit inspected:

- `engine/physics/aero.ts`
- `engine/physics/vehicleDynamics.ts`
- `engine/physics/forceAccumulator.ts`
- `engine/physics/rigidBody.ts`
- `engine/physics/suspension.ts`
- `engine/physics/wheelDynamics.ts`
- `engine/physics/pacejka.ts`
- `engine/physics/physics.worker.ts`
- `engine/types.ts`
- `data/cars.ts`
- `components/menus/SetupGarage.tsx`
- `engine/physics/__tests__/verifyPhysics.ts`
- `package.json`

### Existing force path

The vehicle engine runs at a fixed `1/240 s` step in the physics worker. The integrated chassis state is the body-to-world quaternion plus world linear velocity/position and body angular velocity. Forces enter through `ForceAccumulator`; `addBodyForce` adds the body-frame force and the corresponding `r × F` moment, while `addWorldForceAtBodyPoint` transforms a world force into the body frame before accumulating it. The rigid-body integrator is therefore the correct single path for aerodynamic loads and moments.

Stage 3 has per-corner suspension forces and unsprung wheel vertical states. Tyre normal loads are resolved through the wheel/contact path. The aero model must continue to act on the sprung chassis only; it must not be added directly to tyre normal loads.

The Setup Garage already exposes front/rear wing angle and front/rear static ride-height controls. These controls update the authoritative `CarSetup` passed to `VehicleDynamicsEngine.setSetup`.

### Problems found in the pre-Stage-4 aero implementation

1. `aero.ts` uses one module-level air density (`1.205 kg/m³`) and scalar vehicle speed. There is no wind vector, session air-density input, or explicit relative-air velocity in the aero evaluator.
2. Coefficients are stored as effective areas (m²) but are named inconsistently as `ClA`, `CdA`, and per-degree coefficients. The model does not expose a clear component/reference-area breakdown.
3. Front and rear wing lift areas are linear in setup angle without a smooth stall/saturation response or local-flow incidence/yaw sensitivity.
4. Underfloor response uses one averaged front/rear ride height. It cannot distinguish front and rear operating points, and it has no two-dimensional ride-height map or interpolation.
5. The low-ride-height branch creates a hand-authored positive `porpoisingForceN`. Vehicle dynamics applies that force at the CG, independently of the suspension response. This is not a physically emergent porpoising model and can inject an unearned vertical impulse.
6. Floor/body load is apportioned using a fixed base balance plus a simple rake offset. Component centres of pressure are not separately configurable.
7. The DRS and active-aero state changes are boolean/instantaneous. DRS modifies aggregate wing drag and rear load but does not model a transition blend.
8. Traffic wake influence is a proximity expression with fixed 3.6 m lateral and 85 m longitudinal gates. It does not use wake widening/recovery or relative heading. The reported slipstream "gain" is a telemetry estimate rather than an aerodynamic force model.
9. Drag is applied opposite body velocity, not velocity relative to the air. Crosswind and sideforce are absent.
10. Snapshot aero telemetry contains only total downforce, drag, balance, bottoming, porpoising and scalar wake indicators. It does not expose the actual component loads, dynamic pressure, airspeed, map response or aerodynamic moments.

The existing car-era aero values are illustrative game configuration values. No vehicle-specific wind-tunnel, CFD, coast-down, or pressure-map dataset was found in the inspected source. They must not be presented as measured Formula 1 calibration.

## 2. Integration design

Stage 4 retains the Stage 2/3 architecture and does not add a second dynamics system.

- Aerodynamics are evaluated as a pure deterministic function of vehicle configuration, setup, current chassis/suspension state, relative airflow, environment and wake input.
- Dynamic pressure is computed from `0.5 × rho × |V_vehicle - V_air|²`.
- Drag and lateral force use relative airflow. Downforce is a body-frame load, so the integrated chassis attitude determines its world direction.
- Front wing, rear wing, floor-front and diffuser/rear contributions retain separate loads and centres of pressure. Each force is accumulated at its body-frame application point through the existing `r × F` path.
- A bounded bilinear ride-height map supports front/rear ride-height axes. Where no sourced map exists, a smooth analytic fallback is explicitly provisional and derives from existing era-specific configuration.
- Floor performance is a smooth function of front and rear clearance. No artificial oscillation force is injected; vertical motion must emerge from the chassis, suspension and changing aerodynamic load loop.
- Wake influence is a continuous track-relative approximation using longitudinal gap, lateral offset and heading alignment. It modifies front/rear/floor load and drag separately.
- DRS/active-aero deployment is blended over time and remains gated by the car-era configuration and existing session/zone logic.
- Air density and wind are session/track inputs, with a stable default atmosphere when a track does not specify them.
- The latest authoritative component forces, relative airspeed, pressure, ride heights, map response, deployment, wake losses, centres of pressure and resulting aero moments are surfaced in the physics snapshot for diagnostics.

## 3. Conventions

- SI units throughout: metres, seconds, kilograms, newtons, pascals, radians and kilograms per cubic metre.
- Body axes: +X left, +Y up, +Z forward.
- World wind is a velocity vector in world axes. Relative vehicle airflow is vehicle world velocity minus wind velocity, transformed into the body frame.
- Positive reported downforce is a magnitude. Its physical force vector acts along body -Y.
- Centres of pressure are metres from the sprung-mass CG in body coordinates.
- Effective coefficient areas (`C × A`) are in m². They are kept distinct from dimensionless coefficients and reference areas in the configuration schema.
- All currently existing era coefficients and any default analytical/map fallback remain provisional until traceable reference data is added.

## 4. Validation plan

The Stage 4 suite will cover zero-flow behaviour, dynamic-pressure scaling, density and wind response, drag direction, front/rear wing balance, smooth saturation, map interpolation and out-of-range safety, ride-height/rake sensitivity, wake recovery, active-aero blending, finite outputs, and integration through the chassis force accumulator. Existing Stage 2/3 physics and worker/snapshot contracts must remain intact.

Browser inspection, local npm scripts, CI results and production deployment are separate verification items. They must be reported only when actually executed and observed.


---

## 5. Stage 4 implementation

**Implementation baseline:** `9deb71964950f34c88da66296e65e90d0a8d5315`  
**Physics step:** preserved at `1/240 s`  
**Authority:** existing worker, `VehicleDynamicsEngine`, `ForceAccumulator`, and `integrateRigidBody`

### Modules and contracts

- `engine/physics/aero.ts` now evaluates the quasi-steady component model and emits the same component values used by the force path and telemetry.
- `engine/physics/aeroMaps.ts` validates and bilinearly interpolates front/rear effective coefficient-area maps. Both ride-height axes must be finite and strictly increasing; grids must exactly match their axes and contain finite, non-negative values. Inputs outside the map clamp to edge samples rather than extrapolating.
- `engine/physics/aeroWake.ts` supplies the deterministic continuous wake envelope.
- `engine/types.ts` defines map, environment, centre-of-pressure, and aero telemetry contracts.
- `engine/physics/vehicleDynamics.ts` evaluates aero after current per-corner suspension geometry, then adds the component forces to the existing body-frame accumulator.
- `engine/physics/physics.worker.ts` accepts a physical `setAeroEnvironment` message. The track can optionally supply the initial `aeroEnvironment`.
- `components/menus/TelemetryViewer.tsx` contains the live aero inspector fed from the latest authoritative physics snapshot.

### Force model

Dynamic pressure is:

`q = 0.5 × rho × |V_vehicle_world - V_wind_world|²`

Relative airflow is transformed into the body frame. Drag is a force vector opposite the full relative-air velocity, so headwind, tailwind and crosswind contribute consistently. A provisional sideforce term is added for yawed flow. Downforce magnitudes remain positive telemetry quantities; their chassis force vectors act along body -Y.

The wing outputs are separate. Wing effective coefficient areas use the existing per-degree setup data, a smooth tanh saturation shape and a smooth post-stall decline. The saturation and post-stall shape parameters (36° scale and 42°/4° decline) are provisional numerical curves, not measured stall angles or coefficients. Wing drag area responds to the selected wing settings and DRS/active-aero deployment. Finite-wing induced drag uses an effective lift-area proxy and optional reference area, aspect ratio and Oswald efficiency; the fallback values (1.5 m², 2.6 and 0.82) are illustrative.

The baseline body/installation drag uses the existing `baseDragAreaCdA` when a detailed split is not configured. Optional `dragAreas` allows body, exposed-wheel and cooling CdA to be separately specified. Current era data does **not** provide a sourced split, so the legacy baseline is not relabelled as measured body drag. Its component telemetry is attributed to the baseline category until a real split is configured.

The model returns separate front and rear wing, body, floor and diffuser loads. Blown-diffuser scaling is confined to the rear-floor contribution and only has an effect when `blownDiffuserFactor` is configured for the era.

### Underfloor response and maps

The analytical fallback evaluates left/right front and rear ride heights independently, using smooth low-clearance recovery and high-clearance loss functions. It uses the existing era-specific `groundEffect` setup values, which remain provisional. A configured `rideHeightMap` overrides the analytic fallback. The evaluator samples each side's front/rear ride-height pair independently and averages the two side loads into axle totals.

The map stores front and rear `C×A` values in m² as two grids indexed by front-ride-height and rear-ride-height samples in mm. Interpolation is bilinear and edge-clamped. Map objects are treated as immutable vehicle configuration and validated once per object identity; interval lookup is binary-search based. The validator accepts ride-height axes only in the 0–500 mm safety range and effective areas only in the 0–25 m² numerical range. No actual measured map has been found or populated for the current cars. The code accepts future measured or vehicle-specific data without changing the physics evaluator.

No dedicated porpoising force is generated. The legacy `porpoisingTendency` property remains accepted for configuration compatibility but is no longer used to inject an independent upward force. Any oscillatory response must emerge from the chassis, suspension and ride-height-dependent aero feedback. No hysteresis has been introduced because there is no validated hysteresis curve/data in the repository from which to justify it.

### Centres of pressure and moments

Each wing, body/floor front, diffuser, drag and sideforce has a separate body-frame force point. Optional vehicle configuration can provide each point in metres relative to sprung-mass CG (+X left, +Y up, +Z forward). The fallback points are derived from front/rear axle distances and small provisional offsets: front wing forward of the front axle, rear wing behind the rear axle, floor-front near the forward floor, diffuser aft of the CG, and drag/sideforce near plausible body reference heights.

Each force enters `addBodyForce` at its own point. The shared accumulator computes `r × F`, and the single existing rigid-body integrator advances the chassis. The evaluator also reports the summed pitch/roll/yaw moment for diagnosis. No direct attitude manipulation or duplicate tyre-normal-load multiplier is used.

### Wind, atmosphere and wake

Default atmosphere is `1.225 kg/m³` with zero wind. Density is finite-checked and bounded to 0.3–2.0 kg/m³. Each world-frame wind component is finite-checked and bounded to ±100 m/s. The relative-air vector is bounded to 250 m/s before dynamic pressure is evaluated; non-representable vectors are zeroed. Ride-height inputs are bounded to 0–500 mm, component effective coefficient areas to 0–25 m², and centre-of-pressure coordinates to ±10 m from CG. These broad bounds are fail-safes against corrupt data/NaNs, not measured vehicle limits or intended operating envelopes. Track configuration can supply `aeroEnvironment`, and the worker exposes a session update message so the host can change density/wind while running. Rain visuals/weather state does not silently imply an air-density change; callers must provide the atmospheric state explicitly.

The wake approximation uses positive longitudinal following gap, lateral offset, and heading alignment. It smoothly builds behind the leading car, widens with distance, and decays with a provisional 78 m recovery length. It separates front-wing load loss, rear load loss, floor loss, and drag reduction. Multiple AI wake contributions combine with a bounded union rule. This is a low-cost track-relative envelope, **not** CFD; it does not resolve transient vortices, vehicle-specific wake turbulence, vertical wake structure or corner-dependent flow fields.

### DRS / active aero

The existing era gate is retained: `activeAeroMode === 'drs'` supports DRS; `'xz_active'` supports the active front/rear X-mode; `'none'` ignores activation flags. Existing track-zone/session detection and braking/steering state logic remain authoritative. A first-order 0.08 s deployment blend is applied on both activation and retraction. DRS reduces rear-wing load and wing drag using the configured era factors; X-mode reduces configured front/rear loads and drag. The current boolean availability/input rules remain a gameplay/session approximation and have not been validated against specific season sporting regulations.

### Suspension, tyres and live diagnostics

Aero is evaluated using the current four suspension-derived ride heights. Forces are then applied to the sprung chassis after tyre contact forces have been accumulated. The new aero force does not write into wheel-normal-load state. The chassis integration changes motion; the following 240 Hz contact/suspension evaluation responds to that motion and the resulting tyre loads pass through the existing wheel/tire path.

The worker snapshot now includes dynamic pressure, density, relative-air vector and speed, component loads, drag breakdown/vector, floor metrics, deployment, wake losses, centres of pressure and resulting aero moments. The Telemetry Viewer inspector renders these values from `hudSnapshot`; it does not recreate them with separate UI calculations.

### Tests authored

- `engine/physics/__tests__/aerodynamics.test.ts` covers zero airflow, dynamic-pressure and density scaling, drag direction, crosswind/sideforce/passivity, wing setup effects, smooth wing stall transition, CP moments, ground-effect response, map validation/interpolation/clamping, DRS/X-mode gating and interpolation, wake distance/lateral/alignment/load/drag effects, wind input, suspension load transfer, finite moments and deterministic pure evaluation.
- `package.json` adds `test:aero` and includes it in `test:physics`.
- The graphics snapshot fixture was updated to include the required aero telemetry object.

**Execution status:** the above tests and the project typecheck/build have not been executed. A local `git clone` attempt failed because the runtime could not resolve `github.com` via DNS. The test source is authored but is not claimed to pass.

### Remaining limitations

1. All current era aerodynamic input coefficients remain provisional; there are no measured team/vehicle aerodynamic datasets in the repository.
2. No vehicle has a populated measured 2D underfloor map yet; current cars use the analytic fallback.
3. Body, exposed-wheel and cooling drag are not separately calibrated in the existing era configs; the old baseline CdA is retained as a single legacy installation drag area.
4. The sideforce area, induced-drag defaults, wing stall curve, ride-height fallback and wake envelope are generic approximations.
5. Centre-of-pressure fallbacks are plausible geometric offsets, not measured pressure-centroid locations.
6. No hysteresis, unsteady aero, true vortex transport, CFD, ground-plane flow solver, or validated porpoising model has been added.
7. Track/session atmosphere can be passed through the types and worker API, but current track definitions do not yet contain measured wind/density samples or a full host weather-to-atmosphere calibration.
8. Browser handling/steering, braking, DRS, traffic-following and the Vercel deployment have not been exercised in this environment.
