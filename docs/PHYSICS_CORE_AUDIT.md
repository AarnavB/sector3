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



---

## Implementation results

**Implementation branch:** `rebuild/hyperrealistic-foundation`  
**Implementation status:** 6-DOF rigid-body foundation integrated; runtime validation remains pending.

### Architecture implemented

Added renderer-independent TypeScript modules:

- `engine/physics/vector3.ts` — SI vector operations.
- `engine/physics/quaternion.ts` — normalisation, multiplication, body/world rotation, Y-X-Z diagnostic extraction, axis-angle and track-basis construction.
- `engine/physics/forceAccumulator.ts` — body-frame force and torque accumulation, including point-force `r × F` and world-force conversion.
- `engine/physics/rigidBody.ts` — authoritative rigid-body state and fixed-step integration.

`VehicleDynamicsEngine` now owns a rigid-body state containing world position, world linear velocity/acceleration, body-to-world unit quaternion, body angular velocity/acceleration, mass and diagonal body inertia. Legacy position/velocity accessors are views into that state. Yaw, pitch and roll are read-only diagnostic projections of the quaternion; they are no longer integrated as independent state or clamped.

The body frame is documented as +X left, +Y up, +Z forward. The inertia approximation maps chassis pitch inertia to body X, yaw inertia to body Y, and roll inertia to body Z.

### Force and contact integration

The vehicle step now accumulates:

- world gravity;
- each corner's suspension normal force and combined-slip tyre force;
- each tyre self-aligning moment;
- aerodynamic drag;
- front and rear downforce at axle-centre application points;
- the existing model's porpoising force.

Each wheel's contact velocity includes `v_CG + ω × r` using full body angular velocity. Wheel forward/lateral axes are transformed to world space and projected onto the sampled track contact plane. Contact forces are transformed back into body coordinates and applied at a body-frame contact lever arm, so all moment channels arise from `r × F`.

Tyre normal loads now come only from the suspension contact calculation. Aero is applied to the chassis through the same accumulated wrench; it is no longer added a second time as an immediate tyre-load multiplier. The resulting sprung-mass motion changes suspension compression and subsequent tyre loads.

The sampled track up vector and tangent initialise chassis attitude and are used to orient the corner contact forces. The fixed worker step remains `1/240 s`; snapshot cadence and render interpolation are unchanged. Snapshot quaternions are copied directly from the integrated rigid-body orientation.

### Governing equations and integration method

Translation uses:

`F_world = R(q) F_body`  
`a_world = F_world / m`  
`v_(n+1) = v_n + a_n Δt`  
`x_(n+1) = x_n + v_n Δt + 0.5 a_n Δt²`

For diagonal body inertia, rotation uses Euler's body equation:

`α_body = I⁻¹ [τ_body − ω_body × (I ω_body)]`

Quaternion kinematics use:

`q_dot = 0.5 q ⊗ [ω_body, 0]`

The rotational state (quaternion and body angular velocity) is integrated with coupled fourth-order Runge–Kutta under the per-step constant wrench; the quaternion is normalised after integration. Translation uses the exact constant-acceleration update for the force sample held during that fixed step. This is deterministic and appropriate for a 240 Hz real-time foundation, but it is not an implicit multibody/contact solver.

### Tests added or replaced

- `engine/physics/__tests__/rigidBody.test.ts`: quaternion convention and normalisation, force-to-acceleration, free fall, constant velocity, point-force moment, torque-to-angular-acceleration, torque-free gyroscopic momentum/energy drift, and constant-force 120/240 Hz partition consistency.
- `engine/physics/__tests__/verifyPhysics.ts`: retained track/tyre/aero model checks; added static equilibrium for all six car eras, finite-state and quaternion checks, acceleration/braking direction checks, combined brake/steer operation, and per-era diagnostic metric output.
- `package.json`: `test:physics` runs both deterministic suites.

The previous shared 0–100 km/h, 5.5-second speed and lateral-G pass/fail thresholds were removed because they rewarded a single performance envelope across unlike eras. The new per-era metrics are diagnostic outputs, not calibration claims.

**Execution status:** the test scripts have been authored but have not yet been executed in this repository environment. No test is claimed as passing here. The per-era outputs are therefore not yet available.

### Modified and new files

Modified:

- `engine/physics/vehicleDynamics.ts`
- `engine/types.ts`
- `engine/physics/__tests__/verifyPhysics.ts`
- `package.json`
- `docs/PHYSICS_CORE_AUDIT.md`

Added:

- `engine/physics/vector3.ts`
- `engine/physics/quaternion.ts`
- `engine/physics/forceAccumulator.ts`
- `engine/physics/rigidBody.ts`
- `engine/physics/__tests__/rigidBody.test.ts`

The worker, powertrain, Pacejka, aero evaluator, audio system, HUD, and snapshot interpolation module were not replaced.

### Remaining limitations and calibration dependencies

1. **Unsprung dynamics:** Stage 3 subsequently introduced per-wheel vertical displacement/velocity/acceleration, provisional unsprung masses, tyre vertical stiffness/damping, and equal/opposite suspension reactions. This is a four-corner unsprung approximation, not a complete multi-body hub/upright/tire structural model; its mass and stiffness/damping parameters remain provisional.
2. **Suspension calibration:** spring/damper/anti-roll/bump-stop parameters and the static-load preload remain based on the existing game definitions. Suspension travel and force caps are provisional protections, not measured F1 values.
3. **Inertia:** the chassis supplies only diagonal pitch/yaw/roll inertias. No measured full inertia tensor or products of inertia are available.
4. **Tyres:** Pacejka coefficients, combined-slip shaping, thermal windows, load sensitivity and wear rates remain provisional. No measured tyre-force datasets or relaxation-length data are present.
5. **Powertrain energy closure:** wheel rotational dynamics and tyre reaction torque remain, but engine/crank/clutch/shaft rotational energy is not fully modelled. Reflected drivetrain inertia remains approximate.
6. **Aerodynamics:** Stage 4 has refactored the quasi-steady model into relative-airflow, component load/drag/sideforce, optional ride-height maps, continuous wake and era-gated active-aero inputs. Component forces now enter the authoritative force accumulator at separate centre-of-pressure points. The remaining coefficients, drag split, fallback floor curves, wake envelope and centre-of-pressure defaults are provisional. There is no artificial porpoising force; no measured aerodynamic datasets or validated maps are available yet.
7. **Track contact and collisions:** contact normals come from the existing sampled track surface. The existing track-boundary containment remains a positional correction/velocity reflection rather than a fully resolved rigid-body collision impulse. There is no deformable road or barrier model.
8. **Validation:** vehicle-level timestep convergence, long-duration energy behaviour, all requested kerb/lockup/wheelspin/wet/slalom scenarios, browser runtime, graphics/audio regression suites, and production build still require execution. Until those checks run, numerical stability and end-to-end correctness are not established.

### Calibration conclusion

This change establishes a more coherent rigid-body force path and quaternion authority. It does **not** establish professionally calibrated or measured Formula 1 fidelity. The existing chassis, tyre, aero, suspension and powertrain parameters must be calibrated against licensed or otherwise credible vehicle-specific datasets before such a claim is justified.


### Observed deployment status

GitHub reported the Vercel deployment for commit `32e68a3e488031be990fbda20a3fd69103a5a08b` as **failure**. Its status description requests:

```bash
npx vercel inspect dpl_35FVwgj3M26r11GbVj2bDSkU5eko --logs
```

The deployment details page and logs were not accessible through the available GitHub/web connection, so the failure cause is unknown and is not attributed to a specific source-code error. No GitHub Actions workflow runs were associated with the commit. The execution environment could not clone the repository because DNS resolution for `github.com` failed; consequently `npm ci`, `npm run typecheck`, `npm run test:physics`, `npm run test:graphics`, `npm run test:audio`, and `npm run build` were not executed locally.


---

## Stage 4 — Aerodynamics and ground-effect refinement

**Implementation status:** aerodynamic component model and force-path integration authored; runtime verification remains pending.  
**Implementation branch:** `rebuild/hyperrealistic-foundation`.

### Changes

- Replaced the fixed-density/scalar-speed aero evaluator with relative-airflow dynamic pressure, session atmosphere, vector drag and yaw sideforce.
- Split front wing, rear wing, body, front floor and diffuser loads and applied each at a body-frame centre of pressure using the existing `ForceAccumulator` (`r × F`) path.
- Added optional typed 2D front/rear ride-height coefficient maps with validation, bilinear interpolation and safe edge clamping. Existing cars currently use a smooth provisional analytic fallback because measured maps are not present.
- Added separate front/rear ride-height response, a smooth wing saturation/post-stall approximation and era-gated active-aero blending.
- Replaced the former proximity wake gates with a continuous longitudinal/lateral/heading-aligned envelope that separates front, rear and floor load losses and drag reduction.
- Removed the independent CG-applied porpoising impulse. The retained legacy configuration property is ignored; any oscillation must emerge from the chassis/suspension/ride-height coupling.
- Added worker-level atmospheric update support and nested authoritative aero telemetry to physics snapshots.
- Added the live Aero Inspector to the existing Telemetry Viewer.
- Added an aerodynamic-specific test suite and wired it into `npm run test:physics`.

### Coupling and invariants

Aerodynamic forces enter the sprung chassis through the same force accumulator and single quaternion rigid-body integrator used by tyres and suspension. There is no second direct aerodynamic tyre-normal-load multiplier. The next fixed-step suspension/contact evaluation responds to the resulting chassis motion and updates corner loads. The worker remains the simulation authority at 240 Hz.

### Calibration and outstanding limitations

No measured aerodynamic coefficient tables, wind-tunnel/CFD maps, or measured pressure-centre locations were found in the repository. Existing car-era values remain provisional. The detailed body/wheel/cooling drag split and vehicle-specific underfloor maps are optional schema features but are not populated with invented values. Sideforce, induced-drag defaults, wing stall shaping, fallback floor curves, default centres of pressure, active-aero time constant and wake-envelope lengths are provisional approximations.

The wake is a compact track-relative approximation for current AI traffic, not CFD or a full multi-car flow solver. No validated hysteresis curve or unsteady aerodynamic state was available, so no hysteresis or separate porpoising oscillator has been added. Current session/track definitions do not carry measured wind/density histories; the optional TrackSpec atmosphere and worker update API must be supplied by the caller.

### Verification status

The following scripts are registered but **were not run** in this environment:

- `npm run typecheck`
- `npm run test:physics` (now includes `npm run test:aero`)
- `npm run test:aero`
- `npm run test:graphics`
- `npm run test:audio`
- `npm run build`

A local shallow clone failed because DNS resolution for `github.com` failed. The browser simulation and Vercel deployment were not inspected, so no test/build/deployment pass is claimed. The aerodynamic suite is authored, not execution-verified.


---

## Stage 5 — circuit geometry, surfaces and collision baseline audit

**Audit date:** 2026-12-01  
**Audited branch head:** `2e70866ff0b515fdaefc1bb75c9a8059e3dd93fd`  
**Status:** Baseline source audit and migration specification recorded; Stage 5 implementation/validation not yet complete.

### Existing shared geometry path

The current pipeline compiles 24 modern and 4 classic compact blueprints in `data/trackBuilder.ts`, then creates `TrackSpec.sampledPoints` in `data/tracks.ts`. The worker's `TrackSpatialIndex`, the Three.js `ProceduralTrack` renderer and the HUD minimap consume this sampled centreline. This is useful shared data, but it is not a complete canonical road/circuit model: boundaries, cross-sections, obstacles, pit geometry and directed timing lines are not part of the same data contract.

### Findings

- All modern/classic catalogue paths are manually authored straight/turn segment blueprints in the inspected branch. The declared official circuit length scales generated X/Z perimeter; it does not establish surveyed geometry. No source URL, licence, data version or geometry confidence is stored. All 28 named circuits are therefore classified **procedural reconstruction / low confidence** pending reference-backed migration. The skidpad is synthetic test geometry.
- `compileCircuit` distributes closure position error through nodes but does not enforce tangent continuity at closure. It scales only X/Z; Y elevations are left unscaled. It removes control nodes closer than 18 m in plan view.
- `buildSampledTrack` uses a fixed 24 subdivisions per control span, then uniform arc-length resampling. Frames are derived from tangent/world-up cross products, not parallel transport. The query returns the nearest sampled point rather than a closest point on a centreline segment.
- Spatial lookup is a local fixed sample window with a global full-sample fallback; a static grid/BVH is not built.
- Surface types are limited to asphalt, kerb, grass, gravel and pit. Wetness and water depth are not represented on surface regions. The tyre model uses generic surface multipliers plus weather/compound behaviour.
- Kerb contact uses a boolean lateral band and a sinusoidal 24 mm bump; the road renderer separately builds a fixed-width visual strip. Kerbs are not represented by a shared cross-sectional profile.
- Pit lane is inferred from a longitudinal fraction window and a right-side lateral band. It has no separate physical centreline or entry/exit connector.
- DRS activation and track timing use progress fractions and tolerances, not directed line-crossing events with interpolated crossing times.
- Track barriers are generated visually from a generic offset in `ProceduralTrack`. The inspected physics step instead clamps the vehicle CG at half-width + 13.5 m and reflects/scales horizontal velocity. This is not a barrier contact impulse, does not produce contact-point angular response, and is not tied to a shared obstacle transform.
- Track limits are evaluated at the CG rather than from all tyre contact points; off-track detection is not a boundary polygon/line query.
- Track maps show a centreline silhouette. They do not project the road boundaries, pit geometry, sectors, DRS or physical obstacles from a feature-complete model.

### Required migration

The Stage 5 migration is documented in `docs/TRACK_GEOMETRY_SYSTEM.md`. It preserves the current catalogue and legacy `TrackSpec` during the transition, adds traceable provenance/confidence, introduces canonical source records for geometry/cross-sections/surfaces/kerbs/boundaries/obstacles/pit/timing/DRS, and compiles those records into immutable runtime geometry shared by physics, rendering, collision, map and session systems. It explicitly prohibits using a track's nominal official length as proof of geometric accuracy.

### Validation state

No Stage 5 code changes, npm scripts, test suites, build, deployment, live browser driving, collision traversal, or repeated track-load disposal tests have been executed as part of this baseline audit. The current source defects above are confirmed by code inspection, not runtime measurements. No test result is being represented as passing.


---

## Stage 5 progress update — track query and contact integration

**Updated:** 2026-12-01  
**Implementation branch:** `rebuild/hyperrealistic-foundation`

Added provenance metadata to `TrackSpec`; existing compact modern/classic blueprints are explicitly marked manual/provisional, while the skidpad is marked synthetic test geometry. The track system documentation records that none of the 28 named layouts is verified from repository provenance.

The runtime query path now uses a static X/Z segment grid, continuous nearest-segment projection, interpolated longitudinal coordinates, `positionAtS`, parallel-transported frames and directed line-crossing queries. Vehicle timing uses geometric sector/start-finish crossings with sub-step event time. DRS detection uses forward line crossings. The track-limit rule now evaluates all four wheel contact projections and requires all four to be outside before invalidating, pending layout-specific boundary/rule data.

A generic rigid-body static-contact solver was added, including normal and friction impulses and point-force angular response. The old CG positional teleport/reflection was replaced by a provisional single-contact proxy tied to the shared legacy renderer wall offset. This is not a per-circuit obstacle mesh, a full vehicle collision shape, a deformable barrier or continuous collision detection.

Added track spatial and collision tests to the physics test script. **Tests have not been run**: this workflow has GitHub repository access but no local Node.js execution or browser; outbound clone access from the container was unavailable. Typecheck, all test commands, build, deployment and driving verification are unverified.

Outstanding items include surveyed circuit geometry and licensing provenance; complete canonical boundary/cross-section/surface/kerb/obstacle/pit/timing source data; local water/surface physics; full wall/body/wheel collision and CCD; actual pit-lane geometry; custom-track migration; feature-rich minimaps; and full project/browser validation.


### Additional Stage 5 consistency work

- The generic barrier proxy now uses an oriented body support rectangle (0.95 m half-width, 2.8 m half-length by default), theme-matched legacy wall height, and a representative contact-height gate. It remains a provisional envelope, not a physical mesh/collider or full-body continuous collision solver.
- The HUD minimap displays the road-width outline, start/finish, sectors and DRS zones from the same sampled track coordinates.
- A non-kerbed road edge is now treated as runoff/off-track immediately outside the road boundary rather than as an unmarked legal kerb strip.
- Directed line crossings also verify the projected longitudinal neighbourhood to reduce branch ambiguity at nearby self-crossings.
- Added `npm run test:track` as a standalone script and chained it into `npm run test:physics`.


---

## Stage 5 continuation update — pit lane and surface/collision hooks

**Updated:** 2026-12-01

- Added a separate canonical pit-lane spatial index and query. Its returned surface frame is consumed by wheel-contact normal evaluation; its renderer draws a matching road ribbon from the same pit centreline and cross-section data.
- Pit-lane query results include independent pit distance and lateral offset. Canonical pit-lane speed limit is passed into the powertrain limiter instead of assuming 80 km/h.
- DRS, DRS detection, sector and start/finish events are suppressed while the vehicle is on the separate pit surface.
- Actual pit entry/exit connector geometry, pit boxes and continuous progress mapping are not present yet. Connector IDs alone do not make the pit lane a connected driveable route.
- Calibrated surface material friction caps and rolling-resistance coefficients can now feed the Pacejka evaluator. Only `reference-calibrated` material definitions are applied; current provisional catalogue surfaces remain unvalidated and have no such coefficients. Low and zero friction caps are respected.
- Canonical obstacle segments can be indexed, collision-tested as oriented boxes against a chassis proxy, resolved through rigid-body impulses and rendered from the same source endpoints/dimensions. This is not full vehicle collision geometry or continuous collision detection.
- New pit-lane and surface regression assertions were added. **No tests were executed** in this workflow. The current Vercel result is a deployment build-rate-limit failure, not a successful deployment or a confirmed TypeScript failure. Local typecheck/build/browser verification remain outstanding.


---

## Stage 5 map and direction-aware session integration

**Updated:** 2026-12-01

- HUD and circuit-selection map bounds now include canonical pit-lane coordinates and display the pit-lane path separately from the main circuit.
- HUD minimap now renders the player's and traffic cars' actual quaternion-derived heading vectors, not just their positions.
- Pit-limiter text reads the selected track/layout speed limit.
- Reverse and bidirectional directed line-crossing cases were added to the track spatial regression suite. DRS line crossings honour the detection-line direction field; reverse DRS zones are rendered in the corresponding direction on the HUD map.
- DRS eligibility is cleared while on the canonical pit lane. Lap/sector/start-finish and DRS events are suppressed on that separate pit surface.
- The separate pit route remains provisional infrastructure: there are no actual authored entry/exit connector curves, pit boxes or continuous pit/main track progress mapping in the current catalogue.

No build, test suite or browser scenario has been executed by this GitHub-only workflow. The Vercel status remains subject to the build-rate-limit failure described below.


### Geometry topology and full-lap DRS follow-up

- Canonical source validation checks zero-length centreline segments and non-adjacent plan-view crossings. Grade-separated overpasses are permitted when interpolated crossing heights differ by at least 1.2 m.
- The existing compact manual-reconstruction catalogue can contain control-polygon crossings (Jeddah was observed during CI). These now surface as explicit validation warnings for `manual-reconstruction` provenance so the provisional catalogue remains available. Equivalent same-grade crossings from custom-user or reference-backed sources are errors. This warning concerns the authored control polygon and is not a statement that the final Catmull-Rom road is proven self-intersection-free.
- Canonical DRS zones carry `coversEntireLap` to distinguish the legacy 0-to-1 full-lap interval from an accidental zero-length interval at the closed-loop seam. Physics eligibility and HUD map rendering respect this flag.


### Camber propagation follow-up

- Fixed canonical `camberRad` being dropped at the sampler boundary. Sampled track points now retain camber, and the shared transported road frame applies banking plus camber around the local tangent.
- The independent pit-lane contact frame and rendered pit-lane ribbon apply the same combined banking/camber, keeping wheel normals and visible surface aligned.
- Added main-road and pit-lane camber regression assertions. No track-specific reference camber measurements are supplied; existing catalogue values remain provisional.


## Stage 5 verification report — 2026-12-01

**Verified source commit:** `dba89ec42a8dee9183d5a245fcce6228674f7548`  
**GitHub Actions:** [https://github.com/AarnavB/sector3/actions/runs/46584334422](https://github.com/AarnavB/sector3/actions/runs/46584334422) — `success`

The branch's validation workflow completed `npm ci`, TypeScript typecheck, physics/track regressions (including 240 Hz verification and aero tests), graphics tests, audio tests and the production build. The 240 Hz verification reported sample integrity for 29 circuit/test layouts. The track-specific tests cover continuous segment projection, 3D branch disambiguation, frame/camber invariants, directed line crossings, full-lap DRS seam semantics, surfaces/material calibration hooks, pit-lane queries and rigid-body obstacle impulses.

No live browser simulation or visual driving/collision scenario was run. The Vercel status remains a provider-side `build-rate-limit` failure despite the successful GitHub Actions production build. `npm ci` reported one critical-severity dependency audit finding; no dependency security remediation was performed here.

**Stage status remains partial, not complete:** the existing named circuit catalogue is still provisional and not survey-verified; current catalogue layouts contain no authored per-circuit obstacle segments or connected pit entry/exit and pit boxes; wet/water surface regions are incomplete; custom-track UI migration, adaptive geometry sampling, swept collision detection/full vehicle colliders and live browser verification remain outstanding.


### Connected pit-route continuation — 2026-12-01

- Added explicit entry/exit connector polylines, anchored to a main-track distance fraction and lateral offset. Canonical validation checks anchor proximity, route joins, connector IDs, point IDs and geometry.
- Physics and rendering now consume the connected entry → pit lane → exit path. The pit-route arc coordinate maps across the main-circuit progress interval so telemetry/race progress does not jump to an unrelated nearest-road projection while on pit road.
- Traffic gap and snapshot progress use the mapped spatial-query distance. DRS and lap/sector/start-finish event suppression on the separate pit surface remains in place.
- Added synthetic regression coverage for both connectors, pit-lane progress, contact frame and mapped main-track coordinate. No named track pit route was fabricated.

Pit boxes, pit-stop servicing/occupancy, source-backed per-circuit connectors, connected surface boundary blending and live browser verification remain outstanding. Stage 5 remains partial until these and the other catalog geometry/data gaps are resolved.


## Stage 5 continuation — connected pit route and box occupancy (2026-12-01)

The pit-road model now supports explicit entry/exit connector polylines anchored to main-track distance fractions and signed lateral offsets. The canonical validator checks connector types, finite source geometry, attachment proximity, joins to the pit-lane centreline, IDs and the ordering of main-track attachment points. Physics, 3D rendering, HUD minimap and circuit-selection map share the concatenated route helper. Pit-route progress maps to the declared main-track interval, so timing/session progress and traffic gaps do not jump to an unrelated nearest-road projection while on the pit road.

Pit boxes are authored rectangles along the pit-lane centreline. Validation enforces finite dimensions/progress/heading, IDs and fit within the local asymmetric pit-lane road envelope. A static frame is compiled once by the spatial index, which returns a pit-box ID when the chassis reference point occupies the box. The same pose drives the 3D outline and HUD marker/state. This does not implement pit service operations.

### Verified automated checks

On branch head `cd593775d8ef348d0b5e339292316d30929b53ee`, GitHub Actions run [46640276998](https://github.com/AarnavB/sector3/actions/runs/46640276998) completed successfully. `npm ci`, typecheck, physics/track tests, graphics tests, audio tests and production build all passed. The dependency install emitted one critical severity advisory; no dependency change was made to address it.

### Remaining sign-off blockers

- All 28 named modern/classic circuits still use provisional compact blueprints; none is currently backed by venue-surveyed or independently verified geometry/provenance.
- No actual per-circuit pit connector or pit-box coordinates have been authored. The connector/box fixture is synthetic regression data, not a real venue.
- Pit-box occupancy is not pit-stop servicing: refuelling, tyre changes, repairs, crew interaction, strategy and service timing are not implemented.
- Local painted/aggregate surface regions, dynamic water depth/drainage and track-local environmental variation remain incomplete.
- Full vehicle shape/wheel/wing collision, robust multi-contact solving and swept continuous collision detection remain incomplete.
- The custom track builder is not yet migrated to edit the canonical geometry model end to end.
- Browser-based driving, camera/map visual inspection and real collision scenarios have not been executed in this GitHub connector workflow.

**Stage 5 status: partial, with automated checks green.** Do not label Stage 5 fully complete until venue-backed track data, pit-service behavior, remaining collision/surface work and live browser validation have been completed.
