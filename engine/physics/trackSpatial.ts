import { SurfaceType, TrackKerbProfile, TrackNode, TrackSamplePoint, TrackSpec, TrackSurfaceDefinition, TrackPitLaneGeometry } from '../types';
import { assertCanonicalTrackLayout } from './trackGeometryValidation';
import { getPitLaneRouteCentreline, getPitBoxWorldPose } from './pitLaneGeometry';

/** Shared legacy barrier-envelope offset used by the current renderer and proxy collision. */
export const TRACKSIDE_BARRIER_OFFSET_FROM_ROAD_M = 14.5;

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Resamples closed Catmull-Rom track nodes into uniform ~2.5m TrackSamplePoints
 * with tangent, right lateral vector, banking-rotated surface up normal, curvature, and target speeds.
 */
export function buildSampledTrack(spec: TrackSpec, stepMeters = 2.5): TrackSamplePoint[] {
  if (spec.canonicalLayout) assertCanonicalTrackLayout(spec.canonicalLayout);
  // The canonical layout is authoritative when present. TrackSpec.nodes is
  // retained as a compatibility adapter for older custom-track payloads.
  const canonicalLayout = spec.canonicalLayout;
  const canonicalPoints = canonicalLayout?.centreline;
  const surfaceById = new Map(
    (canonicalLayout?.surfaceMaterials ?? []).map((material) => [material.id, material])
  );
  const kerbProfileById = new Map(
    (canonicalLayout?.kerbProfiles ?? []).map((profile) => [profile.id, profile])
  );
  const runoffType = (surfaceId: string): TrackNode['runoffLeft'] => {
    const type = surfaceById.get(surfaceId)?.type;
    return type === 'grass' ? 'grass' : type === 'gravel' ? 'gravel' : 'tarmac';
  };
  const nodes: TrackNode[] = canonicalPoints
    ? canonicalPoints.map((point) => ({
        x: point.x,
        y: point.y,
        z: point.z,
        width: point.leftWidthM + point.rightWidthM,
        bankingDeg: (point.bankingRad * 180) / Math.PI,
        camberDeg: (point.camberRad * 180) / Math.PI,
        kerbLeft: Boolean(point.kerbLeftProfileId),
        kerbRight: Boolean(point.kerbRightProfileId),
        runoffLeft: runoffType(point.runoffLeftSurfaceId),
        runoffRight: runoffType(point.runoffRightSurfaceId),
        speedHintKph: point.speedHintKph,
      }))
    : spec.nodes;
  const n = nodes.length;
  if (n < 4) return [];

  // First dense pass to measure arc length
  const subPerSeg = 24;
  const dense: Array<{
    x: number;
    y: number;
    z: number;
    width: number;
    leftWidthM: number;
    rightWidthM: number;
    camberDeg: number;
    roadSurfaceId?: string;
    kerbLeftProfileId?: string;
    kerbRightProfileId?: string;
    kerbLeftSurfaceId?: string;
    kerbRightSurfaceId?: string;
    runoffLeftSurfaceId?: string;
    runoffRightSurfaceId?: string;
    bankingDeg: number;
    kerbLeft: boolean;
    kerbRight: boolean;
    runoffLeft: TrackNode['runoffLeft'];
    runoffRight: TrackNode['runoffRight'];
    speedHintKph?: number;
    s: number;
  }> = [];

  let totalArc = 0;
  for (let i = 0; i < n; i++) {
    const n0 = nodes[(i - 1 + n) % n];
    const n1 = nodes[i];
    const n2 = nodes[(i + 1) % n];
    const n3 = nodes[(i + 2) % n];

    for (let j = 0; j < subPerSeg; j++) {
      const t = j / subPerSeg;
      const x = catmullRom(n0.x, n1.x, n2.x, n3.x, t);
      const y = catmullRom(n0.y, n1.y, n2.y, n3.y, t);
      const z = catmullRom(n0.z, n1.z, n2.z, n3.z, t);
      if (dense.length > 0) {
        const prev = dense[dense.length - 1];
        totalArc += Math.hypot(x - prev.x, y - prev.y, z - prev.z);
      }
      dense.push({
        x,
        y,
        z,
        width: lerp(n1.width, n2.width, t),
        leftWidthM: spec.canonicalLayout
          ? lerp(spec.canonicalLayout.centreline[i].leftWidthM, spec.canonicalLayout.centreline[(i + 1) % n].leftWidthM, t)
          : lerp(n1.width * 0.5, n2.width * 0.5, t),
        rightWidthM: canonicalPoints
          ? lerp(canonicalPoints[i].rightWidthM, canonicalPoints[(i + 1) % n].rightWidthM, t)
          : lerp(n1.width * 0.5, n2.width * 0.5, t),
        roadSurfaceId: canonicalPoints ? canonicalPoints[i].roadSurfaceId : undefined,
        kerbLeftProfileId: canonicalPoints ? canonicalPoints[i].kerbLeftProfileId : undefined,
        kerbRightProfileId: canonicalPoints ? canonicalPoints[i].kerbRightProfileId : undefined,
        kerbLeftSurfaceId: canonicalPoints
          ? kerbProfileById.get(canonicalPoints[i].kerbLeftProfileId ?? '')?.surfaceId
          : undefined,
        kerbRightSurfaceId: canonicalPoints
          ? kerbProfileById.get(canonicalPoints[i].kerbRightProfileId ?? '')?.surfaceId
          : undefined,
        runoffLeftSurfaceId: canonicalPoints ? canonicalPoints[i].runoffLeftSurfaceId : undefined,
        runoffRightSurfaceId: canonicalPoints ? canonicalPoints[i].runoffRightSurfaceId : undefined,
        bankingDeg: lerp(n1.bankingDeg, n2.bankingDeg, t),
        camberDeg: lerp(n1.camberDeg ?? 0, n2.camberDeg ?? 0, t),
        kerbLeft: t < 0.5 ? n1.kerbLeft : n2.kerbLeft,
        kerbRight: t < 0.5 ? n1.kerbRight : n2.kerbRight,
        runoffLeft: t < 0.5 ? n1.runoffLeft : n2.runoffLeft,
        runoffRight: t < 0.5 ? n1.runoffRight : n2.runoffRight,
        speedHintKph: n1.speedHintKph,
        s: totalArc,
      });
    }
  }
  // Close loop length
  const first = dense[0];
  const last = dense[dense.length - 1];
  totalArc += Math.hypot(first.x - last.x, first.y - last.y, first.z - last.z);

  const numSamples = Math.max(80, Math.round(totalArc / stepMeters));
  const uniformStep = totalArc / numSamples;
  const samples: TrackSamplePoint[] = [];

  let dIdx = 0;
  for (let k = 0; k < numSamples; k++) {
    const targetS = k * uniformStep;
    while (dIdx < dense.length - 1 && dense[dIdx + 1].s < targetS) {
      dIdx++;
    }
    const pA = dense[dIdx];
    const pB = dense[(dIdx + 1) % dense.length];
    const segLen =
      dIdx === dense.length - 1
        ? totalArc - pA.s
        : Math.max(1e-4, pB.s - pA.s);
    const alpha = Math.max(0, Math.min(1, (targetS - pA.s) / segLen));

    samples.push({
      s: targetS,
      frac: targetS / totalArc,
      x: lerp(pA.x, pB.x, alpha),
      y: lerp(pA.y, pB.y, alpha),
      z: lerp(pA.z, pB.z, alpha),
      tx: 0,
      ty: 0,
      tz: 1,
      nx: 1,
      ny: 0,
      nz: 0,
      ux: 0,
      uy: 1,
      uz: 0,
      width: lerp(pA.width, pB.width, alpha),
      leftWidthM: lerp(pA.leftWidthM, pB.leftWidthM, alpha),
      rightWidthM: lerp(pA.rightWidthM, pB.rightWidthM, alpha),
      roadSurfaceId: alpha < 0.5 ? pA.roadSurfaceId : pB.roadSurfaceId,
      kerbLeftProfileId: alpha < 0.5 ? pA.kerbLeftProfileId : pB.kerbLeftProfileId,
      kerbRightProfileId: alpha < 0.5 ? pA.kerbRightProfileId : pB.kerbRightProfileId,
      kerbLeftSurfaceId: alpha < 0.5 ? pA.kerbLeftSurfaceId : pB.kerbLeftSurfaceId,
      kerbRightSurfaceId: alpha < 0.5 ? pA.kerbRightSurfaceId : pB.kerbRightSurfaceId,
      runoffLeftSurfaceId: alpha < 0.5 ? pA.runoffLeftSurfaceId : pB.runoffLeftSurfaceId,
      runoffRightSurfaceId: alpha < 0.5 ? pA.runoffRightSurfaceId : pB.runoffRightSurfaceId,
      bankingRad: (lerp(pA.bankingDeg, pB.bankingDeg, alpha) * Math.PI) / 180,
      camberRad: (lerp(pA.camberDeg, pB.camberDeg, alpha) * Math.PI) / 180,
      curvature: 0,
      kerbLeft: alpha < 0.5 ? pA.kerbLeft : pB.kerbLeft,
      kerbRight: alpha < 0.5 ? pA.kerbRight : pB.kerbRight,
      runoffLeft: alpha < 0.5 ? pA.runoffLeft : pB.runoffLeft,
      runoffRight: alpha < 0.5 ? pA.runoffRight : pB.runoffRight,
      targetSpeedMps: 85,
    });
  }

  // Runtime geometry is the sampled polyline rendered by Three.js. Recompute
  // longitudinal coordinates from those exact sample-to-sample chords (including
  // the closing chord) so contact queries, timing and rendered geometry share an
  // identical track length rather than mixing dense-spline arc length with chords.
  let sampledArcLengthM = 0;
  if (samples.length > 0) samples[0].s = 0;
  for (let i = 1; i < samples.length; i++) {
    const previous = samples[i - 1];
    const current = samples[i];
    sampledArcLengthM += Math.hypot(
      current.x - previous.x,
      current.y - previous.y,
      current.z - previous.z
    );
    current.s = sampledArcLengthM;
  }
  if (samples.length > 1) {
    const firstSample = samples[0];
    const lastSample = samples[samples.length - 1];
    const closingChord = Math.hypot(
      firstSample.x - lastSample.x,
      firstSample.y - lastSample.y,
      firstSample.z - lastSample.z
    );
    const sampledTotalLengthM = sampledArcLengthM + closingChord;
    if (sampledTotalLengthM > 1e-9) {
      totalArc = sampledTotalLengthM;
      for (const sample of samples) {
        sample.frac = sample.s / sampledTotalLengthM;
      }
    }
  }

  // Compute tangents and parallel-transported lateral frames.
  const m = samples.length;
  const tangents: Array<[number, number, number]> = new Array(m);
  const unbankedRights: Array<[number, number, number]> = new Array(m);

  const dot3 = (a: [number, number, number], b: [number, number, number]): number =>
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross3 = (
    a: [number, number, number],
    b: [number, number, number]
  ): [number, number, number] => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const rotateAroundAxis = (
    vector: [number, number, number],
    axis: [number, number, number],
    angle: number
  ): [number, number, number] => {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const axisCrossVector = cross3(axis, vector);
    const projection = dot3(axis, vector) * (1 - c);
    return [
      vector[0] * c + axisCrossVector[0] * s + axis[0] * projection,
      vector[1] * c + axisCrossVector[1] * s + axis[1] * projection,
      vector[2] * c + axisCrossVector[2] * s + axis[2] * projection,
    ];
  };
  const transportRight = (
    previousTangent: [number, number, number],
    currentTangent: [number, number, number],
    previousRight: [number, number, number]
  ): [number, number, number] => {
    const rawAxis = cross3(previousTangent, currentTangent);
    const sine = Math.hypot(rawAxis[0], rawAxis[1], rawAxis[2]);
    const cosine = Math.max(-1, Math.min(1, dot3(previousTangent, currentTangent)));
    let transported = previousRight;

    if (sine > 1e-9) {
      const axis: [number, number, number] = [
        rawAxis[0] / sine,
        rawAxis[1] / sine,
        rawAxis[2] / sine,
      ];
      transported = rotateAroundAxis(previousRight, axis, Math.atan2(sine, cosine));
    } else if (cosine < 0) {
      // A near-180-degree reversal is underdetermined; rotating about the
      // existing right axis preserves its sign and avoids a random frame flip.
      transported = rotateAroundAxis(previousRight, previousRight, Math.PI);
    }

    const projection = dot3(transported, currentTangent);
    const projected: [number, number, number] = [
      transported[0] - projection * currentTangent[0],
      transported[1] - projection * currentTangent[1],
      transported[2] - projection * currentTangent[2],
    ];
    const length = Math.hypot(projected[0], projected[1], projected[2]);
    if (length < 1e-8) {
      const reference: [number, number, number] =
        Math.abs(currentTangent[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
      const fallback = cross3(currentTangent, reference);
      const fallbackLength = Math.hypot(fallback[0], fallback[1], fallback[2]) || 1;
      return [
        fallback[0] / fallbackLength,
        fallback[1] / fallbackLength,
        fallback[2] / fallbackLength,
      ];
    }
    return [projected[0] / length, projected[1] / length, projected[2] / length];
  };

  for (let i = 0; i < m; i++) {
    const prev = samples[(i - 1 + m) % m];
    const next = samples[(i + 1) % m];
    const tangent = normalise3(next.x - prev.x, next.y - prev.y, next.z - prev.z) as [
      number, number, number
    ];
    tangents[i] = tangent;

    if (i === 0) {
      const reference: [number, number, number] =
        Math.abs(tangent[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
      const rawRight = cross3(tangent, reference);
      const rawLength = Math.hypot(rawRight[0], rawRight[1], rawRight[2]) || 1;
      unbankedRights[i] = [
        rawRight[0] / rawLength,
        rawRight[1] / rawLength,
        rawRight[2] / rawLength,
      ];
    } else {
      unbankedRights[i] = transportRight(tangents[i - 1], tangent, unbankedRights[i - 1]);
    }
  }

  // Parallel transport around a closed loop can accumulate holonomy. Measure
  // the final-to-first twist and distribute its correction smoothly by arc length.
  if (m > 2 && totalArc > 0) {
    const transportedEnd = transportRight(
      tangents[m - 1],
      tangents[0],
      unbankedRights[m - 1]
    );
    const closureCross = cross3(transportedEnd, unbankedRights[0]);
    const closureTwist = Math.atan2(
      dot3(tangents[0], closureCross),
      dot3(transportedEnd, unbankedRights[0])
    );

    for (let i = 0; i < m; i++) {
      const fraction = samples[i].s / totalArc;
      const right = rotateAroundAxis(
        unbankedRights[i],
        tangents[i],
        closureTwist * fraction
      );
      const tangent = tangents[i];
      const up = cross3(right, tangent);
      const [ux0, uy0, uz0] = normalise3(up[0], up[1], up[2]);

      // Banking is applied after transport, around the local tangent axis.
      const bank = samples[i].bankingRad + (samples[i].camberRad ?? 0);
      const cb = Math.cos(bank);
      const sb = Math.sin(bank);
      const curr = samples[i];
      curr.tx = tangent[0];
      curr.ty = tangent[1];
      curr.tz = tangent[2];
      curr.nx = right[0] * cb + ux0 * sb;
      curr.ny = right[1] * cb + uy0 * sb;
      curr.nz = right[2] * cb + uz0 * sb;
      curr.ux = ux0 * cb - right[0] * sb;
      curr.uy = uy0 * cb - right[1] * sb;
      curr.uz = uz0 * cb - right[2] * sb;
    }
  } else {
    for (let i = 0; i < m; i++) {
      const right = unbankedRights[i];
      const tangent = tangents[i];
      const up = cross3(right, tangent);
      const [ux0, uy0, uz0] = normalise3(up[0], up[1], up[2]);
      const bank = samples[i].bankingRad + (samples[i].camberRad ?? 0);
      const cb = Math.cos(bank);
      const sb = Math.sin(bank);
      const curr = samples[i];
      curr.tx = tangent[0];
      curr.ty = tangent[1];
      curr.tz = tangent[2];
      curr.nx = right[0] * cb + ux0 * sb;
      curr.ny = right[1] * cb + uy0 * sb;
      curr.nz = right[2] * cb + uz0 * sb;
      curr.ux = ux0 * cb - right[0] * sb;
      curr.uy = uy0 * cb - right[1] * sb;
      curr.uz = uz0 * cb - right[2] * sb;
    }
  }

  // Curvature & speed profile (forward-backward pass for realistic braking zones!)
  for (let i = 0; i < m; i++) {
    const prev = samples[(i - 2 + m) % m];
    const curr = samples[i];
    const next = samples[(i + 2) % m];
    const dtx = next.tx - prev.tx;
    const dtz = next.tz - prev.tz;
    const ds = uniformStep * 4;
    const curv = Math.hypot(dtx, dtz) / Math.max(1, ds);
    curr.curvature = curv;
    // Lateral acceleration limit ~3.8G for F1 target speed
    const maxLatG = 3.8 * 9.81;
    curr.targetSpeedMps = curv > 1e-4 ? Math.min(93, Math.sqrt(maxLatG / curv)) : 93;
  }

  // Backward braking pass (5G braking) & forward acceleration pass (1.8G)
  for (let pass = 0; pass < 2; pass++) {
    for (let i = m - 1; i >= 0; i--) {
      const curr = samples[i];
      const next = samples[(i + 1) % m];
      const maxPrev = Math.sqrt(next.targetSpeedMps * next.targetSpeedMps + 2 * 38 * uniformStep);
      if (curr.targetSpeedMps > maxPrev) curr.targetSpeedMps = maxPrev;
    }
    for (let i = 0; i < m; i++) {
      const prev = samples[(i - 1 + m) % m];
      const curr = samples[i];
      const maxNext = Math.sqrt(prev.targetSpeedMps * prev.targetSpeedMps + 2 * 16 * uniformStep);
      if (curr.targetSpeedMps > maxNext) curr.targetSpeedMps = maxNext;
    }
  }

  return samples;
}

export interface TrackLineCrossing {
  /** Fraction of the previous-to-current physics step at which the line was crossed. */
  stepFraction: number;
  distanceAlongTrackM: number;
  lateralOffsetM: number;
}

export interface TrackQueryResult {
  sampleIndex: number;
  segmentIndex: number;
  point: TrackSamplePoint;
  distanceAlongTrackM: number;
  lateralOffsetM: number; // positive = right of centreline, negative = left
  groundY: number;
  surface: SurfaceType;
  surfaceMaterialId?: string;
  surfaceMaterial?: TrackSurfaceDefinition | null;
  offTrack: boolean;
  inPitLane: boolean;
  kerbBumpHeightM: number;
  pitLaneDistanceAlongM?: number;
  pitLaneLateralOffsetM?: number;
  /** 0..1 progress over entry connector + pit lane + exit connector. */
  pitLaneProgressFraction?: number;
  /** Stable id of the authored pit-box rectangle containing the chassis reference point. */
  pitBoxId?: string;
  /** Contact frame for independent surfaces such as a separate canonical pit lane. */
  surfacePoint?: TrackSamplePoint;
}

function normalise3(x: number, y: number, z: number): [number, number, number] {
  const length = Math.hypot(x, y, z);
  if (length < 1e-9 || !Number.isFinite(length)) return [0, 1, 0];
  return [x / length, y / length, z / length];
}

function interpolateTrackPoint(
  a: TrackSamplePoint,
  b: TrackSamplePoint,
  t: number,
  s: number,
  totalLengthM: number
): TrackSamplePoint {
  const txRaw = lerp(a.tx, b.tx, t);
  const tyRaw = lerp(a.ty, b.ty, t);
  const tzRaw = lerp(a.tz, b.tz, t);
  const [tx, ty, tz] = normalise3(txRaw, tyRaw, tzRaw);

  // Interpolate the transported right vector, then re-orthogonalise it to the tangent.
  let nx = lerp(a.nx, b.nx, t);
  let ny = lerp(a.ny, b.ny, t);
  let nz = lerp(a.nz, b.nz, t);
  const tangentProjection = nx * tx + ny * ty + nz * tz;
  nx -= tangentProjection * tx;
  ny -= tangentProjection * ty;
  nz -= tangentProjection * tz;
  [nx, ny, nz] = normalise3(nx, ny, nz);

  // With right × forward = up, rebuild the third axis to keep an orthonormal frame.
  const [ux, uy, uz] = normalise3(
    ny * tz - nz * ty,
    nz * tx - nx * tz,
    nx * ty - ny * tx
  );

  const wrappedS = totalLengthM > 0 ? ((s % totalLengthM) + totalLengthM) % totalLengthM : 0;
  return {
    s: wrappedS,
    frac: totalLengthM > 0 ? wrappedS / totalLengthM : 0,
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
    z: lerp(a.z, b.z, t),
    tx,
    ty,
    tz,
    nx,
    ny,
    nz,
    ux,
    uy,
    uz,
    width: lerp(a.width, b.width, t),
    leftWidthM: lerp(a.leftWidthM ?? a.width * 0.5, b.leftWidthM ?? b.width * 0.5, t),
    rightWidthM: lerp(a.rightWidthM ?? a.width * 0.5, b.rightWidthM ?? b.width * 0.5, t),
    roadSurfaceId: t < 0.5 ? a.roadSurfaceId : b.roadSurfaceId,
    kerbLeftProfileId: t < 0.5 ? a.kerbLeftProfileId : b.kerbLeftProfileId,
    kerbRightProfileId: t < 0.5 ? a.kerbRightProfileId : b.kerbRightProfileId,
    kerbLeftSurfaceId: t < 0.5 ? a.kerbLeftSurfaceId : b.kerbLeftSurfaceId,
    kerbRightSurfaceId: t < 0.5 ? a.kerbRightSurfaceId : b.kerbRightSurfaceId,
    runoffLeftSurfaceId: t < 0.5 ? a.runoffLeftSurfaceId : b.runoffLeftSurfaceId,
    runoffRightSurfaceId: t < 0.5 ? a.runoffRightSurfaceId : b.runoffRightSurfaceId,
    bankingRad: lerp(a.bankingRad, b.bankingRad, t),
    camberRad: lerp(a.camberRad ?? 0, b.camberRad ?? 0, t),
    curvature: lerp(a.curvature, b.curvature, t),
    kerbLeft: t < 0.5 ? a.kerbLeft : b.kerbLeft,
    kerbRight: t < 0.5 ? a.kerbRight : b.kerbRight,
    runoffLeft: t < 0.5 ? a.runoffLeft : b.runoffLeft,
    runoffRight: t < 0.5 ? a.runoffRight : b.runoffRight,
    targetSpeedMps: lerp(a.targetSpeedMps, b.targetSpeedMps, t),
  };
}

/**
 * Static centreline segment index. The source samples are shared with rendering;
 * this index only accelerates and refines physics-side closest-segment queries.
 *
 * Cell membership is conservative (each segment is inserted into every grid cell
 * intersecting its X/Z AABB), so a closest segment cannot be skipped by the ring search.
 */
interface CompiledPitLaneSegment {
  a: TrackPitLaneGeometry['centreline'][number];
  b: TrackPitLaneGeometry['centreline'][number];
  sStartM: number;
  lengthM: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface PitLaneQueryResult {
  distanceAlongM: number;
  progressFraction: number;
  mappedTrackDistanceM: number;
  lateralOffsetM: number;
  groundY: number;
  surfaceMaterialId: string;
  surfaceMaterial: TrackSurfaceDefinition | null;
  surface: SurfaceType;
  surfacePoint: TrackSamplePoint;
}

interface CompiledPitBox {
  id: string;
  center: { x: number; y: number; z: number };
  forward: { x: number; y: number; z: number };
  right: { x: number; y: number; z: number };
  normal: { x: number; y: number; z: number };
  lengthM: number;
  widthM: number;
}

export class TrackSpatialIndex {
  public readonly spec: TrackSpec;
  public readonly samples: TrackSamplePoint[];
  public readonly totalLengthM: number;

  private readonly isSkidpad: boolean;
  private readonly cellSizeM = 64;
  private readonly segmentCells = new Map<string, number[]>();
  private readonly surfaceMaterialsById = new Map<string, TrackSurfaceDefinition>();
  private readonly kerbProfilesById = new Map<string, TrackKerbProfile>();
  private readonly surfaceMaterialsByType = new Map<SurfaceType, TrackSurfaceDefinition>();
  private readonly pitLaneSegments: CompiledPitLaneSegment[] = [];
  private readonly pitLaneCells = new Map<string, number[]>();
  private readonly pitBoxFrames: CompiledPitBox[] = [];
  private pitLaneRouteLengthM = 0;
  private pitLaneEntryTrackDistanceM = 0;
  private pitLaneTrackSpanM = 0;
  private readonly visitedSegments: Uint32Array;
  private queryStamp = 0;
  private minCellX = 0;
  private maxCellX = 0;
  private minCellZ = 0;
  private maxCellZ = 0;

  constructor(spec: TrackSpec) {
    this.spec = spec;
    if (spec.canonicalLayout) assertCanonicalTrackLayout(spec.canonicalLayout);
    for (const profile of spec.canonicalLayout?.kerbProfiles ?? []) {
      this.kerbProfilesById.set(profile.id, profile);
    }
    for (const material of spec.canonicalLayout?.surfaceMaterials ?? []) {
      this.surfaceMaterialsById.set(material.id, material);
      if (!this.surfaceMaterialsByType.has(material.type)) {
        this.surfaceMaterialsByType.set(material.type, material);
      }
    }
    this.isSkidpad = spec.id === 'skidpad';
    this.samples =
      spec.sampledPoints && spec.sampledPoints.length > 0
        ? spec.sampledPoints
        : buildSampledTrack(spec);

    if (this.samples.length > 1) {
      const last = this.samples[this.samples.length - 1];
      const first = this.samples[0];
      this.totalLengthM =
        last.s + Math.hypot(first.x - last.x, first.y - last.y, first.z - last.z);
    } else {
      this.totalLengthM = 0;
    }

    this.buildPitLaneIndex(spec.canonicalLayout?.pitLane ?? null);
    this.visitedSegments = new Uint32Array(this.samples.length);
    this.buildSegmentGrid();
  }

  private buildPitLaneIndex(pitLane: TrackPitLaneGeometry | null): void {
    if (!pitLane || pitLane.centreline.length < 2 || this.totalLengthM <= 0) return;
    const route = getPitLaneRouteCentreline(pitLane);
    if (route.length < 2) return;

    let distanceAlongM = 0;
    for (let i = 0; i < route.length - 1; i++) {
      const a = route[i];
      const b = route[i + 1];
      const lengthM = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
      if (lengthM < 1e-5) continue;
      const extent = Math.max(
        a.leftWidthM, a.rightWidthM, b.leftWidthM, b.rightWidthM
      ) + 1;
      const segment: CompiledPitLaneSegment = {
        a,
        b,
        sStartM: distanceAlongM,
        lengthM,
        minX: Math.min(a.x, b.x) - extent,
        maxX: Math.max(a.x, b.x) + extent,
        minZ: Math.min(a.z, b.z) - extent,
        maxZ: Math.max(a.z, b.z) + extent,
      };
      const segmentIndex = this.pitLaneSegments.length;
      this.pitLaneSegments.push(segment);
      distanceAlongM += lengthM;
      const minCellX = Math.floor(segment.minX / this.cellSizeM);
      const maxCellX = Math.floor(segment.maxX / this.cellSizeM);
      const minCellZ = Math.floor(segment.minZ / this.cellSizeM);
      const maxCellZ = Math.floor(segment.maxZ / this.cellSizeM);
      for (let x = minCellX; x <= maxCellX; x++) {
        for (let z = minCellZ; z <= maxCellZ; z++) {
          const key = this.cellKey(x, z);
          const list = this.pitLaneCells.get(key);
          if (list) list.push(segmentIndex);
          else this.pitLaneCells.set(key, [segmentIndex]);
        }
      }
    }

    this.pitLaneRouteLengthM = distanceAlongM;
    this.pitLaneEntryTrackDistanceM =
      pitLane.entryConnector.mainTrackDistanceFraction * this.totalLengthM;
    const exitTrackDistanceM =
      pitLane.exitConnector.mainTrackDistanceFraction * this.totalLengthM;
    this.pitLaneTrackSpanM =
      ((exitTrackDistanceM - this.pitLaneEntryTrackDistanceM) % this.totalLengthM +
        this.totalLengthM) % this.totalLengthM;

    for (const box of pitLane.pitBoxes ?? []) {
      const pose = getPitBoxWorldPose(pitLane, box);
      this.pitBoxFrames.push({
        id: box.id,
        ...pose,
        lengthM: box.lengthM,
        widthM: box.widthM,
      });
    }
  }

  private queryCanonicalPitLane(x: number, z: number, worldY?: number): PitLaneQueryResult | null {
    if (this.pitLaneSegments.length === 0) return null;
    const cellX = Math.floor(x / this.cellSizeM);
    const cellZ = Math.floor(z / this.cellSizeM);
    const candidates = this.pitLaneCells.get(this.cellKey(cellX, cellZ));
    if (!candidates) return null;

    let bestDistanceSq = Infinity;
    let best: {
      segment: CompiledPitLaneSegment;
      t: number;
      px: number;
      py: number;
      pz: number;
      right: [number, number, number];
      up: [number, number, number];
      tangent: [number, number, number];
      bankingRad: number;
      camberRad: number;
      lateral: number;
    } | null = null;

    for (let i = 0; i < candidates.length; i++) {
      const segment = this.pitLaneSegments[candidates[i]];
      const { a, b } = segment;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dz = b.z - a.z;
      const denominator = dx * dx + dz * dz + (worldY === undefined ? 0 : dy * dy);
      const projection =
        (x - a.x) * dx +
        (z - a.z) * dz +
        (worldY === undefined ? 0 : (worldY - a.y) * dy);
      const t = denominator > 1e-10
        ? Math.max(0, Math.min(1, projection / denominator))
        : 0;
      const px = a.x + dx * t;
      const py = a.y + dy * t;
      const pz = a.z + dz * t;
      const ex = x - px;
      const ey = worldY === undefined ? 0 : worldY - py;
      const ez = z - pz;
      const distanceSq = ex * ex + ey * ey + ez * ez;
      if (distanceSq >= bestDistanceSq) continue;

      const [tx, ty, tz] = normalise3(dx, dy, dz);
      const rightRaw: [number, number, number] = [-tz, 0, tx];
      const rightLength = Math.hypot(rightRaw[0], rightRaw[1], rightRaw[2]);
      let right: [number, number, number] = rightLength > 1e-8
        ? [rightRaw[0] / rightLength, rightRaw[1] / rightLength, rightRaw[2] / rightLength]
        : [1, 0, 0];
      const unbankedRight: [number, number, number] = [...right];
      const up = normalise3(
        right[1] * tz - right[2] * ty,
        right[2] * tx - right[0] * tz,
        right[0] * ty - right[1] * tx
      );
      const bankingRad = lerp(a.bankingRad, b.bankingRad, t);
      const camberRad = lerp(a.camberRad, b.camberRad, t);
      const surfaceTiltRad = bankingRad + camberRad;
      const cb = Math.cos(surfaceTiltRad);
      const sb = Math.sin(surfaceTiltRad);
      right = [
        right[0] * cb + up[0] * sb,
        right[1] * cb + up[1] * sb,
        right[2] * cb + up[2] * sb,
      ];
      const bankedUp: [number, number, number] = [
        up[0] * cb - unbankedRight[0] * sb,
        up[1] * cb - unbankedRight[1] * sb,
        up[2] * cb - unbankedRight[2] * sb,
      ];
      const lateral =
        (x - px) * right[0] +
        (worldY === undefined ? 0 : (worldY - py) * right[1]) +
        (z - pz) * right[2];
      bestDistanceSq = distanceSq;
      best = {
        segment, t, px, py, pz, right, up: bankedUp,
        tangent: [tx, ty, tz], bankingRad, camberRad, lateral
      };
    }

    if (!best) return null;
    const leftWidthM = lerp(best.segment.a.leftWidthM, best.segment.b.leftWidthM, best.t);
    const rightWidthM = lerp(best.segment.a.rightWidthM, best.segment.b.rightWidthM, best.t);
    if (best.lateral < -leftWidthM || best.lateral > rightWidthM) return null;

    const surfaceId = best.t < 0.5
      ? best.segment.a.roadSurfaceId
      : best.segment.b.roadSurfaceId;
    const material = this.surfaceMaterialsById.get(surfaceId) ?? null;
    const distanceAlongM = best.segment.sStartM + best.segment.lengthM * best.t;
    const xAt = best.px;
    const yAt = best.py;
    const zAt = best.pz;
    const progressFraction = this.pitLaneRouteLengthM > 0
      ? Math.max(0, Math.min(1, distanceAlongM / this.pitLaneRouteLengthM))
      : 0;
    const mappedTrackDistanceM = this.totalLengthM > 0
      ? (
          (this.pitLaneEntryTrackDistanceM + this.pitLaneTrackSpanM * progressFraction) %
          this.totalLengthM + this.totalLengthM
        ) % this.totalLengthM
      : 0;
    const point: TrackSamplePoint = {
      s: mappedTrackDistanceM,
      frac: this.totalLengthM > 0 ? mappedTrackDistanceM / this.totalLengthM : 0,
      x: xAt,
      y: yAt,
      z: zAt,
      tx: best.tangent[0],
      ty: best.tangent[1],
      tz: best.tangent[2],
      nx: best.right[0],
      ny: best.right[1],
      nz: best.right[2],
      ux: best.up[0],
      uy: best.up[1],
      uz: best.up[2],
      width: leftWidthM + rightWidthM,
      leftWidthM,
      rightWidthM,
      roadSurfaceId: surfaceId,
      bankingRad: best.bankingRad,
      camberRad: best.camberRad,
      curvature: 0,
      kerbLeft: false,
      kerbRight: false,
      runoffLeft: 'grass',
      runoffRight: 'grass',
      targetSpeedMps: 0,
    };
    return {
      distanceAlongM,
      progressFraction,
      mappedTrackDistanceM,
      lateralOffsetM: best.lateral,
      groundY: best.py + best.lateral * best.right[1] + 0.02,
      surfaceMaterialId: surfaceId,
      surfaceMaterial: material,
      surface: material?.type ?? 'pit',
      surfacePoint: point,
    };
  }

  private cellKey(cellX: number, cellZ: number): string {
    return String(cellX) + ':' + String(cellZ);
  }

  private buildSegmentGrid(): void {
    const n = this.samples.length;
    if (n < 2) return;

    this.minCellX = Infinity;
    this.maxCellX = -Infinity;
    this.minCellZ = Infinity;
    this.maxCellZ = -Infinity;

    for (let i = 0; i < n; i++) {
      const a = this.samples[i];
      const b = this.samples[(i + 1) % n];
      const minX = Math.min(a.x, b.x);
      const maxX = Math.max(a.x, b.x);
      const minZ = Math.min(a.z, b.z);
      const maxZ = Math.max(a.z, b.z);
      const cellMinX = Math.floor(minX / this.cellSizeM);
      const cellMaxX = Math.floor(maxX / this.cellSizeM);
      const cellMinZ = Math.floor(minZ / this.cellSizeM);
      const cellMaxZ = Math.floor(maxZ / this.cellSizeM);

      this.minCellX = Math.min(this.minCellX, cellMinX);
      this.maxCellX = Math.max(this.maxCellX, cellMaxX);
      this.minCellZ = Math.min(this.minCellZ, cellMinZ);
      this.maxCellZ = Math.max(this.maxCellZ, cellMaxZ);

      for (let cellX = cellMinX; cellX <= cellMaxX; cellX++) {
        for (let cellZ = cellMinZ; cellZ <= cellMaxZ; cellZ++) {
          const key = this.cellKey(cellX, cellZ);
          const bucket = this.segmentCells.get(key);
          if (bucket) bucket.push(i);
          else this.segmentCells.set(key, [i]);
        }
      }
    }
  }

  private beginQuery(): number {
    this.queryStamp = (this.queryStamp + 1) >>> 0;
    if (this.queryStamp === 0) {
      this.visitedSegments.fill(0);
      this.queryStamp = 1;
    }
    return this.queryStamp;
  }

  /**
   * Interpolates the track frame and metadata at a longitudinal coordinate.
   * Distances wrap around the closed circuit; the returned s is in [0,totalLengthM).
   */
  public positionAtS(distanceAlongTrackM: number): TrackSamplePoint {
    const n = this.samples.length;
    if (n === 0 || this.totalLengthM <= 0) {
      throw new Error('Cannot sample a track with no valid centreline geometry');
    }
    const s = ((distanceAlongTrackM % this.totalLengthM) + this.totalLengthM) % this.totalLengthM;

    let low = 0;
    let high = n - 1;
    while (low < high) {
      const mid = (low + high + 1) >> 1;
      if (this.samples[mid].s <= s) low = mid;
      else high = mid - 1;
    }

    const index = low;
    const nextIndex = (index + 1) % n;
    const a = this.samples[index];
    const b = this.samples[nextIndex];
    const endS = nextIndex === 0 ? this.totalLengthM : b.s;
    const segmentLength = Math.max(1e-9, endS - a.s);
    const t = Math.max(0, Math.min(1, (s - a.s) / segmentLength));
    return interpolateTrackPoint(a, b, t, s, this.totalLengthM);
  }

  /**
   * Projects a world X/Z point onto the nearest centreline segment. The grid
   * provides broad-phase candidates; the final projection is continuous rather
   * than snapping to the nearest sampled vertex.
   */
  public query(x: number, z: number, hintIndex?: number, worldY?: number): TrackQueryResult {
    const n = this.samples.length;
    if (n < 2 || !Number.isFinite(x) || !Number.isFinite(z) || (worldY !== undefined && !Number.isFinite(worldY))) {
      throw new RangeError('Track query requires finite X/Z coordinates and a valid centreline');
    }

    if (this.isSkidpad) {
      const point = this.samples[0];
      return {
        sampleIndex: 0,
        segmentIndex: 0,
        point,
        distanceAlongTrackM: 0,
        lateralOffsetM: Math.hypot(x, z),
        groundY: 0,
        surface: 'asphalt',
        surfaceMaterialId: point.roadSurfaceId ?? 'asphalt-default',
        surfaceMaterial: this.surfaceMaterialsById.get(point.roadSurfaceId ?? 'asphalt-default') ?? null,
        offTrack: false,
        inPitLane: false,
        kerbBumpHeightM: 0,
      };
    }

    const stamp = this.beginQuery();
    let bestSegment = 0;
    let bestT = 0;
    let bestDistanceSq = Infinity;
    let bestX = 0;
    let bestY = 0;
    let bestZ = 0;

    const evaluateSegment = (segmentIndex: number): void => {
      if (this.visitedSegments[segmentIndex] === stamp) return;
      this.visitedSegments[segmentIndex] = stamp;

      const a = this.samples[segmentIndex];
      const b = this.samples[(segmentIndex + 1) % n];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const dy = b.y - a.y;
      const useHeight = worldY !== undefined;
      const denominator = dx * dx + dz * dz + (useHeight ? dy * dy : 0);
      const projection =
        (x - a.x) * dx +
        (z - a.z) * dz +
        (useHeight ? ((worldY as number) - a.y) * dy : 0);
      const t = denominator > 1e-10
        ? Math.max(0, Math.min(1, projection / denominator))
        : 0;
      const px = a.x + dx * t;
      const py = a.y + dy * t;
      const pz = a.z + dz * t;
      const ex = x - px;
      const ey = worldY === undefined ? 0 : worldY - py;
      const ez = z - pz;
      const distanceSq = ex * ex + ey * ey + ez * ez;
      if (distanceSq < bestDistanceSq) {
        bestDistanceSq = distanceSq;
        bestSegment = segmentIndex;
        bestT = t;
        bestX = px;
        bestY = py;
        bestZ = pz;
      }
    };

    // The last successful segment is a useful hint, but never the sole search path.
    if (hintIndex !== undefined && Number.isInteger(hintIndex)) {
      for (let offset = -4; offset <= 4; offset++) {
        const segmentIndex = ((hintIndex + offset) % n + n) % n;
        evaluateSegment(segmentIndex);
      }
    }

    const cellX = Math.floor(x / this.cellSizeM);
    const cellZ = Math.floor(z / this.cellSizeM);
    const outsideGrid =
      cellX < this.minCellX - 1 ||
      cellX > this.maxCellX + 1 ||
      cellZ < this.minCellZ - 1 ||
      cellZ > this.maxCellZ + 1;

    if (outsideGrid) {
      // Far-off-track positions are rare; avoid walking thousands of empty grid cells.
      for (let i = 0; i < n; i++) evaluateSegment(i);
    } else {
      const maxRing = Math.max(
        Math.abs(cellX - this.minCellX),
        Math.abs(cellX - this.maxCellX),
        Math.abs(cellZ - this.minCellZ),
        Math.abs(cellZ - this.maxCellZ)
      );

      for (let ring = 0; ring <= maxRing; ring++) {
        for (let dx = -ring; dx <= ring; dx++) {
          for (let dz = -ring; dz <= ring; dz++) {
            if (ring > 0 && Math.abs(dx) !== ring && Math.abs(dz) !== ring) continue;
            const bucket = this.segmentCells.get(this.cellKey(cellX + dx, cellZ + dz));
            if (bucket) {
              for (let k = 0; k < bucket.length; k++) evaluateSegment(bucket[k]);
            }
          }
        }

        if (bestDistanceSq < Infinity) {
          const left = (cellX - ring) * this.cellSizeM;
          const right = (cellX + ring + 1) * this.cellSizeM;
          const back = (cellZ - ring) * this.cellSizeM;
          const front = (cellZ + ring + 1) * this.cellSizeM;
          const lowerBound = Math.max(
            0,
            Math.min(x - left, right - x, z - back, front - z)
          );
          if (bestDistanceSq <= lowerBound * lowerBound) break;
        }
      }
    }

    if (bestDistanceSq === Infinity) {
      for (let i = 0; i < n; i++) evaluateSegment(i);
    }

    const a = this.samples[bestSegment];
    const bIndex = (bestSegment + 1) % n;
    const b = this.samples[bIndex];
    const endS = bIndex === 0 ? this.totalLengthM : b.s;
    const s = a.s + (endS - a.s) * bestT;
    const point = interpolateTrackPoint(a, b, bestT, s, this.totalLengthM);
    const sampleIndex = bestT < 0.5 ? bestSegment : bIndex;

    const offsetX = x - bestX;
    const offsetY = worldY === undefined ? 0 : (worldY as number) - bestY;
    const offsetZ = z - bestZ;
    const lateralLengthSq = worldY === undefined
      ? point.nx * point.nx + point.nz * point.nz
      : point.nx * point.nx + point.ny * point.ny + point.nz * point.nz;
    const lateralOffsetM = lateralLengthSq > 1e-8
      ? (
          offsetX * point.nx +
          (worldY === undefined ? 0 : offsetY * point.ny) +
          offsetZ * point.nz
        ) / lateralLengthSq
      : 0;

    const leftWidthM = point.leftWidthM ?? point.width * 0.5;
    const rightWidthM = point.rightWidthM ?? point.width * 0.5;
    const sideWidthM = lateralOffsetM < 0 ? leftWidthM : rightWidthM;
    const absoluteLateral = Math.abs(lateralOffsetM);
    const distanceBeyondRoadEdgeM = absoluteLateral - sideWidthM;
    const kerbProfileId = lateralOffsetM < 0 ? point.kerbLeftProfileId : point.kerbRightProfileId;
    const kerbProfile = kerbProfileId ? this.kerbProfilesById.get(kerbProfileId) ?? null : null;
    const kerbWidthM = kerbProfile?.widthM ?? 1.35;
    const kerbInnerHeightM = kerbProfile?.innerHeightM ?? 0.025;
    const kerbOuterHeightM = kerbProfile?.outerHeightM ?? 0.045;
    const fraction = point.frac;
    const entry = this.spec.pitLaneEntryFrac;
    const exit = this.spec.pitLaneExitFrac;
    const inPitWindow = entry > exit
      ? fraction >= entry || fraction <= exit
      : fraction >= entry && fraction <= exit;
    let inPitLane =
      this.spec.canonicalLayout?.pitLane
        ? false
        : inPitWindow &&
          lateralOffsetM > rightWidthM + 1.2 &&
          lateralOffsetM < rightWidthM + 7.5;

    let surface: SurfaceType = 'asphalt';
    let offTrack = false;
    let kerbBumpHeightM = 0;

    if (inPitLane) {
      surface = 'pit';
    } else if (lateralOffsetM >= -leftWidthM && lateralOffsetM <= rightWidthM) {
      surface = 'asphalt';
    } else if (distanceBeyondRoadEdgeM <= kerbWidthM) {
      const hasKerb = lateralOffsetM < 0 ? point.kerbLeft : point.kerbRight;
      if (hasKerb) {
        surface = 'kerb';
        // Transitional flat kerb height; replace with authored cross-section profiles.
        kerbBumpHeightM = 0.025;
      } else {
        offTrack = true;
        const runoff = lateralOffsetM < 0 ? point.runoffLeft : point.runoffRight;
        surface = runoff === 'tarmac' ? 'asphalt' : runoff;
      }
    } else {
      offTrack = true;
      const runoff = lateralOffsetM < 0 ? point.runoffLeft : point.runoffRight;
      surface = runoff === 'tarmac' ? 'asphalt' : runoff;
    }

    // Match the current renderer's cross-sections exactly:
    // road: +20 mm; kerb: +25 to +45 mm above the road-edge reference;
    // runoff apron: linear edge-to-outer-height transition.
    const sideSign = lateralOffsetM < 0 ? -1 : 1;
    const roadEdgeY = point.y + sideSign * sideWidthM * point.ny;
    let groundY: number;

    if (surface === 'kerb' && !offTrack) {
      const kerbT = Math.max(0, Math.min(1, distanceBeyondRoadEdgeM / kerbWidthM));
      const kerbTopOffsetM = lerp(kerbInnerHeightM, kerbOuterHeightM, kerbT);
      groundY = roadEdgeY + kerbTopOffsetM;
      kerbBumpHeightM = kerbTopOffsetM - 0.02;
    } else if (surface === 'pit' || offTrack) {
      const runoffT = Math.max(
        0,
        Math.min(1, distanceBeyondRoadEdgeM / TRACKSIDE_BARRIER_OFFSET_FROM_ROAD_M)
      );
      groundY = lerp(roadEdgeY, point.y - 0.02, runoffT);
    } else {
      const roadLateral = Math.max(-leftWidthM, Math.min(rightWidthM, lateralOffsetM));
      groundY = point.y + roadLateral * point.ny + 0.02;
    }

    const runoffSurfaceId = lateralOffsetM < 0
      ? point.runoffLeftSurfaceId
      : point.runoffRightSurfaceId;
    let surfaceMaterialId =
      surface === 'pit' ? 'pit-default' :
      surface === 'kerb'
        ? kerbProfile?.surfaceId ?? (lateralOffsetM < 0 ? point.kerbLeftSurfaceId : point.kerbRightSurfaceId) ?? 'kerb-default' :
      offTrack ? runoffSurfaceId ?? surface :
      point.roadSurfaceId ?? 'asphalt-default';
    let surfaceMaterial =
      this.surfaceMaterialsById.get(surfaceMaterialId) ??
      this.surfaceMaterialsByType.get(surface) ??
      null;
    let pitLaneDistanceAlongM: number | undefined;
    let pitLaneLateralOffsetM: number | undefined;
    let pitLaneProgressFraction: number | undefined;
    let mappedTrackDistanceM: number | undefined;
    let surfacePoint: TrackSamplePoint | undefined;
    let pitBoxId: string | undefined;

    const canonicalPitLane = this.queryCanonicalPitLane(x, z, worldY);
    if (canonicalPitLane) {
      surface = canonicalPitLane.surface;
      surfaceMaterialId = canonicalPitLane.surfaceMaterialId;
      surfaceMaterial = canonicalPitLane.surfaceMaterial;
      groundY = canonicalPitLane.groundY;
      offTrack = false;
      inPitLane = true;
      pitLaneDistanceAlongM = canonicalPitLane.distanceAlongM;
      pitLaneLateralOffsetM = canonicalPitLane.lateralOffsetM;
      pitLaneProgressFraction = canonicalPitLane.progressFraction;
      mappedTrackDistanceM = canonicalPitLane.mappedTrackDistanceM;
      surfacePoint = canonicalPitLane.surfacePoint;
      pitBoxId = this.queryPitBox(x, z, worldY);
    }

    return {
      sampleIndex,
      segmentIndex: bestSegment,
      point,
      distanceAlongTrackM: mappedTrackDistanceM ?? point.s,
      lateralOffsetM,
      groundY,
      surface,
      surfaceMaterialId,
      surfaceMaterial,
      offTrack,
      inPitLane,
      kerbBumpHeightM,
      pitLaneDistanceAlongM,
      pitLaneLateralOffsetM,
      pitLaneProgressFraction,
      pitBoxId,
      surfacePoint,
    };
  }

  private queryPitBox(x: number, z: number, worldY?: number): string | undefined {
    for (const box of this.pitBoxFrames) {
      const dx = x - box.center.x;
      const dy = (worldY ?? box.center.y) - box.center.y;
      const dz = z - box.center.z;
      const longitudinal = dx * box.forward.x + dy * box.forward.y + dz * box.forward.z;
      const lateral = dx * box.right.x + dy * box.right.y + dz * box.right.z;
      const vertical = dx * box.normal.x + dy * box.normal.y + dz * box.normal.z;
      if (
        Math.abs(longitudinal) <= box.lengthM * 0.5 &&
        Math.abs(lateral) <= box.widthM * 0.5 &&
        Math.abs(vertical) <= 1.25
      ) return box.id;
    }
    return undefined;
  }

  /**
   * Detects a forward crossing of a transverse line at longitudinal distance s.
   * The crossing point must lie inside the authored road width (plus optional
   * tolerance). Reverse crossings and crossings outside the road are rejected.
   */
  public crossedForwardLine(
    previousX: number,
    previousZ: number,
    currentX: number,
    currentZ: number,
    distanceAlongTrackM: number,
    halfWidthToleranceM = 0,
    previousY?: number,
    currentY?: number,
    direction: 'forward' | 'reverse' | 'both' = 'forward'
  ): TrackLineCrossing | null {
    if (
      ![previousX, previousZ, currentX, currentZ, distanceAlongTrackM, halfWidthToleranceM].every(Number.isFinite) ||
      (previousY !== undefined && !Number.isFinite(previousY)) ||
      (currentY !== undefined && !Number.isFinite(currentY)) ||
      halfWidthToleranceM < 0 ||
      this.totalLengthM <= 0
    ) {
      return null;
    }

    const linePoint = this.positionAtS(distanceAlongTrackM);
    const useHeight = previousY !== undefined && currentY !== undefined;
    const tangentLength = useHeight
      ? Math.hypot(linePoint.tx, linePoint.ty, linePoint.tz)
      : Math.hypot(linePoint.tx, linePoint.tz);
    if (tangentLength < 1e-8) return null;
    const tangentX = linePoint.tx / tangentLength;
    const tangentY = useHeight ? linePoint.ty / tangentLength : 0;
    const tangentZ = linePoint.tz / tangentLength;
    const startY = useHeight ? previousY as number : linePoint.y;
    const endY = useHeight ? currentY as number : linePoint.y;

    const previousDistance =
      (previousX - linePoint.x) * tangentX +
      (startY - linePoint.y) * tangentY +
      (previousZ - linePoint.z) * tangentZ;
    const currentDistance =
      (currentX - linePoint.x) * tangentX +
      (endY - linePoint.y) * tangentY +
      (currentZ - linePoint.z) * tangentZ;

    // Directed crossing; a vehicle resting on the line cannot retrigger.
    const crossesForward = previousDistance < -1e-6 && currentDistance >= -1e-6;
    const crossesReverse = previousDistance > 1e-6 && currentDistance <= 1e-6;
    if (
      (direction === 'forward' && !crossesForward) ||
      (direction === 'reverse' && !crossesReverse) ||
      (direction === 'both' && !crossesForward && !crossesReverse)
    ) return null;
    const denominator = currentDistance - previousDistance;
    if (Math.abs(denominator) <= 1e-9) return null;
    const stepFraction = Math.max(0, Math.min(1, -previousDistance / denominator));

    const crossingX = previousX + (currentX - previousX) * stepFraction;
    const crossingY = startY + (endY - startY) * stepFraction;
    const crossingZ = previousZ + (currentZ - previousZ) * stepFraction;
    const offsetX = crossingX - linePoint.x;
    const offsetY = crossingY - linePoint.y;
    const offsetZ = crossingZ - linePoint.z;
    const lateralLengthSq = useHeight
      ? linePoint.nx * linePoint.nx + linePoint.ny * linePoint.ny + linePoint.nz * linePoint.nz
      : linePoint.nx * linePoint.nx + linePoint.nz * linePoint.nz;
    const lateralOffsetM = lateralLengthSq > 1e-8
      ? (
          offsetX * linePoint.nx +
          (useHeight ? offsetY * linePoint.ny : 0) +
          offsetZ * linePoint.nz
        ) / lateralLengthSq
      : 0;
    const allowedLeftWidth = (linePoint.leftWidthM ?? linePoint.width * 0.5) + halfWidthToleranceM;
    const allowedRightWidth = (linePoint.rightWidthM ?? linePoint.width * 0.5) + halfWidthToleranceM;
    if (lateralOffsetM < -allowedLeftWidth || lateralOffsetM > allowedRightWidth) return null;
    const roadHalfWidth = Math.max(allowedLeftWidth, allowedRightWidth);

    const wrappedDistance = ((distanceAlongTrackM % this.totalLengthM) + this.totalLengthM) % this.totalLengthM;
    // Reject a geometrically coincident pass on a different branch of a
    // self-crossing circuit. The crossing point must also project to the
    // expected longitudinal neighbourhood on the indexed centreline.
    const expectedSample = Math.floor((wrappedDistance / this.totalLengthM) * this.samples.length) % this.samples.length;
    const crossingQuery = this.query(crossingX, crossingZ, expectedSample, useHeight ? crossingY : undefined);
    let longitudinalError = crossingQuery.distanceAlongTrackM - wrappedDistance;
    if (longitudinalError > this.totalLengthM * 0.5) longitudinalError -= this.totalLengthM;
    if (longitudinalError < -this.totalLengthM * 0.5) longitudinalError += this.totalLengthM;
    const longitudinalTolerance = Math.max(2, roadHalfWidth * 1.5);
    if (Math.abs(longitudinalError) > longitudinalTolerance) return null;

    return {
      stepFraction,
      distanceAlongTrackM: wrappedDistance,
      lateralOffsetM,
    };
  }

  public crossedLine(
    previousX: number,
    previousZ: number,
    currentX: number,
    currentZ: number,
    distanceAlongTrackM: number,
    direction: 'forward' | 'reverse' | 'both' = 'forward',
    previousY?: number,
    currentY?: number,
    halfWidthToleranceM = 0
  ): TrackLineCrossing | null {
    return this.crossedForwardLine(
      previousX,
      previousZ,
      currentX,
      currentZ,
      distanceAlongTrackM,
      halfWidthToleranceM,
      previousY,
      currentY,
      direction
    );
  }

  public closestCentreline(x: number, z: number, hintIndex?: number, worldY?: number): TrackQueryResult {
    return this.query(x, z, hintIndex, worldY);
  }
}
