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
  point: TrackSamplePoint;
  lateralOffsetM: number; // positive = right of centerline, negative = left
  groundY: number;
  surface: SurfaceType;
  offTrack: boolean;
  inPitLane: boolean;
  kerbBumpHeightM: number;
}

export class TrackSpatialIndex {
  public readonly spec: TrackSpec;
  public readonly samples: TrackSamplePoint[];
  public readonly totalLengthM: number;
  private readonly isSkidpad: boolean;

  constructor(spec: TrackSpec) {
    this.spec = spec;
    this.isSkidpad = spec.id === 'skidpad';
    this.samples =
      spec.sampledPoints && spec.sampledPoints.length > 0
        ? spec.sampledPoints
        : buildSampledTrack(spec);
    if (this.samples.length > 0) {
      const last = this.samples[this.samples.length - 1];
      const first = this.samples[0];
      this.totalLengthM =
        last.s + Math.hypot(first.x - last.x, first.y - last.y, first.z - last.z);
    } else {
      this.totalLengthM = spec.lengthMeters || 5000;
    }
  }

  /**
   * Projects world (x, z) onto the track spline. Uses hintIndex for O(1) lookup,
   * falling back to global search if far away.
   */
  public query(x: number, z: number, hintIndex?: number): TrackQueryResult {
    if (this.isSkidpad) {
      return {
        sampleIndex: 0,
        point: this.samples[0],
        lateralOffsetM: Math.hypot(x, z),
        groundY: 0,
        surface: 'asphalt',
        offTrack: false,
        inPitLane: false,
        kerbBumpHeightM: 0,
      };
    }

    const n = this.samples.length;
    let bestIdx = 0;
    let bestDistSq = Infinity;

    if (hintIndex !== undefined && hintIndex >= 0 && hintIndex < n) {
      const window = 35;
      for (let d = -window; d <= window; d++) {
        const idx = (hintIndex + d + n) % n;
        const p = this.samples[idx];
        const dx = x - p.x;
        const dz = z - p.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          bestIdx = idx;
        }
      }
    }

    // Fallback global scan if hint didn't find a point within 45m
    if (bestDistSq > 45 * 45) {
      for (let i = 0; i < n; i++) {
        const p = this.samples[i];
        const dx = x - p.x;
        const dz = z - p.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          bestIdx = i;
        }
      }
    }

    const p = this.samples[bestIdx];
    const dx = x - p.x;
    const dz = z - p.z;
    const lateralOffsetM = dx * p.nx + dz * p.nz;
    const halfW = p.width * 0.5;
    const absLat = Math.abs(lateralOffsetM);

    // Pit lane check along right side near start/finish
    const frac = p.frac;
    const inPitWindow =
      this.spec.pitLaneEntryFrac > this.spec.pitLaneExitFrac
        ? frac >= this.spec.pitLaneEntryFrac || frac <= this.spec.pitLaneExitFrac
        : frac >= this.spec.pitLaneEntryFrac && frac <= this.spec.pitLaneExitFrac;

    const inPitLane =
      inPitWindow && lateralOffsetM > halfW + 1.2 && lateralOffsetM < halfW + 7.5;

    let surface: SurfaceType = 'asphalt';
    let offTrack = false;
    let kerbBumpHeightM = 0;

    if (inPitLane) {
      surface = 'pit';
    } else if (absLat <= halfW) {
      surface = 'asphalt';
    } else if (absLat <= halfW + 1.35) {
      const hasKerb = lateralOffsetM < 0 ? p.kerbLeft : p.kerbRight;
      if (hasKerb) {
        surface = 'kerb';
        // Sawtooth kerb height oscillation along track arc length
        const wave = Math.sin(p.s * 7.5);
        kerbBumpHeightM = wave > 0 ? 0.024 * wave : 0;
      } else {
        surface = 'asphalt';
      }
    } else {
      offTrack = true;
      const runoff = lateralOffsetM < 0 ? p.runoffLeft : p.runoffRight;
      surface = runoff === 'tarmac' ? 'asphalt' : runoff;
    }

    // Ground height follows track surface slope & banking, flattening beyond runoff
    const clampedLat = Math.max(-halfW - 10, Math.min(halfW + 10, lateralOffsetM));
    const groundY = p.y + clampedLat * Math.sin(p.bankingRad) + kerbBumpHeightM;

    return {
      sampleIndex: bestIdx,
      point: p,
      lateralOffsetM,
      groundY,
      surface,
      offTrack,
      inPitLane,
      kerbBumpHeightM,
    };
  }
}
