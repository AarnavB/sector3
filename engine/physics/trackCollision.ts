import type { TrackQueryResult } from './trackSpatial';
import { resolveStaticContact, type StaticContactResult, type RigidBodyState } from './rigidBody';
import { TRACKSIDE_BARRIER_OFFSET_FROM_ROAD_M } from './trackSpatial';
import { dot } from './vector3';
import { rotateVector } from './quaternion';

export const DEFAULT_VEHICLE_BARRIER_PROXY_HALF_WIDTH_M = 0.95;
export const DEFAULT_VEHICLE_BARRIER_PROXY_HALF_LENGTH_M = 2.8;
export const DEFAULT_VEHICLE_BARRIER_PROXY_CONTACT_HEIGHT_M = 0.25;

export interface TracksideBarrierProxyOptions {
  vehicleHalfWidthM?: number;
  vehicleHalfLengthM?: number;
  contactHeightM?: number;
  barrierOffsetFromRoadM?: number;
  barrierHeightM?: number;
  restitution?: number;
  friction?: number;
}

/**
 * Provisional single-contact proxy for the legacy continuous wall strip.
 *
 * The current circuit format does not yet author barrier segments, barrier
 * heights, material classes or collision meshes. The renderer places its
 * generic continuous wall at road half-width + 14.5m. This adapter uses that
 * same offset and an oriented 2D car-body support proxy so collision and visible
 * legacy walls share a location. The proxy approximates body length/width but
 * is not a full convex hull, wheel/wing collision model or surveyed obstacle.
 */
export function resolveTracksideBarrierProxyContact(
  body: RigidBodyState,
  query: TrackQueryResult,
  options: TracksideBarrierProxyOptions = {}
): StaticContactResult | null {
  const halfWidth = options.vehicleHalfWidthM ?? DEFAULT_VEHICLE_BARRIER_PROXY_HALF_WIDTH_M;
  const halfLength = options.vehicleHalfLengthM ?? DEFAULT_VEHICLE_BARRIER_PROXY_HALF_LENGTH_M;
  const contactHeight = options.contactHeightM ?? DEFAULT_VEHICLE_BARRIER_PROXY_CONTACT_HEIGHT_M;
  const barrierOffset = options.barrierOffsetFromRoadM ?? TRACKSIDE_BARRIER_OFFSET_FROM_ROAD_M;
  const barrierHeight = options.barrierHeightM ?? 1.1;
  if (
    !Number.isFinite(halfWidth) || halfWidth <= 0 ||
    !Number.isFinite(halfLength) || halfLength <= 0 ||
    !Number.isFinite(contactHeight) ||
    !Number.isFinite(barrierOffset) || barrierOffset < 0 ||
    !Number.isFinite(barrierHeight) || barrierHeight <= 0
  ) {
    throw new RangeError('Trackside barrier proxy dimensions must be finite and positive');
  }

  const lateral = query.lateralOffsetM;
  if (!Number.isFinite(lateral) || !Number.isFinite(query.point.width) || query.point.width <= 0) {
    return null;
  }

  const roadHalfWidth = query.lateralOffsetM < 0
    ? query.point.leftWidthM ?? query.point.width * 0.5
    : query.point.rightWidthM ?? query.point.width * 0.5;
  const barrierLateral = roadHalfWidth + barrierOffset;
  const horizontalLateralLength = Math.hypot(query.point.nx, query.point.nz);
  if (horizontalLateralLength < 1e-8) return null;

  const side = lateral >= 0 ? 1 : -1;
  const outward = {
    x: side * query.point.nx / horizontalLateralLength,
    y: 0,
    z: side * query.point.nz / horizontalLateralLength,
  };
  const inwardNormal = { x: -outward.x, y: 0, z: -outward.z };

  // Compute the support extent of a yawed 2D vehicle-body proxy along the
  // track lateral axis. This accounts for a nose/tail corner striking the wall.
  const bodyLeftWorld = rotateVector(body.orientationBodyToWorld, { x: 1, y: 0, z: 0 });
  const bodyForwardWorld = rotateVector(body.orientationBodyToWorld, { x: 0, y: 0, z: 1 });
  const leftProjection = dot(bodyLeftWorld, outward);
  const forwardProjection = dot(bodyForwardWorld, outward);
  const projectedHalfExtent =
    Math.abs(leftProjection) * halfWidth +
    Math.abs(forwardProjection) * halfLength;
  const penetrationM = Math.abs(lateral) + projectedHalfExtent - barrierLateral;
  if (penetrationM <= 0) return null;

  const bodyContactX =
    Math.abs(leftProjection) > 1e-6 ? Math.sign(leftProjection) * halfWidth : 0;
  const bodyContactZ =
    Math.abs(forwardProjection) > 1e-6 ? Math.sign(forwardProjection) * halfLength : 0;
  const contactOffsetWorld = rotateVector(body.orientationBodyToWorld, {
    x: bodyContactX,
    y: contactHeight,
    z: bodyContactZ,
  });
  const pointWorld = {
    x: body.positionWorld.x + contactOffsetWorld.x,
    y: body.positionWorld.y + contactOffsetWorld.y,
    z: body.positionWorld.z + contactOffsetWorld.z,
  };
  // The legacy renderer's wall spans from centreline height - 0.05m to its
  // configured top. Reject proxy contacts where this representative body-side
  // point is clearly above or below that vertical interval.
  const wallBaseY = query.point.y - 0.05;
  const wallTopY = query.point.y + barrierHeight;
  if (pointWorld.y < wallBaseY || pointWorld.y > wallTopY) return null;

  return resolveStaticContact(body, {
    pointWorld,
    normalWorld: inwardNormal,
    penetrationM,
    restitution: options.restitution ?? 0.04,
    friction: options.friction ?? 0.6,
    correctionFraction: 0.25,
    maxCorrectionM: 0.05,
    penetrationSlopM: 0.003,
  });
}
