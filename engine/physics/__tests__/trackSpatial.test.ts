import type { CanonicalTrackLayout, TrackSamplePoint, TrackSpec } from '../../types';
import { createCanonicalTrackLayout } from '../../../data/trackBuilder';
import { TrackSpatialIndex, buildSampledTrack } from '../trackSpatial';
import { validateCanonicalTrackLayout } from '../trackGeometryValidation';

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error('ASSERTION FAILED: ' + message);
}

function near(actual: number, expected: number, tolerance: number, message: string): void {
  assert(Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance,
    message + ': expected ' + expected + ', received ' + actual);
}

const trackSpec: TrackSpec = {
  id: 'track-spatial-test',
  name: 'Track Spatial Test',
  country: 'Test',
  city: 'Test',
  category: 'test',
  lengthMeters: 400,
  lapsDefault: 1,
  defaultTimeOfDay: 'noon',
  floodlights: false,
  theme: 'proving_ground',
  sectorSplits: [0.33, 0.67],
  drsZones: [],
  pitLaneEntryFrac: 0.9,
  pitLaneExitFrac: 0.1,
  pitSpeedLimitKph: 80,
  lapRecordDisplay: 'N/A',
  nodes: [
    { x: 0, y: 0, z: 0, width: 12, bankingDeg: 0, kerbLeft: true, kerbRight: true, runoffLeft: 'grass', runoffRight: 'gravel' },
    { x: 0, y: 3, z: 100, width: 12, bankingDeg: 4, kerbLeft: true, kerbRight: false, runoffLeft: 'grass', runoffRight: 'gravel' },
    { x: 100, y: 5, z: 100, width: 14, bankingDeg: 2, kerbLeft: false, kerbRight: true, runoffLeft: 'grass', runoffRight: 'gravel' },
    { x: 100, y: 0, z: 0, width: 12, bankingDeg: 0, kerbLeft: true, kerbRight: true, runoffLeft: 'grass', runoffRight: 'gravel' },
  ],
};

function runTrackSpatialTests(): void {
  console.log('=== Sector3 track spatial query tests ===');
  const index = new TrackSpatialIndex(trackSpec);
  assert(index.samples.length >= 80, 'closed centreline should produce a valid sampled circuit');
  assert(index.totalLengthM > 300, '3D arc length should be finite and nontrivial');
  let renderedPolylineLength = 0;
  for (let i = 0; i < index.samples.length; i++) {
    const a = index.samples[i];
    const b = index.samples[(i + 1) % index.samples.length];
    renderedPolylineLength += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  }
  near(index.totalLengthM, renderedPolylineLength, 1e-6,
    'track progress length equals the rendered sampled-polyline length');

  // Frames must remain orthonormal and must not flip along the closed loop.
  for (let i = 0; i < index.samples.length; i++) {
    const p = index.samples[i];
    near(Math.hypot(p.tx, p.ty, p.tz), 1, 1e-6, 'track tangent is unit length');
    near(Math.hypot(p.nx, p.ny, p.nz), 1, 1e-6, 'track lateral is unit length');
    near(Math.hypot(p.ux, p.uy, p.uz), 1, 1e-6, 'track up is unit length');
    near(p.tx * p.nx + p.ty * p.ny + p.tz * p.nz, 0, 1e-5, 'tangent and lateral are orthogonal');
    near(p.tx * p.ux + p.ty * p.uy + p.tz * p.uz, 0, 1e-5, 'tangent and up are orthogonal');
    const next = index.samples[(i + 1) % index.samples.length];
    const frameDot = p.nx * next.nx + p.ny * next.ny + p.nz * next.nz;
    assert(frameDot > -0.25, 'parallel-transport frame must not flip between adjacent samples');
  }

  // Two separate pieces of centreline occupy the same X/Z coordinate at
  // different elevations. Supplying world Y must select the physically nearer
  // branch rather than whichever segment happened to be inserted first.
  const crossingSamples: TrackSamplePoint[] = [
    { s: 0, frac: 0, x: -10, y: 0, z: 0, tx: 1, ty: 0, tz: 0, nx: 0, ny: 0, nz: 1, ux: 0, uy: 1, uz: 0, width: 12, bankingRad: 0, curvature: 0, kerbLeft: false, kerbRight: false, runoffLeft: 'grass', runoffRight: 'grass', targetSpeedMps: 40 },
    { s: 20, frac: 0.142857, x: 10, y: 0, z: 0, tx: 1, ty: 0, tz: 0, nx: 0, ny: 0, nz: 1, ux: 0, uy: 1, uz: 0, width: 12, bankingRad: 0, curvature: 0, kerbLeft: false, kerbRight: false, runoffLeft: 'grass', runoffRight: 'grass', targetSpeedMps: 40 },
    { s: 40, frac: 0.285714, x: 10, y: 0, z: 20, tx: 0, ty: 0, tz: 1, nx: -1, ny: 0, nz: 0, ux: 0, uy: 1, uz: 0, width: 12, bankingRad: 0, curvature: 0, kerbLeft: false, kerbRight: false, runoffLeft: 'grass', runoffRight: 'grass', targetSpeedMps: 40 },
    { s: 60, frac: 0.428571, x: 10, y: 20, z: 0, tx: -1, ty: 0, tz: 0, nx: 0, ny: 0, nz: -1, ux: 0, uy: 1, uz: 0, width: 12, bankingRad: 0, curvature: 0, kerbLeft: false, kerbRight: false, runoffLeft: 'grass', runoffRight: 'grass', targetSpeedMps: 40 },
    { s: 80, frac: 0.571429, x: -10, y: 20, z: 0, tx: -1, ty: 0, tz: 0, nx: 0, ny: 0, nz: -1, ux: 0, uy: 1, uz: 0, width: 12, bankingRad: 0, curvature: 0, kerbLeft: false, kerbRight: false, runoffLeft: 'grass', runoffRight: 'grass', targetSpeedMps: 40 },
    { s: 100, frac: 0.714286, x: -10, y: 20, z: -20, tx: 0, ty: 0, tz: -1, nx: 1, ny: 0, nz: 0, ux: 0, uy: 1, uz: 0, width: 12, bankingRad: 0, curvature: 0, kerbLeft: false, kerbRight: false, runoffLeft: 'grass', runoffRight: 'grass', targetSpeedMps: 40 },
    { s: 120, frac: 0.857143, x: -10, y: 0, z: -20, tx: 0, ty: 0, tz: -1, nx: 1, ny: 0, nz: 0, ux: 0, uy: 1, uz: 0, width: 12, bankingRad: 0, curvature: 0, kerbLeft: false, kerbRight: false, runoffLeft: 'grass', runoffRight: 'grass', targetSpeedMps: 40 },
  ];
  const crossingIndex = new TrackSpatialIndex({ ...trackSpec, sampledPoints: crossingSamples });
  const lowerBranch = crossingIndex.query(0, 0, undefined, 0);
  const upperBranch = crossingIndex.query(0, 0, undefined, 20);
  near(lowerBranch.point.y, 0, 1e-6, '3D query selects the lower overpass branch');
  near(upperBranch.point.y, 20, 1e-6, '3D query selects the upper overpass branch');
  assert(lowerBranch.segmentIndex !== upperBranch.segmentIndex,
    'world elevation disambiguates coincident X/Z track branches');
  const elevatedLateral = crossingIndex.query(0, 0, undefined, 20);
  near(elevatedLateral.lateralOffsetM, 0, 1e-6,
    '3D lateral offset is measured in the complete track-normal frame');
  const elevatedOffset = crossingIndex.query(0, -2, undefined, 20);
  near(elevatedOffset.point.y, 20, 1e-6,
    'elevated lateral contact remains on the upper branch');
  near(elevatedOffset.lateralOffsetM, 2, 1e-6,
    'elevated lateral offset preserves the signed right-side distance');

  const canonicalSpec: TrackSpec = {
    ...trackSpec,
    geometryProvenance: {
      method: 'manual-reconstruction',
      confidence: 'provisional',
      sourceName: 'Track spatial regression fixture',
      notes: 'Synthetic regression fixture only.',
    },
  };
  canonicalSpec.canonicalLayout = createCanonicalTrackLayout(canonicalSpec);
  const camberedLayout: CanonicalTrackLayout = {
    ...canonicalSpec.canonicalLayout!,
    centreline: canonicalSpec.canonicalLayout!.centreline.map((point) => ({
      ...point,
      y: 0,
      bankingRad: 0,
      camberRad: 0.12,
    })),
  };
  const camberedSamples = buildSampledTrack({
    ...canonicalSpec,
    canonicalLayout: camberedLayout,
    sampledPoints: undefined,
  });
  const camberedPoint = camberedSamples[10];
  near(camberedPoint.camberRad ?? 0, 0.12, 1e-6,
    'canonical road camber survives source-to-runtime sampling');
  assert(Math.abs(camberedPoint.ny) > 0.08,
    'camber is applied to the shared transported surface frame');
  near(Math.hypot(camberedPoint.nx, camberedPoint.ny, camberedPoint.nz), 1, 1e-6,
    'cambered road lateral frame remains unit length');
  const fullLapDrsSpec: TrackSpec = {
    ...canonicalSpec,
    drsZones: [{ id: 'FULL_LAP_TEST', detectionStartFrac: 0, zoneStartFrac: 0, zoneEndFrac: 1 }],
  };
  const fullLapCanonical = createCanonicalTrackLayout(fullLapDrsSpec);
  assert(fullLapCanonical.drsZones[0].coversEntireLap === true,
    'legacy 0-to-1 DRS intervals preserve their full-lap meaning');
  near(fullLapCanonical.drsZones[0].zoneEndFraction, 0, 0,
    'full-lap DRS end is normalized to the closed-loop seam');
  assert(validateCanonicalTrackLayout(fullLapCanonical).valid,
    'explicit full-lap DRS zone passes canonical validation');
  const invalidEmptyDrs = {
    ...fullLapCanonical,
    drsZones: [{
      ...fullLapCanonical.drsZones[0],
      coversEntireLap: false,
    }],
  };
  assert(!validateCanonicalTrackLayout(invalidEmptyDrs).valid,
    'equal DRS endpoints without full-lap intent are rejected');

  const validCanonical = validateCanonicalTrackLayout(canonicalSpec.canonicalLayout);
  assert(validCanonical.valid, 'generated canonical source passes structural validation');
  const invalidCanonical = {
    ...canonicalSpec.canonicalLayout,
    centreline: canonicalSpec.canonicalLayout.centreline.map((point, index) =>
      index === 0 ? { ...point, leftWidthM: -1 } : point
    ),
  };
  const invalidValidation = validateCanonicalTrackLayout(invalidCanonical);
  assert(!invalidValidation.valid && invalidValidation.errors.some((error) => error.includes('widths must be positive')),
    'malformed road widths fail canonical source validation with an actionable message');

  const bowTieLayout = {
    ...canonicalSpec.canonicalLayout,
    centreline: canonicalSpec.canonicalLayout.centreline.map((point, index) => ({
      ...point,
      x: [0, 10, 0, 10][index],
      y: 0,
      z: [0, 10, 10, 0][index],
    })),
  };
  const bowTieValidation = validateCanonicalTrackLayout(bowTieLayout);
  assert(bowTieValidation.valid && bowTieValidation.warnings.some((warning) => warning.includes('same-grade plan-view intersection')),
    'provisional reconstructed control polygon intersections are surfaced as warnings');
  const customBowTie = {
    ...bowTieLayout,
    provenance: {
      ...bowTieLayout.provenance,
      method: 'custom-user' as const,
      confidence: 'provisional' as const,
      sourceName: 'User-authored bow-tie regression fixture',
    },
  };
  const customBowTieValidation = validateCanonicalTrackLayout(customBowTie);
  assert(!customBowTieValidation.valid && customBowTieValidation.errors.some((error) => error.includes('same-grade plan-view intersection')),
    'user-authored same-grade self-intersections fail canonical layout validation');
  const canonicalIndex = new TrackSpatialIndex(canonicalSpec);
  assert(canonicalIndex.samples.every((p) => p.roadSurfaceId === 'asphalt-default'),
    'runtime samples retain stable surface IDs from the canonical layout');
  const canonicalRoadQuery = canonicalIndex.query(
    canonicalIndex.samples[5].x,
    canonicalIndex.samples[5].z,
    5
  );
  assert(canonicalRoadQuery.surfaceMaterialId === 'asphalt-default',
    'spatial query resolves the surface ID from canonical layout data');
  assert(canonicalRoadQuery.surfaceMaterial?.calibrationStatus === 'unvalidated',
    'uncalibrated surface coefficients are explicitly identified, not applied as verified data');

  const pitLaneLayout: CanonicalTrackLayout = {
    ...canonicalSpec.canonicalLayout!,
    pitLane: {
      id: 'test-pit-lane',
      centreline: [
        {
          id: 'test-pit-0', x: -20, y: 0, z: 40,
          leftWidthM: 5, rightWidthM: 5, bankingRad: 0, camberRad: 0.08,
          roadSurfaceId: 'asphalt-default',
          runoffLeftSurfaceId: 'grass-default',
          runoffRightSurfaceId: 'grass-default',
        },
        {
          id: 'test-pit-1', x: -10, y: 0, z: 40,
          leftWidthM: 5, rightWidthM: 5, bankingRad: 0, camberRad: 0.08,
          roadSurfaceId: 'asphalt-default',
          runoffLeftSurfaceId: 'grass-default',
          runoffRightSurfaceId: 'grass-default',
        },
      ],
      leftWidthM: 5,
      rightWidthM: 5,
      entryConnectorId: 'test-pit-entry',
      exitConnectorId: 'test-pit-exit',
      entryConnector: {
        id: 'test-pit-entry',
        kind: 'entry',
        mainTrackDistanceFraction: 0.125,
        mainTrackLateralOffsetM: 8,
        centreline: [
          {
            id: 'test-entry-0', x: -8, y: 1.5, z: 50,
            leftWidthM: 3.5, rightWidthM: 3.5, bankingRad: 0, camberRad: 0,
            roadSurfaceId: 'asphalt-default',
            runoffLeftSurfaceId: 'grass-default', runoffRightSurfaceId: 'grass-default',
          },
          {
            id: 'test-entry-1', x: -14, y: 0.75, z: 45,
            leftWidthM: 3.5, rightWidthM: 3.5, bankingRad: 0, camberRad: 0,
            roadSurfaceId: 'asphalt-default',
            runoffLeftSurfaceId: 'grass-default', runoffRightSurfaceId: 'grass-default',
          },
          {
            id: 'test-entry-2', x: -20, y: 0, z: 40,
            leftWidthM: 5, rightWidthM: 5, bankingRad: 0, camberRad: 0,
            roadSurfaceId: 'asphalt-default',
            runoffLeftSurfaceId: 'grass-default', runoffRightSurfaceId: 'grass-default',
          },
        ],
      },
      exitConnector: {
        id: 'test-pit-exit',
        kind: 'exit',
        mainTrackDistanceFraction: 0.375,
        mainTrackLateralOffsetM: 8,
        centreline: [
          {
            id: 'test-exit-0', x: -10, y: 0, z: 40,
            leftWidthM: 5, rightWidthM: 5, bankingRad: 0, camberRad: 0,
            roadSurfaceId: 'asphalt-default',
            runoffLeftSurfaceId: 'grass-default', runoffRightSurfaceId: 'grass-default',
          },
          {
            id: 'test-exit-1', x: -15, y: 2, z: 65,
            leftWidthM: 3.5, rightWidthM: 3.5, bankingRad: 0, camberRad: 0,
            roadSurfaceId: 'asphalt-default',
            runoffLeftSurfaceId: 'grass-default', runoffRightSurfaceId: 'grass-default',
          },
          {
            id: 'test-exit-2', x: 50, y: 4, z: 108,
            leftWidthM: 3.5, rightWidthM: 3.5, bankingRad: 0, camberRad: 0,
            roadSurfaceId: 'asphalt-default',
            runoffLeftSurfaceId: 'grass-default', runoffRightSurfaceId: 'grass-default',
          },
        ],
      },
      pitBoxIds: ['test-pit-box-01'],
      pitBoxes: [{
        id: 'test-pit-box-01',
        distanceFraction: 0.5,
        lateralOffsetM: 0,
        lengthM: 6,
        widthM: 4,
        headingOffsetRad: 0,
      }],
      speedLimitKph: 80,
    },
  };
  const pitValidation = validateCanonicalTrackLayout(pitLaneLayout);
  assert(pitValidation.valid, 'connected pit-lane route passes canonical validation');
  const brokenPitLane = {
    ...pitLaneLayout,
    pitLane: {
      ...pitLaneLayout.pitLane!,
      entryConnector: {
        ...pitLaneLayout.pitLane!.entryConnector,
        centreline: pitLaneLayout.pitLane!.entryConnector.centreline.map((point, index) =>
          index === 2 ? { ...point, x: point.x - 2 } : point
        ),
      },
    },
  };
  const brokenPitValidation = validateCanonicalTrackLayout(brokenPitLane);
  assert(!brokenPitValidation.valid &&
    brokenPitValidation.errors.some((error) => error.includes('must join the first pit-lane point')),
    'disconnected pit entry geometry is rejected by canonical validation');
  const pitSpec: TrackSpec = { ...canonicalSpec, canonicalLayout: pitLaneLayout };
  const pitIndex = new TrackSpatialIndex(pitSpec);
  const entryQuery = pitIndex.query(-14, 45, undefined, 0.75);
  assert(entryQuery.inPitLane && !entryQuery.offTrack,
    'entry connector is a driveable canonical pit surface');
  const pitQuery = pitIndex.query(-15, 40, undefined, 0);
  assert(pitQuery.inPitLane && !pitQuery.offTrack,
    'canonical pit-lane geometry classifies its road independently of main-track lateral offsets');
  assert(pitQuery.pitBoxId === 'test-pit-box-01',
    'pit-lane spatial query reports occupancy in the authored pit-box rectangle');
  const outsideBox = pitIndex.query(-19, 40, undefined, 0);
  assert(outsideBox.inPitLane && outsideBox.pitBoxId === undefined,
    'pit-box occupancy is bounded by the authored rectangle rather than the whole pit lane');
  assert((pitQuery.pitLaneDistanceAlongM ?? -1) > 15,
    'pit-route distance includes the approach connector before the pit-lane centreline');
  assert((pitQuery.pitLaneProgressFraction ?? 0) > 0 && (pitQuery.pitLaneProgressFraction ?? 1) < 1,
    'pit route exposes normalised entry-to-exit progress');
  assert(pitQuery.distanceAlongTrackM > pitIndex.totalLengthM * 0.125 &&
    pitQuery.distanceAlongTrackM < pitIndex.totalLengthM * 0.375,
    'pit-lane route maps its physical progress between its main-track entry and exit anchors');
  const exitQuery = pitIndex.query(17.5, 86.5, undefined, 3);
  assert(exitQuery.inPitLane,
    'exit connector is indexed as part of the driveable pit route');
  assert(exitQuery.distanceAlongTrackM > pitQuery.distanceAlongTrackM,
    'mapped main-track distance advances monotonically through pit entry, lane and exit');
  near(pitQuery.groundY, 0.02, 1e-6,
    'pit-lane contact height matches its rendered 20 mm lift');
  assert(pitQuery.surfacePoint !== undefined,
    'separate pit-lane query exposes its own physical contact frame');
  near(pitQuery.surfacePoint!.frac,
    pitQuery.distanceAlongTrackM / pitIndex.totalLengthM,
    1e-9,
    'pit-lane contact frame carries the mapped main-track progress coordinate');
  near(pitQuery.surfacePoint!.tx, 1, 1e-6,
    'pit-lane contact tangent comes from the pit-lane centreline');
  near(pitQuery.surfacePoint!.ux, 0, 1e-6,
    'pit-lane normal remains orthogonal to its longitudinal world-X axis');
  near(pitQuery.surfacePoint!.uz, -Math.sin(0.08), 1e-6,
    'pit-lane camber tilts its independent contact normal along the track lateral axis');
  near(pitQuery.surfacePoint!.uy, Math.cos(0.08), 1e-6,
    'pit-lane contact normal includes its authored camber angle');
  assert(pitQuery.surfaceMaterialId === 'asphalt-default',
    'pit-lane contact resolves the authored pit road surface material');
  const outsidePit = pitIndex.query(700, 700);
  assert(!outsidePit.inPitLane && outsidePit.pitLaneDistanceAlongM === undefined,
    'positions outside the pit-lane spatial index do not inherit pit-lane state');

  // Left/right widths are not forced back into a symmetric road strip.
  const asymmetricSamples = index.samples.map((point) => ({
    ...point,
    leftWidthM: 4,
    rightWidthM: 8,
  }));
  const asymmetricIndex = new TrackSpatialIndex({
    ...trackSpec,
    sampledPoints: asymmetricSamples,
  });
  const asymmetricPoint = asymmetricSamples.find((point) => !point.kerbLeft);
  assert(asymmetricPoint !== undefined, 'asymmetric fixture includes a left edge without kerb');
  const asymmetricHint = asymmetricSamples.indexOf(asymmetricPoint!);
  const withinWideRightEdge = asymmetricIndex.query(
    asymmetricPoint!.x + asymmetricPoint!.nx * 7,
    asymmetricPoint!.z + asymmetricPoint!.nz * 7,
    asymmetricHint
  );
  assert(!withinWideRightEdge.offTrack && withinWideRightEdge.surface === 'asphalt',
    'right-side asymmetric width extends the road to its authored 8m edge');
  const outsideNarrowLeftEdge = asymmetricIndex.query(
    asymmetricPoint!.x - asymmetricPoint!.nx * 5,
    asymmetricPoint!.z - asymmetricPoint!.nz * 5,
    asymmetricHint
  );
  assert(outsideNarrowLeftEdge.offTrack,
    'left-side asymmetric width keeps the narrower 4m edge authoritative');

  const sampleIndex = Math.floor(index.samples.length * 0.17);
  const sample = index.samples[sampleIndex];
  const query = index.query(sample.x + sample.nx * 2.0, sample.z + sample.nz * 2.0, sampleIndex);
  near(query.lateralOffsetM, 2.0, 0.18, 'continuous closest-segment projection preserves signed lateral offset');
  assert(query.segmentIndex >= 0 && query.segmentIndex < index.samples.length, 'query returns a valid segment');
  assert(Number.isFinite(query.distanceAlongTrackM), 'query returns finite longitudinal distance');
  assert(query.distanceAlongTrackM >= 0 && query.distanceAlongTrackM < index.totalLengthM, 'track coordinate wraps into the lap interval');

  const unhinted = index.closestCentreline(
    sample.x + sample.nx * 2.0,
    sample.z + sample.nz * 2.0
  );
  near(unhinted.lateralOffsetM, query.lateralOffsetM, 1e-5, 'hinted and indexed queries agree');

  const centre = index.positionAtS(query.distanceAlongTrackM);
  near(centre.x, query.point.x, 0.02, 'positionAtS X agrees with query projection');
  near(centre.z, query.point.z, 0.02, 'positionAtS Z agrees with query projection');

  const wrappedA = index.positionAtS(27.5);
  const wrappedB = index.positionAtS(27.5 + index.totalLengthM * 3);
  near(wrappedA.x, wrappedB.x, 1e-7, 'positionAtS wraps multi-lap distances (X)');
  near(wrappedA.z, wrappedB.z, 1e-7, 'positionAtS wraps multi-lap distances (Z)');

  const roadQuery = index.query(sample.x, sample.z, sampleIndex);
  near(roadQuery.groundY, roadQuery.point.y + 0.02, 0.03,
    'physical road contact height includes the rendered 20 mm road lift');

  const kerbSample = index.samples.find((p) => p.kerbRight);
  assert(kerbSample !== undefined, 'fixture contains a right-side kerb');
  const kerbT = 0.5;
  const kerbOffset = kerbSample!.width * 0.5 + 1.35 * kerbT;
  const kerbQuery = index.query(
    kerbSample!.x + kerbSample!.nx * kerbOffset,
    kerbSample!.z + kerbSample!.nz * kerbOffset
  );
  const expectedKerbY =
    kerbQuery.point.y +
    kerbQuery.point.ny * kerbQuery.point.width * 0.5 +
    0.035;
  near(kerbQuery.groundY, expectedKerbY, 0.08,
    'kerb contact height follows the renderer 25-to-45 mm profile');


  assert(!roadQuery.offTrack, 'centreline query remains on road');
  assert(roadQuery.surface === 'asphalt', 'centreline query resolves asphalt');

  const noKerbSample = index.samples.find((p) => !p.kerbRight);
  assert(noKerbSample !== undefined, 'fixture contains a road edge without a kerb');
  const outsideUnkerbedEdge = index.query(
    noKerbSample!.x + noKerbSample!.nx * (noKerbSample!.width * 0.5 + 0.5),
    noKerbSample!.z + noKerbSample!.nz * (noKerbSample!.width * 0.5 + 0.5)
  );
  assert(outsideUnkerbedEdge.offTrack, 'an unkerbed road edge is not silently treated as legal asphalt');
  assert(outsideUnkerbedEdge.surface === 'gravel', 'un-contained right edge resolves its configured gravel runoff');

  const runoffDistance = sample.width * 0.5 + 4;
  const runoffQuery = index.query(
    sample.x + sample.nx * runoffDistance,
    sample.z + sample.nz * runoffDistance,
    sampleIndex
  );
  assert(runoffQuery.offTrack, 'query beyond road and kerb envelope is off-track');
  assert(runoffQuery.surface === 'grass' || runoffQuery.surface === 'gravel',
    'off-track surface resolves the side-specific runoff material');

  // Directed geometric line crossing is sub-step interpolated and rejects reverse/off-road passes.
  const sectorS = index.totalLengthM * 0.25;
  const sectorPoint = index.positionAtS(sectorS);
  const tangentLength = Math.hypot(sectorPoint.tx, sectorPoint.tz);
  const tangentX = sectorPoint.tx / tangentLength;
  const tangentZ = sectorPoint.tz / tangentLength;
  const crossing = index.crossedForwardLine(
    sectorPoint.x - tangentX * 5,
    sectorPoint.z - tangentZ * 5,
    sectorPoint.x + tangentX * 5,
    sectorPoint.z + tangentZ * 5,
    sectorS
  );
  assert(crossing !== null, 'forward pass through a sector line is detected');
  near(crossing!.stepFraction, 0.5, 1e-5, 'crossing time is interpolated within the physics step');
  assert(index.crossedForwardLine(
    sectorPoint.x + tangentX * 5,
    sectorPoint.z + tangentZ * 5,
    sectorPoint.x - tangentX * 5,
    sectorPoint.z - tangentZ * 5,
    sectorS
  ) === null, 'reverse pass through a sector line is rejected');
  const reverseCrossing = index.crossedLine(
    sectorPoint.x + tangentX * 5,
    sectorPoint.z + tangentZ * 5,
    sectorPoint.x - tangentX * 5,
    sectorPoint.z - tangentZ * 5,
    sectorS,
    'reverse'
  );
  assert(reverseCrossing !== null, 'configured reverse-direction line crossing is detected');
  const bidirectionalCrossing = index.crossedLine(
    sectorPoint.x + tangentX * 5,
    sectorPoint.z + tangentZ * 5,
    sectorPoint.x - tangentX * 5,
    sectorPoint.z - tangentZ * 5,
    sectorS,
    'both'
  );
  assert(bidirectionalCrossing !== null, 'bidirectional line accepts a reverse crossing');
  assert(index.crossedLine(
    sectorPoint.x - tangentX * 5,
    sectorPoint.z - tangentZ * 5,
    sectorPoint.x + tangentX * 5,
    sectorPoint.z + tangentZ * 5,
    sectorS,
    'reverse'
  ) === null, 'reverse-only line rejects a forward crossing');

  const startLinePoint = index.positionAtS(0);
  const startTangentLength = Math.hypot(startLinePoint.tx, startLinePoint.tz);
  const startTangentX = startLinePoint.tx / startTangentLength;
  const startTangentZ = startLinePoint.tz / startTangentLength;
  const finishCrossing = index.crossedForwardLine(
    startLinePoint.x - startTangentX * 3,
    startLinePoint.z - startTangentZ * 3,
    startLinePoint.x + startTangentX * 3,
    startLinePoint.z + startTangentZ * 3,
    0
  );
  assert(finishCrossing !== null, 'start/finish line at the closed-loop seam is detected');
  assert(index.crossedForwardLine(
    startLinePoint.x + startTangentX * 3,
    startLinePoint.z + startTangentZ * 3,
    startLinePoint.x + startTangentX * 6,
    startLinePoint.z + startTangentZ * 6,
    0
  ) === null, 'remaining beyond the line does not create a duplicate crossing');

  const outsideOffset = sectorPoint.width * 0.5 + 3;
  assert(index.crossedForwardLine(
    sectorPoint.x - tangentX * 5 + sectorPoint.nx * outsideOffset,
    sectorPoint.z - tangentZ * 5 + sectorPoint.nz * outsideOffset,
    sectorPoint.x + tangentX * 5 + sectorPoint.nx * outsideOffset,
    sectorPoint.z + tangentZ * 5 + sectorPoint.nz * outsideOffset,
    sectorS
  ) === null, 'line crossing outside the road width is rejected');

  const farQuery = index.query(10000, -10000);
  assert(Number.isFinite(farQuery.lateralOffsetM), 'far-off-track query returns a finite result');
  assert(Number.isFinite(farQuery.groundY), 'far-off-track query returns a finite ground height');

  console.log('✓ closest-segment projection, signed offset, arc-length sampling, grid fallback and runoff classification');
  console.log('=== Track spatial tests PASSED ===');
}

runTrackSpatialTests();
