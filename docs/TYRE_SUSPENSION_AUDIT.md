# Sector3 Tyre & Suspension Audit

**Repository:** `AarnavB/sector3`  
**Branch:** `rebuild/hyperrealistic-foundation`  
**Starting revision:** `e16dda9943c5169af7d194de0f7496c2e3ffe9f9`  
**Audit date:** 2026-12-01  
**Status:** Stage implementation committed; runtime and production validation still require execution.

## 1. Baseline findings

The prior `docs/PHYSICS_CORE_AUDIT.md` establishes the 6-DOF rigid body as authoritative: world position/velocity and integrated quaternion/body angular velocity live in the rigid-body state, and chassis forces enter through the existing force accumulator. The worker advances at `1/240 s` and emits snapshots at 120 Hz.

Stage 3 baseline limitations found in the current branch:

- Wheel angular velocity was integrated, but there was no independently integrated unsprung vertical state. Contact was inferred from chassis-anchor clearance.
- Suspension compression was clamped to -60/+80 mm. Spring, bump/rebound damper, anti-roll and bump-stop logic existed, but its output was treated as tyre normal load.
- The chassis received the full tyre normal force at the contact patch. The wheel mass and its equal/opposite suspension reaction were not independently represented.
- Combined slip used a blended ellipse projection rather than a strict resultant-force bound for all slip combinations.
- Slip ratio and slip angle drove tyre force instantaneously; no relaxation-length state existed.
- Hot pressure used a temperature ratio on gauge pressure rather than absolute pressure.
- Compound coefficients, temperature windows, cooling and wear were not supported by measured tyre datasets.
- Track queries already exposed sampled elevation, tangent, surface normal, surface classification and kerb bump height; these are retained.

The repository has no verified per-car unsprung masses, suspension hardpoints, motion ratios, camber-gain curves, roll-centre coordinates, anti-dive/anti-squat geometry, tyre vertical stiffness curves, measured Magic Formula coefficients or relaxation-length data.

## 2. Retained, replaced and extended

**Retained:** authoritative 6-DOF chassis and quaternion; force accumulator and point-force (r\times F); worker timing and snapshot cadence; existing track sampler; Ackermann steering; per-era chassis/powertrain definitions; setup controls; assists; thermal/wear state; existing telemetry pipeline.

**Extended/replaced:** independent FL/FR/RL/RR vertical wheel states; separate spring reaction and tyre normal-force path; body principal-axis effective translational mass (total mass planar, sprung mass vertical); signed suspension reaction, progressive bump and droop stops; compliant tyre-normal force with contact loss/re-entry; first-order longitudinal/lateral relaxation; radial combined-slip friction bound; slip-work heating estimate; absolute-pressure ideal-gas update; richer per-wheel telemetry.

## 3. Wheel/contact architecture

Each corner holds a persistent `WheelVerticalState`: road-relative vertical displacement, velocity, acceleration, normal load and contact flag. Chassis anchor displacement and velocity are evaluated from the authoritative rigid-body pose, linear velocity and angular velocity.

With (y_w) the wheel displacement relative to the local road and (y_s) the chassis anchor displacement along surface-up:

$$
x_s=y_w-y_s,\qquad \dot{x}_s=\dot{y}_w-\dot{y}_s
$$

The suspension force on the sprung chassis is:

$$
F_s=F_{preload}+k_s x_s+c(\dot{x}_s)+F_{ARB}+F_{bump}+F_{droop}
$$

Bump/rebound use independent setup multipliers and the existing two-slope damper. The bump stop engages progressively below the setup ride-height threshold; a progressive extension stop engages beyond 60 mm droop. Displacement is not clamped. Suspension force is applied at the chassis mount through the force accumulator.

Tyre carcass compression (x_t=\max(0,-y_w)) produces:

$$
F_z=\max(0,F_{z,static}-k_t y_w-c_t\dot{y}_w g(x_t))
$$

where (g(x_t)) ramps damping over the first 12 mm compression. Wheel-mass motion follows:

$$
m_u\ddot{y}_w=F_z-F_s-m_u g_n
$$

A semi-implicit Euler step advances the unsprung state at 240 Hz. Tyre normal force acts on the unsprung wheel; only suspension reaction acts on the sprung chassis. This avoids applying the tyre's vertical contact force twice.

The 22 kg/corner total unsprung fallback, 240 kN/m tyre vertical stiffness and 1.6 kN·s/m vertical damping are provisional generic values, not measured F1 data. Wheel mass is allocated front/rear in proportion to static axle load so static wheel equilibrium matches the existing weight-distribution specification. Per-corner overrides can be supplied to the wheel step in future.

The rigid-body translational mass remains total vehicle mass in planar axes and uses sprung mass in the body vertical axis. This is a reduced-order approximation: lateral/longitudinal wheel-centre translation is constrained to the chassis, and the diagonal chassis inertia still uses existing total-vehicle estimates.

## 4. Tyre model and transient equations

The existing Magic Formula pure-slip functions and compound parameters are retained. Combined force is constrained by:

$$
\sqrt{F_x^2+F_y^2}\leq \mu_{peak}F_z
$$

This friction-circle bound is stable and strict, but does not represent measured anisotropic combined-slip weighting or tyre-specific interaction coefficients.

Relaxed slip follows first-order relaxation-length response:

$$
\dot{\kappa}_{rel}=\frac{|V|}{L_x}(\kappa-\kappa_{rel}),\qquad
\dot{\alpha}_{rel}=\frac{|V|}{L_y}(\alpha-\alpha_{rel})
$$

The fallback lengths are (L_x=0.28\,m), (L_y=0.42\,m), provisional until measured tyre data is supplied. Effective speed is floored at 2 m/s for low-speed numerical stability.

The quasi-steady slip heating estimate is:

$$
P_{slip}=|F_x|\,|\kappa V|+|F_y|\,|\tan(\alpha)V|
$$

This is not a measured carcass heat-flow or wear model. Hot pressure now uses absolute pressure in the ideal-gas ratio and returns gauge psi. Existing thermal windows, cooling coefficients, wear rates and compound grip values remain provisional.

## 5. Surfaces, weather and geometry limitations

Existing asphalt, kerb, grass, gravel and pit classifications are retained. The per-corner contact point and sampled surface normal are exposed in telemetry. Existing weather-dependent compound grip and slick aquaplaning approximation remain; no measured standing-water film depth or hydroplaning threshold was available.

The repository lacks verified suspension hardpoints. Motion ratio is therefore treated as 1.0 (setup spring rates interpreted as effective wheel rates). No precise camber gain, toe compliance, roll centre, anti-dive or anti-squat values have been invented.

## 6. Tests added

Added deterministic checks for unsprung static equilibrium; bump/rebound force direction; progressive bump/droop stops; airborne zero load; zero-to-positive recontact; long-duration fixed-step finiteness; combined-slip force-circle limit; and relaxation transient/convergence. Existing rigid-body and vehicle-level physics tests remain in the `test:physics` workflow.

## 7. Validation and calibration status

Authored checks still require execution in a Node/npm runtime:

- `npm run typecheck`
- `npm run test:physics`
- `npm run test:graphics`
- `npm run test:audio`
- `npm run build`

No test or production build is claimed as passing here. Browser worker profiling, kerb/contact force continuity, vehicle-level wet/slalom/lockup/wheelspin runs and 240 Hz performance remain pending.

Remaining calibration dependencies: vehicle-specific unsprung mass and suspension geometry; tyre vertical stiffness/damping; measured Magic Formula/combined-slip data; relaxation lengths; compound thermal/wear data; water-film and aquaplaning data; brake-to-tyre thermal transfer; measured inertia tensors and aerodynamic load distribution.

## 8. Force-feedback signal

The legacy time-synthesized kerb sine has been removed. The kerb rumble/FFB cue is now derived from per-wheel unsprung vertical acceleration while that wheel is in kerb contact. Tyre self-aligning moment and body lateral acceleration remain the steering-force inputs. The kerb gain is a tactile scaling approximation, not a measured steering-rack torque model; suspension geometry and steering compliance data are still required for physically calibrated kerb torque.
