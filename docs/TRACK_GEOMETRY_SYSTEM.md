# SECTOR3 Track Geometry & Collision System

**Branch:** `rebuild/hyperrealistic-foundation`  
**Audit baseline:** `2e70866ff0b515fdaefc1bb75c9a8059e3dd93fd`  
**Audit date:** 2026-12-01  
**Status:** Stage 5 baseline audit and migration specification. The current circuit system is not yet a surveyed or physically complete track environment.

## 1. Executive assessment

The current project has one useful shared sampled-point array: `TrackSpec.sampledPoints`. It is generated once in `data/tracks.ts`, passed to the physics worker through `TrackSpec`, and consumed by both `TrackSpatialIndex` and `ProceduralTrack`. The HUD minimap also derives its path from these points. This is a sound starting point for a canonical geometry pipeline.

That shared array is not yet a complete authoritative circuit model. It describes a sampled centreline with a width, tangent/frame, a few binary kerb flags and a coarse runoff label. Road mesh generation, tyre contact classification, barriers, pit lane, DRS, timing and map presentation add separate approximations around it. In particular, the rendered barrier does not have a corresponding physical collider, and the road cross-section is not represented as a first-class surface.

**No circuit in the inspected catalogue can currently be classified as a verified geometric reproduction from repository evidence.** The 24 modern and 4 classic circuit entries are hand-authored straight/turn blueprints. Their `officialLengthM` values scale a generated plan-view path; they do not validate its corner locations, curvature, topology, width, elevation or local geometry. The catalogue name, venue theme, record display and length metadata must not be mistaken for surveyed track data.

## 2. Existing track architecture (as audited)

### Source catalogue and build

- `data/tracksModern.ts`: 24 modern-circuit blueprints.
- `data/tracksClassic.ts`: 4 historical-circuit blueprints.
- `data/trackBuilder.ts`: `CompactCircuitBlueprint` and `compileCircuit` create a polyline from a sequence of `straight` and `turn` instructions.
- `data/tracks.ts`: compiles all catalogue entries and precomputes `sampledPoints` at a nominal 3 m spacing; the skidpad uses a 5 m spacing.
- `engine/types.ts`: `TrackSpec`, `TrackNode`, `TrackSamplePoint`, `DrsZoneDef` and a five-value `SurfaceType` are the current contracts.

### Runtime and consumers

- `engine/physics/trackSpatial.ts`: samples a closed Catmull–Rom curve, estimates arc length, creates a local frame and classifies the queried centreline offset as asphalt, kerb, grass, gravel or pit.
- `engine/physics/vehicleDynamics.ts`: queries the centre of gravity and four wheel anchors through `TrackSpatialIndex`; uses the result for terrain height, tyre surface, DRS, track progress, off-track state and timing.
- `engine/physics/physics.worker.ts`: owns the engine and advances it at `FIXED_DT = 1/240 s`; the worker receives the full `TrackSpec`.
- `components/scene/ProceduralTrack.tsx`: generates the road ribbon, white edge lines, runoff apron, terrain skirt, kerb strips, barrier wall strips and racing-line strip from `sampledPoints`.
- `components/hud/F1Hud.tsx`: derives a 2D outline from every fourth sampled point and fits it into a bounding box.
- `components/menus/MainSelector.tsx`: builds a track silhouette from the track data rather than a separately surveyed map.
- `components/SimulatorApp.tsx`: passes the selected `TrackSpec` to the worker and renderer.

This is a shared-centreline arrangement, not yet the required single source of truth for every physical and visual track feature.

## 3. Specific inconsistencies and risks

### Geometry authoring

1. Blueprints encode only straight length, turn length/angle, optional elevation delta, one banking value, a constant/default width, two kerb booleans and one runoff label.
2. The path builder begins from a heading and integrates segments. It then linearly distributes the endpoint closure error across all control points. This forces endpoint position closure but does not enforce tangent/curvature continuity at the join.
3. The compiler scales X/Z by a factor based on the approximate plan-view perimeter and `officialLengthM`. The Y/elevation values are not scaled with that factor. The resulting 3D arc length can therefore differ from the declared `TrackSpec.lengthMeters`.
4. A minimum 18 m X/Z control-point spacing removes nearby points. This can delete intentional chicane, hairpin or transition detail.
5. The sampling pass uses a fixed 24 subdivisions per control span and a uniform final sample spacing. It is neither curvature-adaptive nor based on survey accuracy.
6. The current frame is reconstructed from the tangent crossed with world-up. It is not parallel transported and can become ill-conditioned for near-vertical tangents; abrupt orientation changes are possible in difficult geometry.
7. Circuit metadata has no source URL, source licence, survey date, reconstruction method, layout revision or confidence field.

### Spatial and physical queries

1. The spatial query searches a fixed +/-35-sample hint window and may fall back to a full sample scan. This is deterministic but not a prebuilt spatial acceleration structure.
2. The closest result is a nearest sample, not a projection onto the closest centreline segment. Lateral offset, elevation and progress therefore quantise to the sampling interval.
3. Lateral position is represented as one scalar offset from the centreline. There is no explicit left/right boundary geometry, road cross-section or per-region polygon classification.
4. Surface classification uses a single width threshold and the two runoff labels. `SurfaceType` currently supports only `asphalt`, `kerb`, `grass`, `gravel` and `pit`.
5. Wetness is primarily handled in the tyre evaluator using compound/weather coefficients and a generic slick aquaplaning speed factor. The track surface itself has no water depth, drainage, retention, local wetness or material temperature data.
6. Kerb detection is a 1.35 m lateral band gated by a boolean. Its 24 mm bump is a sinusoid of track distance, not a sampled kerb cross-section. The rendered kerb width/height is separately hardcoded in `ProceduralTrack`.
7. The skidpad is a special-case query. Its source is a four-node, 200 m by 200 m rectangle with 400 m declared road width; the query returns a radial distance and fixed asphalt/ground height rather than using ordinary track geometry. It is a synthetic proving-ground mode, not a geometrically surveyed skidpad.

### Barriers and collision

1. `ProceduralTrack` renders a continuous wall strip at approximately half-road-width + 14.5 m, with a generic height. Its placement and type are not represented in `TrackSpec`.
2. The inspected physics step contains a centre-of-gravity boundary correction at half-width + 13.5 m. It moves the car position back inside and reflects/scales horizontal velocity. It is not a rigid-body contact impulse and does not use a wall contact point, normal impulse, friction impulse, inertia or angular response.
3. The visible barrier and the physical containment threshold are similar constants, not one shared collider definition. Vehicle wheels/body parts are not tested against obstacle geometry.
4. No swept collision query was found in the inspected track collision path. High-speed tunnelling against physical barrier geometry is therefore not addressed by this path.

### Pit, DRS, timing and maps

1. Pit lane membership is inferred from a fractional window around the lap seam and a right-side lateral offset band. No separate pit-lane centreline, width, surface, pit boxes, entry/exit connectors or collision boundaries are defined.
2. DRS zones and detection points are stored as fractions. Detection uses a tolerance window around the current fraction, which can trigger repeatedly or be missed depending on step size and direction; it is not a directed crossing event.
3. Sectors are fractions of the current nearest sample. Sector timing is triggered when the current fraction falls beyond a threshold; no line segment crossing is interpolated.
4. Start/finish completion uses a broad previous-progress/current-progress wrap condition (`>0.85` to `<0.15`) with a minimum elapsed-time guard. It does not test the configured start-line segment or crossing direction.
5. The HUD map is a centreline outline, not the full road boundary/cross-section projection. It is derived from the same samples, but it cannot represent physical boundaries, kerbs, runoff, barriers, pit lane or DRS accurately.
6. The current racing-line strip follows centreline samples with target-speed colours. It is not a constrained optimised racing line and its renderer has no collision-aware geometry validation.

## 4. Geometry-confidence classification

The following classification is based only on source material present in the audited branch. It does not assert that no external public reference exists; it records that no such provenance is currently attached to the repository geometry.

| Circuit set | Entries | Repository geometry source | Confidence |
|---|---:|---|---|
| Modern catalogue | 24 | Hand-authored compact straight/turn blueprint, procedurally closed and plan-view scaled to declared length | **Provisional / low** |
| Classic catalogue | 4 | Hand-authored compact straight/turn blueprint, procedurally closed and plan-view scaled to declared length | **Provisional / low** |
| Skidpad | 1 test mode | Synthetic rectangular proving-ground definition and special-case query | **Synthetic test geometry** |

No entry is presently **verified** or **surveyed** in the sense required by this stage. A declared official lap length is metadata, not geometry provenance. Existing DRS fractions, sector splits and lap record strings are likewise not evidence of surveyed coordinates.

## 5. Canonical model target

The canonical track source should describe the physical circuit, not renderer-specific mesh arrays. It should have stable, layout-scoped IDs and explicit units.

### Source representation

The source model should include:

- Circuit identity, layout identity/revision, category, venue metadata, units and world/local coordinate convention.
- Provenance records: source name, URL or dataset ID, licence/terms, date/version, transformation notes and confidence.
- Centreline control points or surveyed 3D samples with explicit arc-length / coordinate semantics.
- Variable-width cross-sections: left/right edge offsets, road crown, camber, banking and cross-section profile.
- Surface regions with stable material IDs, polygons or longitudinal/lateral extents, local wetness/drainage and physical material properties.
- Kerb segments with profile ID, inner/outer edge, width, height profile and material.
- Runoff regions, track-limit lines, grass/gravel/sand/dirt/tarmac boundaries.
- Barriers and obstacles as stable, typed collision features with a shared visual/collision transform.
- Pit lane as its own centreline, connectors, pit boxes and speed-limit zones.
- Start/finish and sector line segments, grid slots, DRS detection lines and zones.
- Corner and racing-line metadata keyed to the same layout coordinate.

### Derived runtime representation

A deterministic preprocessing pass should compile immutable runtime data when a layout loads:

1. Validate source IDs, units, finite values, closure and topology.
2. Compute a high-accuracy arc-length lookup table.
3. Resample with curvature/shape-error controls; preserve source-to-derived segment IDs.
4. Construct a stable parallel-transport frame and apply bank/camber as a separate rotation.
5. Generate full cross-section vertices and normals from the physical road profile.
6. Derive exact left/right road edges, surface-region lookup, kerb meshes and boundary polylines from those cross-sections.
7. Generate collision primitives/meshes from the same obstacle and barrier source features used for rendering.
8. Build static spatial acceleration structures (segment grid/BVH) for centreline, surface, boundary and obstacle queries.
9. Build the 2D map projection from the same geometry, preserving feature IDs and longitudinal coordinates.
10. Expose read-only queries for `positionAtS`, `frameAtS`, `closestCentreline`, `surfaceAtContact`, `boundaryAt`, `obstaclesNear` and line-crossing events.

The runtime object must carry source/layout revision identifiers so diagnostics can trace any rendered or physical feature back to its authoring data. Render LOD may simplify visual detail only; it must never change road contact, width, obstacle or timing data.

## 6. Coordinate and sign conventions

- World up is **+Y**.
- Vehicle body axes are **+X left, +Y up, +Z forward**, per the existing physics type documentation.
- Track longitudinal coordinate `s` increases in the forward circuit direction, in metres of 3D centreline arc length.
- Track progress fraction is `s / totalLengthM` and is derived from the authoritative arc-length lookup.
- Track lateral offset is positive to the track's right when looking in the forward direction; negative is left. This is the current `TrackSamplePoint.n*` convention.
- Road surface normal points upward. Cross-section and normal vectors must be orthonormal within numeric tolerance.
- All lengths are metres, angles radians internally (degrees only at data/import boundaries), time seconds, force newtons and impulse N·s.
- Start/finish, sectors, pit connectors and DRS detection are directed geometric lines/zones in a specific layout, not loose world-space radii.

The frame convention must be asserted in tests, especially because body +X is left while track lateral-positive is right.

## 7. Migration strategy

### Phase A — establish traceability and preserve compatibility

- Keep all 24 modern entries, 4 classic entries and the skidpad mode loadable.
- Add explicit geometry provenance/confidence metadata. Mark current compact blueprints as procedural reconstructions with low confidence.
- Retain the current `TrackSpec` contract during the first migration step so existing UI and worker messages continue to work.
- Stop treating `officialLengthM` as a substitute for source survey geometry; report compiled 3D length separately.

### Phase B — canonical authoring and deterministic compiler

- Introduce layout-scoped canonical source records for road cross-sections, surfaces, kerbs, boundaries, obstacles, pit lane, timing and DRS.
- Keep source authoring immutable and compile separate runtime geometry.
- Add closure, tangent-continuity, self-intersection, width, finite-value and surface-topology validation.
- Support importers for permitted open/reference data; store licensing and provenance beside the data.
- Retain old blueprints only as labelled migration input, not as surveyed geometry.

### Phase C — shared physical/render runtime

- Make the derived runtime geometry the only input to physics queries, road/kerb mesh creation, boundaries, collision geometry, map projection and lap/session systems.
- Replace nearest-sample snapping with exact closest-segment projection and prebuilt acceleration structures.
- Use the actual cross-section for wheel contact/elevation and kerb traversal.
- Replace synthetic runoff/pit-lane membership with explicit regions and separate pit-lane geometry.
- Replace centre-of-gravity containment with contact-point obstacle collision and rigid-body impulses, with swept tests for high speed.

### Phase D — track systems

- Use directed crossing tests against the same start/finish, sector and DRS detection line segments.
- Interpolate crossing time and track coordinate between previous/current physics states.
- Derive minimap and previews from left/right physical boundaries plus features from the same runtime geometry.
- Keep racing-line data separate but constrain it to the same road boundaries and coordinate system.
- Migrate the custom track builder to the canonical source schema with actionable validation errors.

### Phase E — validation and catalogue migration

- Build geometry, query, surface, collision, timing and integration tests before elevating circuit confidence.
- Migrate and independently verify layouts one by one. A layout remains provisional until source data and topology are validated.
- Run the existing physics/graphics/audio regression commands and browser tests on the actual app.
- Record unverified features explicitly; do not silently fill missing survey data with generated precision.

## 8. Required validation gates

A circuit may not be marked verified until the repository contains provenance and tests for:

- Centreline and 3D arc-length agreement with the declared source.
- Layout topology, closure, tangent continuity and no unintended self-intersections.
- Left/right boundaries, width profile, surface cross-section and kerb position/height consistency.
- Physics contact points and render mesh correspondence.
- Obstacle/visual-barrier transform correspondence and collision impulse tests.
- Directed start/finish, sector and DRS line crossings.
- Pit entry/exit connectivity and speed-limit zones.
- Map projection correspondence to the physical road boundaries.
- Repeated layout loading/disposal and stable worker performance.

A provisional reconstruction may still be playable, but its label must remain visible in source metadata and documentation.

## 9. Baseline status and limitations

This document records a source inspection of the named branch. It does **not** claim that Stage 5 implementation is complete. No npm command, physics test, graphics test, audio test, production build, browser drive, or collision scenario was executed during this remote audit. The GitHub connector can inspect and commit repository text, but it does not provide a live local Next.js browser session or a physics runtime in this workflow.

The next implementation increment should begin with a tested runtime geometry/query core, then wire its output into rendering, wheel contacts, collision, timing, pit/DRS and map systems. This baseline document intentionally records the architecture before those changes.


---

## Stage 5 implementation increment — shared queries, crossings and provisional wall response

**Updated:** 2026-12-01  
**Status:** Partial implementation committed; not validated by executing the project.

### Runtime query work completed

- `TrackSpatialIndex` now builds a static 64 m X/Z uniform grid over centreline segment AABBs when a track is loaded.
- Closest-centreline queries project onto the continuous nearest sample segment rather than returning only the nearest sample vertex. The result carries segment index and interpolated longitudinal distance.
- Added `positionAtS` for wrapped longitudinal-coordinate sampling and `closestCentreline` as an explicit query name.
- Replaced per-sample world-up frame reconstruction with a parallel-transported lateral frame and distributed closed-loop twist correction. Banking is applied after frame transport.
- Added geometric forward-line crossing queries with within-step crossing interpolation and road-width gating.
- Sector and start/finish timing now use directed crossings. DRS detection points are checked as directed crossings and no longer use the previous broad fraction tolerance.
- Lap validity now uses the four wheel contact-position projections. The current provisional rule invalidates only when all four tyre projections are beyond the legal road/kerb envelope; it does not treat chassis overhang alone as a violation.
- The HUD minimap now outlines the road from the same sampled left/right cross-section offsets, and draws sector lines, start/finish and DRS segments using the circuit's fraction metadata.

### Collision work completed, with explicit limits

- Added a generic static-contact impulse solver. It accounts for relative contact-point velocity, normal impulse, Coulomb-limited tangential impulse, the world-space inverse inertia transform, and angular impulse from `r × J`.
- Residual overlap is resolved by bounded positional correction; that correction is not used as the primary collision response.
- Replaced the prior CG teleport/reflection boundary clamp with a provisional single-contact barrier proxy.
- The legacy renderer and proxy now share `TRACKSIDE_BARRIER_OFFSET_FROM_ROAD_M = 14.5` metres. The proxy uses an oriented 0.95 m half-width × 2.8 m half-length body support rectangle, a local contact-height offset, and the legacy 1.1 m / 1.45 m wall-height range by venue theme. Restitution and friction remain provisional.

**This is not yet a full physical circuit obstacle implementation.** The source data still has no per-layout barrier segments, barrier height, obstacle categories/material definitions, tyre-barrier deformation, wheel/body proxy shapes or swept contact geometry. The proxy follows the existing generic wall strip and must not be described as verified barrier geometry or full-body collision fidelity.

### Tests added

- `engine/physics/__tests__/trackSpatial.test.ts`: closed-loop frame orthogonality, nearest-segment projection, signed lateral offset, arc-length lookup/wrap, surface classification, far-off-track queries and directed line-crossing direction/time.
- `engine/physics/__tests__/trackCollision.test.ts`: shared legacy barrier envelope, impulse direction, friction, off-axis angular response, separating contacts, bounded correction and kinetic-energy check.
- Both tests are exposed through `npm run test:track` and included in `npm run test:physics`. The spatial suite also checks start/finish seam crossings, duplicate suppression, and that an edge without a kerb is not silently treated as legal asphalt.

At the time of this initial source audit, the tests had not yet been executed. The verified CI results are recorded in the Stage 5 status update at the end of this document.

### Remaining Stage 5 work

1. Replace compact blueprints with source-backed 3D circuit data and independently validate each layout; all named layouts remain provisional.
2. Introduce the complete canonical source/runtime schema for cross-sections, left/right boundaries, surface regions, kerb profiles, runoff polygons, obstacles, pit lane, grid, start/finish, sectors and DRS.
3. Replace flat road/kerb assumptions with one geometry compiler that emits matching physical contact, render, map and collision features.
4. Replace generic surface multipliers with data-driven per-surface properties, local water depth/wetness, drainage and roughness connected to the tyre model.
5. Replace the legacy barrier proxy with per-circuit obstacle geometry, wheel/body collision shapes, multi-contact resolution and continuous collision detection.
6. Replace the fraction-based pit lane with connected pit-lane geometry, entry/exit connectors, pit boxes and speed zones.
7. Migrate the custom track builder to validated canonical source data.
8. Extend the minimap and selector previews to sectors, start/finish, DRS, pits, boundaries and other supported features.
9. Complete geometry, contact, collision, track-system and load/disposal integration tests, then run all project commands and browser driving scenarios.

### Validation limitations

The GitHub connector does not expose a local browser session in this workflow, so live driving, camera inspection and collision visualisation remain unverified here. The original source-audit validation note is superseded by the Stage 5 CI update at the end of this document. CI now runs typecheck, physics/track, graphics, audio and production build on each branch push; that does not replace browser driving scenarios.


### Final consistency pass (source-reviewed, not executed)

- The collision proxy now uses an oriented rectangular body support extent rather than a circular half-width radius, and only resolves contact when its representative body-side point lies within the visible wall's vertical interval. This still does not provide wheel, wing, full convex-hull or swept collision coverage.
- Minimap overlays now include start/finish, sector lines and DRS paths in addition to road boundaries, traffic and player position.
- Surface lookup now marks a road edge without a configured kerb as off-track immediately outside the road edge; the runoff label determines the material instead of an implicit extra 1.35 m legal asphalt strip.
- The line-crossing helper validates the crossing point's projected longitudinal neighbourhood to help disambiguate nearby track branches.
- A standalone `npm run test:track` script now runs the spatial and collision suites; `npm run test:physics` calls that script before the existing rigid-body, wheel/suspension, verification and aero tests.


---

## Stage 5 continuation — canonical pit lane, surface calibration hooks and obstacle geometry

**Updated:** 2026-12-01  
**Status:** Source implementation increment committed; runtime tests and browser verification remain outstanding.

### Pit lane

The canonical `TrackPitLaneGeometry` now has a separate segment grid and closest-segment query. A query within its authored cross-section returns:

- Pit-lane longitudinal distance and signed lateral offset.
- Pit surface material ID and material definition.
- Correct pit-lane ground elevation.
- A dedicated physical contact frame (`surfacePoint`) so wheel suspension normals do not accidentally reuse the nearest main-track frame.

The renderer builds a separate pit-lane ribbon from the same authored centreline, left/right widths, segment tangent, banking and 20 mm surface lift. This keeps the visible pit road aligned with the physical query representation. The powertrain now accepts the selected layout's `speedLimitKph` (falling back to the legacy track setting) instead of hardcoding 80 km/h.

DRS eligibility, DRS detection, sector crossings and start/finish crossings are suppressed while the chassis query is inside the separate pit-lane surface.

**Important limitation:** current source data has no actual entry/exit connector curves or pit-box coordinates. The `entryConnectorId`, `exitConnectorId` and `pitBoxIds` are references only. The separate road can be rendered and queried, but it is not yet a fully connected driveable pit route and does not yet support pit-box stops or a continuous main-track/pit-track progress mapping.

### Calibrated surface-property integration

The canonical surface definitions already distinguish calibrated from unvalidated coefficients. Only a material marked `reference-calibrated` can currently feed its dry friction cap and additional rolling-resistance coefficient into the Pacejka tyre evaluator. The cap is now authoritative even for very low/zero friction values; a legacy numerical minimum must not raise it.

Existing catalogue materials remain `unvalidated`, so their coefficients do not alter handling. This is intentional: no reference material data or calibration has been supplied for these procedural circuits. Local water depth, drainage simulation, thermal response and detailed painted/aggregate surface regions are still not implemented.

### Canonical obstacle collision and rendering

The immutable obstacle index compiles canonical obstacle segments into vertical oriented boxes, builds a static X/Z grid, tests vehicle-body proxy overlap using a 3D separating-axis test, and passes contacts to the rigid-body normal/friction impulse solver. The renderer draws authored obstacle boxes from the same endpoints, thickness and height. Layouts with no authored obstacles retain the labelled legacy wall proxy/strip.

The collision shape remains a simplified chassis OBB, not a complete vehicle convex hull. Wheel/wing contacts, deformable tyre/TECPRO response, swept continuous collision detection and robust multi-contact manifold solving remain outstanding.

### Regression additions

- Pit-lane geometry validation, surface classification, independent distance coordinate, ground height and dedicated contact-frame assertions were added to `trackSpatial.test.ts`.
- The Pacejka surface suite now checks calibrated material caps including low and zero friction, wet material caps and rolling resistance.
- These tests are wired through `npm run test:track` and `npm run test:physics`.

**Execution status:** the added tests have not been executed in this session. The Vercel check for the current branch head reports a build-rate-limit failure from the deployment provider; this is a provider-side deployment limit, not a passing build or a compiler diagnostic. Local typecheck, physics/graphics/audio tests, production build and browser driving remain unverified.


---

## Stage 5 continuation — pit-lane navigation and direction-aware map systems

**Updated:** 2026-12-01

- HUD minimap and circuit-selection preview now include the separate canonical pit-lane centreline. Their 2D bounds expand to include the pit lane, avoiding clipping when it lies outside the main road footprint.
- The HUD pit-limiter label displays the active layout's configured pit speed limit rather than a fixed 80 km/h label.
- Player and traffic heading vectors on the HUD minimap are projected from their simulation quaternions; positions remain sourced from actual physics snapshots.
- DRS minimap paths now follow their configured forward/reverse direction.
- Reverse and bidirectional line-crossing regression cases were added. Canonical DRS detection uses the explicit detection-line crossing direction; the zone direction remains responsible for interpreting the zone interval.
- DRS detection eligibility is cleared while the vehicle occupies the canonical pit-lane surface, preventing a detection pass from carrying through a pit traversal.

The separate pit lane still lacks actual entry/exit connector curve data, pit-box geometry, and a main-track-to-pit-track longitudinal progress mapping. The added map line is a projection of the pit-lane source centreline, not proof of a continuous driveable pit route.


### Source-topology diagnostics

The canonical validator now checks zero-length centreline segments and non-adjacent plan-view control-polygon crossings. Grade-separated crossings are allowed when their interpolated elevations differ by at least 1.2 m. Same-grade crossings in `custom-user`, open-geospatial, official-reference or verified source layouts are validation errors. Existing `manual-reconstruction` catalogue entries remain loadable but return explicit warnings: their control polygon is provisional and must not be described as a verified smooth road spline. The validator result includes both `errors` and `warnings` so authoring/import tools can display the distinction.

The skidpad's legacy DRS interval spans fraction 0 through 1. Canonical migration now represents this as a normalized seam interval with `coversEntireLap: true`, preserving its full-lap meaning without treating equal endpoints as an empty zone.


### Banking and camber frame integration

Canonical centreline camber now survives conversion into sampled runtime points. The shared parallel-transport frame applies the combined banking/camber cross-slope around the local tangent; road rendering, tyre-contact normals, surface elevation and track-local queries all consume that same frame. The independent pit-lane query frame and pit-lane mesh apply the same combined tilt. Road crown/compound cross-section profiles remain a separate unimplemented feature; this change does not claim surveyed cross-section accuracy.


## Stage 5 CI validation outcome

**Validated commit:** `dba89ec42a8dee9183d5a245fcce6228674f7548`  
**GitHub Actions run:** https://github.com/AarnavB/sector3/actions/runs/46584334422  
**Result:** `success` (2026-12-01)

The workflow completed all steps successfully:

- `npm ci`
- `npm run typecheck`
- `npm run test:physics` — including `test:track`, rigid-body, wheel/suspension, 240 Hz physics verification and aero regression tests
- `npm run test:graphics`
- `npm run test:audio`
- `npm run build`

The 240 Hz verification output also reported track sample integrity for all 29 circuit/test layouts. These are automated unit/integration checks, not proof of surveyed real-world geometry or live browser-driving fidelity.

**Not performed:** live browser driving through every circuit, kerb traversal in the rendered app, real barrier crash scenarios, pit-lane entry/exit driving, repeated browser track switching/disposal, and visual verification of HUD/map positions. This GitHub connector workflow does not provide a live browser session.

**Deployment status:** the separate Vercel status check reports `failure` with a `build-rate-limit` target. The GitHub Actions production build passed; no successful Vercel deployment is claimed. Dependency installation also reported one critical-severity npm audit finding; it was not investigated or remediated in this Stage 5 pass.

The implementation remains a partial Stage 5 migration. All 28 named real-world circuits remain provisional compact reconstructions; the skidpad is synthetic. Canonical obstacle records, connected pit connectors and pit boxes, per-region wet surface data, adaptive geometry sampling, full vehicle collision shapes/CCD, and browser verification remain incomplete.


## Stage 5 continuation — connected pit-route geometry

**Updated:** 2026-12-01

- Canonical pit lanes now require explicit, ordered entry and exit connector polylines. Each connector carries a main-track attachment fraction and signed lateral offset; its circuit endpoint is validated against that attachment.
- Connector continuity is validated: the entry connector must meet the first pit-lane point and the exit connector must start at the final pit-lane point. Connector IDs, point IDs, widths, surfaces and finite geometry are checked.
- The physics spatial index now indexes one ordered route (entry connector → pit lane → exit connector), including independent surface frames and the existing grid acceleration.
- Pit-route arc length maps monotonically between the declared main-track entry and exit distances. Physics query results expose route distance/progress and a continuous main-lap coordinate, which traffic-gap and session progress paths now consume.
- The rendered pit ribbon, HUD minimap and circuit-selection preview share the same concatenated route helper, so connector segments are no longer invisible gaps in the displayed route.
- A synthetic geometry regression fixture exercises entry, pit-lane and exit queries and asserts attachment/progress mapping. It is test geometry only; no circuit-specific pit coordinates have been invented.

Pit boxes and their service/occupancy interactions are still not authored or simulated. No current named circuit includes source-backed pit-lane connectors. Main-track boundary merging and actual venue-specific route data remain required before this can be described as a complete pit system.


## Pit-box geometry and occupancy

Canonical pit-lane geometry now carries explicit pit-box rectangles in addition to its entry/exit connectors. A box defines its normalised distance along the authored pit-lane centreline, signed lateral offset, length, width and heading offset. The ID mirror is validated against the definitions, and each rectangle must fit within the local asymmetric pit-road envelope.

The same centreline resolver produces the world-space box frame for both rendering and physics. The renderer draws the box outline, the HUD minimap marks authored boxes, and the spatial query reports a box ID only when the queried chassis reference point lies within the rectangle and its vertical tolerance. That ID is exposed in the physics snapshot and the HUD shows a PIT BOX state.

This is geometry and occupancy detection, not a complete pit-stop system. No named circuit currently has source-backed pit boxes; the connected synthetic regression fixture is the only authored box example. Tyre changes, refuelling, repairs, pit crew animation, pit strategy and service-time simulation are not implemented.


## Latest Stage 5 validation — 2026-12-01

**Verified branch head:** `cd593775d8ef348d0b5e339292316d30929b53ee`  
**GitHub Actions run:** [46640276998](https://github.com/AarnavB/sector3/actions/runs/46640276998) — success.  
**Vercel commit status:** success.

The workflow completed `npm ci`, `npm run typecheck`, `npm run test:physics` (including `npm run test:track`), `npm run test:graphics`, `npm run test:audio` and `npm run build` successfully on the verified branch head. The install log also reported one critical-severity dependency advisory; it was not remediated in this Stage 5 change.

This confirms static typing, the automated project regression suites and the production build. It does not confirm the real-world accuracy of provisional circuit geometry or replace browser driving validation.
