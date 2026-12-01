import type {
  TrackCanonicalCentrelinePoint,
  TrackPitBoxDefinition,
  TrackPitLaneGeometry,
} from '../types';

/**
 * Returns the connected driveable pit route in travel order:
 * main track -> entry connector -> pit lane -> exit connector -> main track.
 * Connector endpoint continuity is enforced by validateCanonicalTrackLayout.
 */
export function getPitLaneRouteCentreline(
  pitLane: TrackPitLaneGeometry
): TrackCanonicalCentrelinePoint[] {
  return [
    // The duplicated connector/lane junctions use the pit-lane endpoint's
    // cross-section and surface metadata, rather than blending connector defaults
    // into the pit lane at the first/last physical sample.
    ...pitLane.entryConnector.centreline.slice(0, -1),
    ...pitLane.centreline,
    ...pitLane.exitConnector.centreline.slice(1),
  ];
}


export interface PitBoxWorldPose {
  center: { x: number; y: number; z: number };
  forward: { x: number; y: number; z: number };
  right: { x: number; y: number; z: number };
  normal: { x: number; y: number; z: number };
}

function unit(x: number, y: number, z: number): { x: number; y: number; z: number } {
  const length = Math.hypot(x, y, z);
  return length > 1e-9
    ? { x: x / length, y: y / length, z: z / length }
    : { x: 0, y: 1, z: 0 };
}

/** Resolve a pit-box rectangle from the same authored pit centreline used by physics. */
export function getPitBoxWorldPose(
  pitLane: TrackPitLaneGeometry,
  pitBox: TrackPitBoxDefinition
): PitBoxWorldPose {
  const points = pitLane.centreline;
  let totalLengthM = 0;
  const segmentLengths: number[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const length = Math.hypot(
      points[i + 1].x - points[i].x,
      points[i + 1].y - points[i].y,
      points[i + 1].z - points[i].z
    );
    segmentLengths.push(length);
    totalLengthM += length;
  }

  let target = Math.max(0, Math.min(1, pitBox.distanceFraction)) * totalLengthM;
  let segmentIndex = Math.max(0, points.length - 2);
  for (let i = 0; i < segmentLengths.length; i++) {
    segmentIndex = i;
    if (target <= segmentLengths[i] || i === segmentLengths.length - 1) break;
    target -= segmentLengths[i];
  }
  const a = points[segmentIndex];
  const b = points[segmentIndex + 1];
  const segmentLength = segmentLengths[segmentIndex] || 1;
  const t = Math.max(0, Math.min(1, target / segmentLength));
  const px = a.x + (b.x - a.x) * t;
  const py = a.y + (b.y - a.y) * t;
  const pz = a.z + (b.z - a.z) * t;
  const tangent = unit(b.x - a.x, b.y - a.y, b.z - a.z);
  const yaw = pitBox.headingOffsetRad;
  const forward = unit(
    tangent.x * Math.cos(yaw) + tangent.z * Math.sin(yaw),
    tangent.y,
    tangent.z * Math.cos(yaw) - tangent.x * Math.sin(yaw)
  );
  const unbankedRight = unit(-forward.z, 0, forward.x);
  const baseUp = unit(
    unbankedRight.y * forward.z - unbankedRight.z * forward.y,
    unbankedRight.z * forward.x - unbankedRight.x * forward.z,
    unbankedRight.x * forward.y - unbankedRight.y * forward.x
  );
  const tilt = (a.bankingRad + a.camberRad) * (1 - t) +
    (b.bankingRad + b.camberRad) * t;
  const c = Math.cos(tilt);
  const s = Math.sin(tilt);
  const right = unit(
    unbankedRight.x * c + baseUp.x * s,
    unbankedRight.y * c + baseUp.y * s,
    unbankedRight.z * c + baseUp.z * s
  );
  const normal = unit(
    baseUp.x * c - unbankedRight.x * s,
    baseUp.y * c - unbankedRight.y * s,
    baseUp.z * c - unbankedRight.z * s
  );
  return {
    center: {
      x: px + right.x * pitBox.lateralOffsetM + normal.x * 0.025,
      y: py + right.y * pitBox.lateralOffsetM + normal.y * 0.025,
      z: pz + right.z * pitBox.lateralOffsetM + normal.z * 0.025,
    },
    forward,
    right,
    normal,
  };
}
