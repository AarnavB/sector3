# Sector3 Aerodynamics System

**Branch:** `rebuild/hyperrealistic-foundation`  
**Pre-implementation audit revision:** `9deb71964950f34c88da66296e65e90d0a8d5315`  
**Audit date:** 2026-12-01  
**Status:** Architecture audit and integration plan recorded before Stage 4 implementation.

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
