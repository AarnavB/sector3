import { TrackSpec } from '../../types';
import { TrackSpatialIndex } from '../trackSpatial';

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
  assert(!roadQuery.offTrack, 'centreline query remains on road');
  assert(roadQuery.surface === 'asphalt', 'centreline query resolves asphalt');

  const runoffDistance = sample.width * 0.5 + 4;
  const runoffQuery = index.query(
    sample.x + sample.nx * runoffDistance,
    sample.z + sample.nz * runoffDistance,
    sampleIndex
  );
  assert(runoffQuery.offTrack, 'query beyond road and kerb envelope is off-track');
  assert(runoffQuery.surface === 'grass' || runoffQuery.surface === 'gravel',
    'off-track surface resolves the side-specific runoff material');

  const farQuery = index.query(10000, -10000);
  assert(Number.isFinite(farQuery.lateralOffsetM), 'far-off-track query returns a finite result');
  assert(Number.isFinite(farQuery.groundY), 'far-off-track query returns a finite ground height');

  console.log('✓ closest-segment projection, signed offset, arc-length sampling, grid fallback and runoff classification');
  console.log('=== Track spatial tests PASSED ===');
}

runTrackSpatialTests();
