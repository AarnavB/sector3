import { TrackSpec } from '../engine/types';
import { buildSampledTrack } from '../engine/physics/trackSpatial';
import { compileCircuit } from './trackBuilder';
import { MODERN_CIRCUIT_BLUEPRINTS } from './tracksModern';
import { CLASSIC_CIRCUIT_BLUEPRINTS } from './tracksClassic';
import { createCanonicalTrackLayout } from './trackBuilder';

const SKIDPAD_SPEC: TrackSpec = {
  id: 'skidpad',
  name: 'Vehicle Dynamics Skidpad & Proving Ground',
  country: 'Test Facility',
  city: 'Dynamics Lab',
  category: 'test',
  lengthMeters: 1200,
  lapsDefault: 99,
  defaultTimeOfDay: 'noon',
  floodlights: false,
  theme: 'proving_ground',
  sectorSplits: [0.33, 0.67],
  drsZones: [{ id: 'TEST_DRS', detectionStartFrac: 0, zoneStartFrac: 0, zoneEndFrac: 1 }],
  pitLaneEntryFrac: 0.99,
  pitLaneExitFrac: 0.01,
  pitSpeedLimitKph: 80,
  lapRecordDisplay: 'N/A (Skidpad)',
  geometryProvenance: {
    method: 'synthetic-test',
    confidence: 'synthetic',
    sourceName: 'Sector3 dynamics proving-ground fixture',
    notes: 'Synthetic rectangular test surface used by the skidpad mode. It is not a surveyed circuit or a geometrically accurate skidpad layout.',
  },
  nodes: [
    { x: 0, y: 0, z: 0, width: 400, bankingDeg: 0, kerbLeft: false, kerbRight: false, runoffLeft: 'tarmac', runoffRight: 'tarmac' },
    { x: 0, y: 0, z: 200, width: 400, bankingDeg: 0, kerbLeft: false, kerbRight: false, runoffLeft: 'tarmac', runoffRight: 'tarmac' },
    { x: 200, y: 0, z: 200, width: 400, bankingDeg: 0, kerbLeft: false, kerbRight: false, runoffLeft: 'tarmac', runoffRight: 'tarmac' },
    { x: 200, y: 0, z: 0, width: 400, bankingDeg: 0, kerbLeft: false, kerbRight: false, runoffLeft: 'tarmac', runoffRight: 'tarmac' },
  ],
};

SKIDPAD_SPEC.canonicalLayout = createCanonicalTrackLayout(SKIDPAD_SPEC);

function buildAllTracks(): Record<string, TrackSpec> {
  const map: Record<string, TrackSpec> = {};
  for (const bp of [...MODERN_CIRCUIT_BLUEPRINTS, ...CLASSIC_CIRCUIT_BLUEPRINTS]) {
    const spec = compileCircuit(bp);
    spec.sampledPoints = buildSampledTrack(spec, 3.0);
    map[spec.id] = spec;
  }
  SKIDPAD_SPEC.sampledPoints = buildSampledTrack(SKIDPAD_SPEC, 5.0);
  map[SKIDPAD_SPEC.id] = SKIDPAD_SPEC;
  return map;
}

export const TRACK_SPECS: Record<string, TrackSpec> = buildAllTracks();

export const TRACK_LIST: TrackSpec[] = Object.values(TRACK_SPECS);
export const MODERN_TRACKS: TrackSpec[] = TRACK_LIST.filter((t) => t.category === 'modern');
export const CLASSIC_TRACKS: TrackSpec[] = TRACK_LIST.filter((t) => t.category === 'classic');
