# Sector3 Physics Core Audit

**Branch:** `rebuild/hyperrealistic-foundation`  
**Audited revision:** `085e7f1262d281597720870220b97569c3b4e45f`  
**Audit date:** 2026-12-01  
**Status:** Baseline audit; implementation and validation results are appended below as work is completed.

## Scope and files inspected

The audit covered:

- `engine/physics/vehicleDynamics.ts`
- `engine/physics/pacejka.ts`
- `engine/physics/suspension.ts`
- `engine/physics/aero.ts`
- `engine/physics/powertrain.ts`
- `engine/physics/trackSpatial.ts`
- `engine/physics/physics.worker.ts`
- `engine/types.ts`
- `engine/physics/__tests__/verifyPhysics.ts`
- `engine/graphics/snapshotInterpolation.ts`
- `package.json`

The branch has no pre-existing `docs/PHYSICS_CORE_AUDIT.md`.

## Executive finding

The branch has a useful deterministic 240 Hz vehicle simulation and reusable tyre, suspension, aero, powertrain, track-query and snapshot systems. However, its chassis is not yet a unified six-degree-of-freedom rigid body. Translation, yaw, pitch and roll are advanced through separate equations, and the quaternion sent to renderers is composed from the scalar Euler angles after the physics step. This means the displayed quaternion is not the authoritative integrated attitude.

## 1. State variables and coordinate frames

- `x/y/z` and `vx/vy/vz` are world-space scalars; the code documents world +Y as up.
- `yaw`, `pitch` and `roll`, plus their rates, are independent scalar state. The documented convention is yaw zero toward world +Z, positive yaw toward +X; positive pitch is nose-down and positive roll is right-lean.
- The local car basis used for velocity and wheel-force transforms is reconstructed from yaw only. It does not rotate the basis for pitch, roll, or track surface orientation.
- The snapshot quaternion is composed from yaw/pitch/roll in `buildSnapshot`; it is a derived output rather than the source of the chassis attitude.
- Snapshot angular velocity is packed as `[pitchRate, yawRate, rollRate]`. Its frame and mapping are not explicitly stated in the public type.

## 2. Force and frame consistency

- Tyre forces are evaluated in each steered wheel frame and transformed into chassis-local lateral/longitudinal components.
- Those components are summed as planar forces. The local planar force is then projected into world X/Z using a yaw-only basis.
- Gravity/slope and banking effects are added through separate scalar terms rather than a single world-space force vector.
- Suspension vertical forces are handled in an independent world-Y equation. This breaks full 3D coupling on sloped or banked surfaces.
- Aerodynamic drag is applied only along the vehicle's horizontal longitudinal direction.

## 3. Suspension and normal loads

- Static front/rear axle loads are calculated from mass, gravity and the static front weight percentage, then split evenly left/right.
- Each corner adds spring, damping, anti-roll-bar and bump-stop terms to that static preload.
- Compression is estimated from a linearised body-height/pitch/roll expression. It is clamped to -60 mm/+80 mm.
- Suspension normal load is clamped to 0–28 kN.
- The model has no independently integrated unsprung wheel mass or wheel vertical degree of freedom. A wheel can therefore only approximate loss of contact through its load calculation.
- Aerodynamic downforce is added again to the tyre normal loads by distributing a fraction to each corner. The chassis vertical equation separately subtracts total aerodynamic downforce from suspension force. These two uses are not one closed force path.

## 4. Tyre force transformation and moments

- The wheel's planar velocity includes CG longitudinal/lateral velocity and a yaw-rate lever-arm term. Pitch/roll angular velocity is not included.
- Pacejka longitudinal/lateral forces are rotated by steering angle into chassis-local X/Z.
- The chassis receives summed X/Z forces, and the force lever arms contribute a yaw moment about +Y.
- No corresponding full contact-point torque vector is accumulated for pitch and roll; self-aligning moment is currently used for front-tyre feedback rather than a complete contact wrench.
- Wheel spin is updated using drive torque, brake torque, tyre longitudinal reaction torque and an approximate reflected drivetrain inertia.

## 5. Chassis rotation and attitude

- Yaw acceleration uses a tyre yaw moment plus a speed-dependent hand-tuned damping term.
- Pitch acceleration combines suspension axle-load difference, an acceleration-times-CG-height term, an aero balance term and fixed rate damping.
- Roll acceleration combines lateral-acceleration-times-CG-height and a suspension load-difference term with fixed rate damping.
- Pitch and roll are clamped to +/-0.08 rad and +/-0.09 rad. These clamps hide excursions instead of resolving the underlying force balance.
- There is no inertia-tensor gyroscopic term, no body-frame angular-velocity integration, and no quaternion integration.

## 6. Aero, road and contact coupling

- The aero evaluator computes front/rear downforce, drag, ride-height sensitivity, floor stall, porpoising, active aero and dirty-air effects.
- Front/rear aero loads are reduced to scalar axle loads. No force application points or equivalent pitch/roll moments are represented by the aero module.
- Track sampling supplies tangent, surface-up and banking data. Vehicle dynamics primarily use track elevation, tangent slope and a scalar banking term, rather than a consistent contact-plane normal at each wheel.
- Track boundary containment is a positional correction and velocity reflection, not a contact impulse at a physical contact point.

## 7. Energy and numerical observations

- The worker accumulates wall-clock time and advances the engine in fixed `1/240 s` steps; it emits physics snapshots at 120 Hz.
- Translation and separate vertical/yaw/pitch/roll channels use explicit/semi-implicit scalar updates. There is no single rigid-body integrator.
- The wheel equation includes tyre reaction torque, but the drivetrain is not a fully energy-accounted engine/crank/clutch/shaft/wheel model. Reflected inertia is an approximation.
- Low-speed brake holding damps chassis velocity directly; this is a gameplay stabiliser, not a tyre/contact force.
- The CG is clamped above the queried ground height, which can remove vertical momentum without a collision impulse.
- The chassis can be numerically limited by angle, suspension travel, normal-load and boundary clamps. These interventions are useful safeguards but must not be treated as physically validated behaviour.

## 8. Existing test-suite concerns

`verifyPhysics.ts` checks track sampling, a few tyre/aero relationships and clean execution, but also requires every car era to achieve 0–100 km/h in less than 3.6 s, exceed 185 km/h after 5.5 s, and exceed 1.8 g in a short steering test. Those shared performance thresholds are not era-specific and reward a particular outcome rather than verifying the governing equations. The tyre and aero tests use fixed synthetic coefficients and thresholds; they do not establish measured F1 fidelity.

No baseline command was executed during this remote repository audit. Baseline performance metrics are therefore **not measured** and must not be inferred from these assertions.

## Baseline preservation requirements

Retain the existing 240 Hz fixed-step contract, the worker as simulation authority, the four-corner tyre/suspension setup, era-specific powertrain definitions, telemetry and lap timing, and the compact render snapshot/interpolation interface. Changes to snapshot fields must be made with all consumers updated.

## Audit conclusion

The highest-priority architectural defect is the split chassis dynamics. The new core should use one authoritative position/velocity/quaternion/body-angular-velocity state, an explicit body-frame force/torque accumulator, full contact-point moment contributions, and a single rigid-body integration step. Static equilibrium and deterministic rigid-body tests should precede vehicle-level tuning.

