import { CanonicalTrackLayout, DrsZoneDef, TimeOfDay, TrackNode, TrackSpec, TrackVenueTheme } from '../engine/types';

export interface TrackSegmentDef {
  kind: 'straight' | 'turn';
  length: number; // meters (for straight) or arc meters / radius+angle
  angleDeg?: number; // + = left, - = right (for turn)
  radius?: number; // meters (for turn; if omitted, computed from length & angleDeg)
  elevDelta?: number; // meters change over this segment
  bankingDeg?: number; // target banking at peak of corner
  width?: number;
  kerbLeft?: boolean;
  kerbRight?: boolean;
  runoff?: 'grass' | 'gravel' | 'tarmac';
}

export interface CompactCircuitBlueprint {
  id: string;
  name: string;
  country: string;
  city: string;
  category: 'modern' | 'classic' | 'test';
  calendarRound?: number;
  /** Published reference lap length used to scale a provisional plan-view blueprint; not proof of geometric accuracy. */
  officialLengthM: number;
  lapsDefault: number;
  defaultTimeOfDay: TimeOfDay;
  floodlights: boolean;
  theme: TrackVenueTheme;
  sectorSplits: [number, number];
  drsZones: DrsZoneDef[];
  lapRecordDisplay: string;
  defaultWidth?: number;
  defaultRunoff?: 'grass' | 'gravel' | 'tarmac';
  segments: TrackSegmentDef[];
}

/**
 * Creates an explicit layout-scoped source record from legacy compiled nodes.
 * This adapter preserves the current authored information and labels derived
 * or absent features honestly; it does not manufacture barrier, pit-lane or
 * grid geometry that the blueprint never contained.
 */
export function createCanonicalTrackLayout(
  spec: TrackSpec,
  layoutId = spec.id
): CanonicalTrackLayout {
  const provenance = spec.geometryProvenance ?? {
    method: 'custom-user' as const,
    confidence: 'provisional' as const,
    sourceName: 'Legacy TrackSpec node list',
    notes: 'Legacy node data was adapted into the canonical schema; feature provenance has not been independently verified.',
  };
  const surfaceMaterials: CanonicalTrackLayout['surfaceMaterials'] = [
    { id: 'asphalt-default', type: 'asphalt', calibrationStatus: 'unvalidated', notes: 'Legacy asphalt surface category; local friction, wetness, roughness and thermal coefficients are not calibrated.' },
    { id: 'kerb-default', type: 'kerb', calibrationStatus: 'unvalidated', notes: 'Legacy kerb surface category; profile height follows the existing procedural renderer.' },
    { id: 'grass-default', type: 'grass', calibrationStatus: 'unvalidated', notes: 'Legacy grass category; physical material coefficients are not calibrated.' },
    { id: 'gravel-default', type: 'gravel', calibrationStatus: 'unvalidated', notes: 'Legacy gravel category; physical material coefficients are not calibrated.' },
    { id: 'pit-default', type: 'pit', calibrationStatus: 'unvalidated', notes: 'Legacy pit surface category; no independent pit-lane surface geometry is currently authored.' },
  ];
  const centreline = spec.nodes.map((node, index) => ({
    id: layoutId + ':centreline:' + String(index).padStart(4, '0'),
    x: node.x,
    y: node.y,
    z: node.z,
    leftWidthM: node.width * 0.5,
    rightWidthM: node.width * 0.5,
    bankingRad: (node.bankingDeg * Math.PI) / 180,
    camberRad: ((node.camberDeg ?? 0) * Math.PI) / 180,
    roadSurfaceId: 'asphalt-default',
    kerbLeftProfileId: node.kerbLeft ? 'legacy-raised-kerb' : undefined,
    kerbRightProfileId: node.kerbRight ? 'legacy-raised-kerb' : undefined,
    runoffLeftSurfaceId:
      node.runoffLeft === 'gravel' ? 'gravel-default' :
      node.runoffLeft === 'grass' ? 'grass-default' : 'asphalt-default',
    runoffRightSurfaceId:
      node.runoffRight === 'gravel' ? 'gravel-default' :
      node.runoffRight === 'grass' ? 'grass-default' : 'asphalt-default',
    speedHintKph: node.speedHintKph,
  }));

  const canonical: CanonicalTrackLayout = {
    schemaVersion: 1,
    layoutId,
    revision: 1,
    units: 'metres-radians-seconds',
    coordinateSystem: 'right-handed-world-y-up',
    provenance,
    centreline,
    surfaceMaterials,
    kerbProfiles: [{
      id: 'legacy-raised-kerb',
      shape: 'raised-linear',
      widthM: 1.35,
      innerHeightM: 0.025,
      outerHeightM: 0.045,
      surfaceId: 'kerb-default',
      calibrationStatus: 'unvalidated',
      notes: 'Migrated from the existing procedural kerb mesh: 1.35 m width and 25–45 mm profile. Not verified against a circuit survey.',
    }],
    boundaries: [
      { id: layoutId + ':left-white-line', side: 'left', kind: 'white-line', source: 'road-cross-section', notes: 'Derived from the left road cross-section edge; not an independent survey line.' },
      { id: layoutId + ':right-white-line', side: 'right', kind: 'white-line', source: 'road-cross-section', notes: 'Derived from the right road cross-section edge; not an independent survey line.' },
    ],
    obstacles: [],
    pitLane: null,
    startFinish: {
      id: layoutId + ':start-finish',
      kind: 'start-finish',
      distanceFraction: 0,
      crossingDirection: 'forward',
    },
    sectors: spec.sectorSplits.map((distanceFraction, index) => ({
      id: layoutId + ':sector-' + String(index + 1),
      kind: 'sector' as const,
      distanceFraction,
      crossingDirection: 'forward' as const,
    })),
    drsZones: spec.drsZones.map((zone) => ({
      id: zone.id,
      detection: {
        id: zone.id + ':detection',
        kind: 'drs-detection',
        distanceFraction: zone.detectionStartFrac,
        crossingDirection: 'forward',
      },
      zoneStartFraction: ((zone.zoneStartFrac % 1) + 1) % 1,
      zoneEndFraction: ((zone.zoneEndFrac % 1) + 1) % 1,
      coversEntireLap: Math.abs(zone.zoneEndFrac - zone.zoneStartFrac) >= 1 - 1e-9,
      direction: 'forward',
    })),
    // No surveyed grid, pit-lane centreline or physical obstacle records are
    // present in the legacy blueprints. Keep these collections explicitly empty.
    gridSlots: [],
  };
  return canonical;
}

/**
 * Compiles a hand-authored compact sequence of straights and turns into a
 * provisional Catmull-Rom circuit reconstruction. Position closure and
 * plan-view scaling do not make the result a surveyed or FIA-verified layout.
 */
export function compileCircuit(bp: CompactCircuitBlueprint): TrackSpec {
  const baseWidth = bp.defaultWidth ?? 13.5;
  const baseRunoff = bp.defaultRunoff ?? 'grass';

  // Generate raw polyline waypoints from heading + curvature steps
  interface RawPt {
    x: number;
    y: number;
    z: number;
    width: number;
    bankingDeg: number;
    kerbLeft: boolean;
    kerbRight: boolean;
    runoffLeft: 'grass' | 'gravel' | 'tarmac';
    runoffRight: 'grass' | 'gravel' | 'tarmac';
  }

  const pts: RawPt[] = [];
  let x = 0;
  let y = 0;
  let z = 0;
  let heading = 0; // 0 = +Z, + = toward +X (left)

  for (const seg of bp.segments) {
    const w = seg.width ?? baseWidth;
    const ro = seg.runoff ?? baseRunoff;
    const elev = seg.elevDelta ?? 0;

    if (seg.kind === 'straight') {
      const steps = Math.max(2, Math.round(seg.length / 75));
      const ds = seg.length / steps;
      const dy = elev / steps;
      for (let i = 0; i < steps; i++) {
        pts.push({
          x,
          y,
          z,
          width: w,
          bankingDeg: 0,
          kerbLeft: seg.kerbLeft ?? false,
          kerbRight: seg.kerbRight ?? false,
          runoffLeft: ro,
          runoffRight: ro,
        });
        x += Math.sin(heading) * ds;
        z += Math.cos(heading) * ds;
        y += dy;
      }
    } else {
      const angleDeg = seg.angleDeg ?? 90;
      const angleRad = (angleDeg * Math.PI) / 180;
      const arcLen =
        seg.length > 0
          ? seg.length
          : Math.abs(angleRad) * (seg.radius ?? 55);
      const steps = Math.max(2, Math.round(Math.abs(angleDeg) / 22));
      const dTheta = angleRad / steps;
      const ds = arcLen / steps;
      const dy = elev / steps;
      const isLeft = angleDeg > 0;
      const bank = seg.bankingDeg ?? 0;

      for (let i = 0; i < steps; i++) {
        const bell = Math.sin(((i + 0.5) / steps) * Math.PI);
        pts.push({
          x,
          y,
          z,
          width: w,
          bankingDeg: bank * bell * (isLeft ? 1 : -1),
          kerbLeft: seg.kerbLeft ?? isLeft,
          kerbRight: seg.kerbRight ?? !isLeft,
          runoffLeft: ro,
          runoffRight: ro,
        });
        heading += dTheta * 0.5;
        x += Math.sin(heading) * ds;
        z += Math.cos(heading) * ds;
        y += dy;
        heading += dTheta * 0.5;
      }
    }
  }

  // Distribute closure error smoothly so start & end meet seamlessly at (0,0,0)
  const n = pts.length;
  const errX = x;
  const errY = y;
  const errZ = z;
  for (let i = 0; i < n; i++) {
    const f = i / n;
    pts[i].x -= errX * f;
    pts[i].y -= errY * f;
    pts[i].z -= errZ * f;
  }

  // Compute current perimeter and scale XZ to match officialLengthM cleanly
  let rawLen = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    rawLen += Math.hypot(b.x - a.x, b.z - a.z);
  }
  const scale = bp.officialLengthM / Math.max(100, rawLen);

  // Also ensure minimum node spacing to keep Catmull-Rom smooth
  const nodes: TrackNode[] = [];
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const sx = p.x * scale;
    const sz = p.z * scale;
    if (nodes.length > 0) {
      const prev = nodes[nodes.length - 1];
      if (Math.hypot(sx - prev.x, sz - prev.z) < 18) {
        continue;
      }
    }
    nodes.push({
      x: sx,
      y: p.y,
      z: sz,
      width: p.width,
      bankingDeg: p.bankingDeg,
      kerbLeft: p.kerbLeft,
      kerbRight: p.kerbRight,
      runoffLeft: p.runoffLeft,
      runoffRight: p.runoffRight,
    });
  }

  const geometryProvenance = {
    method: 'manual-reconstruction' as const,
    confidence: 'provisional' as const,
    sourceName: 'Sector3 compact circuit blueprint',
    notes: 'Hand-authored straight/turn segments are closed and plan-view scaled to the declared circuit length. No surveyed centreline, elevation dataset, official map coordinates or source licence is included in this blueprint. This geometry is a playable provisional reconstruction, not a verified reproduction.',
  };

  const spec: TrackSpec = {
    id: bp.id,
    name: bp.name,
    country: bp.country,
    city: bp.city,
    category: bp.category,
    calendarRound: bp.calendarRound,
    lengthMeters: bp.officialLengthM,
    lapsDefault: bp.lapsDefault,
    defaultTimeOfDay: bp.defaultTimeOfDay,
    floodlights: bp.floodlights,
    theme: bp.theme,
    sectorSplits: bp.sectorSplits,
    drsZones: bp.drsZones,
    pitLaneEntryFrac: 0.91,
    pitLaneExitFrac: 0.08,
    pitSpeedLimitKph: 80,
    lapRecordDisplay: bp.lapRecordDisplay,
    geometryProvenance,
    nodes,
  };
  spec.canonicalLayout = createCanonicalTrackLayout(spec);
  return spec;
}
