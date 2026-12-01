import { SurfaceType, TrackNode, TrackSamplePoint, TrackSpec } from '../types';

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
  const nodes = spec.nodes;
  const n = nodes.length;
  if (n < 4) return [];

  // First dense pass to measure arc length
  const subPerSeg = 24;
  const dense: Array<{
    x: number;
    y: number;
    z: number;
    width: number;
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
        bankingDeg: lerp(n1.bankingDeg, n2.bankingDeg, t),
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
      bankingRad: (lerp(pA.bankingDeg, pB.bankingDeg, alpha) * Math.PI) / 180,
      curvature: 0,
      kerbLeft: alpha < 0.5 ? pA.kerbLeft : pB.kerbLeft,
      kerbRight: alpha < 0.5 ? pA.kerbRight : pB.kerbRight,
      runoffLeft: alpha < 0.5 ? pA.runoffLeft : pB.runoffLeft,
      runoffRight: alpha < 0.5 ? pA.runoffRight : pB.runoffRight,
      targetSpeedMps: 85,
    });
  }

  // Compute tangents, normals, banking, curvature
  const m = samples.length;
  for (let i = 0; i < m; i++) {
    const prev = samples[(i - 1 + m) % m];
    const curr = samples[i];
    const next = samples[(i + 1) % m];

    let tx = next.x - prev.x;
    let ty = next.y - prev.y;
    let tz = next.z - prev.z;
    const tLen = Math.hypot(tx, ty, tz) || 1;
    tx /= tLen;
    ty /= tLen;
    tz /= tLen;

    // Flat right vector: cross(tangent, worldUp(0,1,0)) = (-tz, 0, tx) or (tz, 0, -tx)
    // Using right = normalize(tangent x (0,1,0)):
    // tangent x (0,1,0) = (-tz, 0, tx) ->Wait: (ty*0 - tz*1, tz*0 - tx*0, tx*1 - ty*0) = (-tz, 0, tx)
    let rx = -tz;
    let ry = 0;
    let rz = tx;
    const rLen = Math.hypot(rx, rz) || 1;
    rx /= rLen;
    rz /= rLen;

    // Unbanked surface up = right x tangent
    const ux0 = ry * tz - rz * ty;
    const uy0 = rz * tx - rx * tz;
    const uz0 = rx * ty - ry * tx;

    // Apply banking around tangent axis
    const cb = Math.cos(curr.bankingRad);
    const sb = Math.sin(curr.bankingRad);
    curr.tx = tx;
    curr.ty = ty;
    curr.tz = tz;
    curr.nx = rx * cb + ux0 * sb;
    curr.ny = ry * cb + uy0 * sb;
    curr.nz = rz * cb + uz0 * sb;
    curr.ux = ux0 * cb - rx * sb;
    curr.uy = uy0 * cb - ry * sb;
    curr.uz = uz0 * cb - rz * sb;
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

export interface TrackQueryResult {
  sampleIndex: number;
  segmentIndex: number;
  point: TrackSamplePoint;
  distanceAlongTrackM: number;
  lateralOffsetM: number; // positive = right of centreline, negative = left
  groundY: number;
  surface: SurfaceType;
  offTrack: boolean;
  inPitLane: boolean;
  kerbBumpHeightM: number;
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
    bankingRad: lerp(a.bankingRad, b.bankingRad, t),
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
export class TrackSpatialIndex {
  public readonly spec: TrackSpec;
  public readonly samples: TrackSamplePoint[];
  public readonly totalLengthM: number;

  private readonly isSkidpad: boolean;
  private readonly cellSizeM = 64;
  private readonly segmentCells = new Map<string, number[]>();
  private readonly visitedSegments: Uint32Array;
  private queryStamp = 0;
  private minCellX = 0;
  private maxCellX = 0;
  private minCellZ = 0;
  private maxCellZ = 0;

  constructor(spec: TrackSpec) {
    this.spec = spec;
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

    this.visitedSegments = new Uint32Array(this.samples.length);
    this.buildSegmentGrid();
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
  public query(x: number, z: number, hintIndex?: number): TrackQueryResult {
    const n = this.samples.length;
    if (n < 2 || !Number.isFinite(x) || !Number.isFinite(z)) {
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
    let bestZ = 0;

    const evaluateSegment = (segmentIndex: number): void => {
      if (this.visitedSegments[segmentIndex] === stamp) return;
      this.visitedSegments[segmentIndex] = stamp;

      const a = this.samples[segmentIndex];
      const b = this.samples[(segmentIndex + 1) % n];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const denominator = dx * dx + dz * dz;
      const t = denominator > 1e-10
        ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / denominator))
        : 0;
      const px = a.x + dx * t;
      const pz = a.z + dz * t;
      const ex = x - px;
      const ez = z - pz;
      const distanceSq = ex * ex + ez * ez;
      if (distanceSq < bestDistanceSq) {
        bestDistanceSq = distanceSq;
        bestSegment = segmentIndex;
        bestT = t;
        bestX = px;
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
    const offsetZ = z - bestZ;
    const lateralXZLengthSq = point.nx * point.nx + point.nz * point.nz;
    const lateralOffsetM = lateralXZLengthSq > 1e-8
      ? (offsetX * point.nx + offsetZ * point.nz) / lateralXZLengthSq
      : 0;

    const halfWidth = point.width * 0.5;
    const absoluteLateral = Math.abs(lateralOffsetM);
    const fraction = point.frac;
    const entry = this.spec.pitLaneEntryFrac;
    const exit = this.spec.pitLaneExitFrac;
    const inPitWindow = entry > exit
      ? fraction >= entry || fraction <= exit
      : fraction >= entry && fraction <= exit;
    const inPitLane =
      inPitWindow &&
      lateralOffsetM > halfWidth + 1.2 &&
      lateralOffsetM < halfWidth + 7.5;

    let surface: SurfaceType = 'asphalt';
    let offTrack = false;
    let kerbBumpHeightM = 0;

    if (inPitLane) {
      surface = 'pit';
    } else if (absoluteLateral <= halfWidth) {
      surface = 'asphalt';
    } else if (absoluteLateral <= halfWidth + 1.35) {
      const hasKerb = lateralOffsetM < 0 ? point.kerbLeft : point.kerbRight;
      if (hasKerb) {
        surface = 'kerb';
        // Transitional flat kerb height; replace with authored cross-section profiles.
        kerbBumpHeightM = 0.025;
      }
    } else {
      offTrack = true;
      const runoff = lateralOffsetM < 0 ? point.runoffLeft : point.runoffRight;
      surface = runoff === 'tarmac' ? 'asphalt' : runoff;
    }

    // The same interpolated lateral frame is used by the renderer's road ribbon.
    const clampedLateral = Math.max(
      -halfWidth - 10,
      Math.min(halfWidth + 10, lateralOffsetM)
    );
    const groundY = point.y + clampedLateral * point.ny + kerbBumpHeightM;

    return {
      sampleIndex,
      segmentIndex: bestSegment,
      point,
      distanceAlongTrackM: point.s,
      lateralOffsetM,
      groundY,
      surface,
      offTrack,
      inPitLane,
      kerbBumpHeightM,
    };
  }

  public closestCentreline(x: number, z: number, hintIndex?: number): TrackQueryResult {
    return this.query(x, z, hintIndex);
  }
}
