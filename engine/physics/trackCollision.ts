import type { TrackQueryResult } from './trackSpatial';
import { resolveStaticContact, type StaticContactResult, type RigidBodyState } from './rigidBody';
import { TRACKSIDE_BARRIER_OFFSET_FROM_ROAD_M } from './trackSpatial';

export const DEFAULT_VEHICLE_BARRIER_PROXY_HALF_WIDTH_M = 0.95;

export interface TracksideBarrierProxyOptions {
  vehicleHalfWidthM?: number;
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
 * same offset and a narrow vehicle half-width proxy so collision and visible
 * legacy walls share a location. It is deliberately not advertised as a
 * surveyed track obstacle or a full vehicle-body collision shape.
 */
export function resolveTracksideBarrierProxyContact(
  body: RigidBodyState,
  query: TrackQueryResult,
  options: TracksideBarrierProxyOptions = {}
): StaticContactResult | null {
  const halfWidth = options.vehicleHalfWidthM ?? DEFAULT_VEHICLE_BARRIER_PROXY_HALF_WIDTH_M;
  const barrierOffset = options.barrierOffsetFromRoadM ?? TRACKSIDE_BARRIER_OFFSET_FROM_ROAD_M;
  const barrierHeight = options.barrierHeightM ?? 1.1;
  if (
    !Number.isFinite(halfWidth) || halfWidth <= 0 ||
    !Number.isFinite(barrierOffset) || barrierOffset < 0 ||
    !Number.isFinite(barrierHeight) || barrierHeight <= 0
  ) {
    throw new RangeError('Trackside barrier proxy dimensions must be finite and positive');
  }

  const lateral = query.lateralOffsetM;
  if (!Number.isFinite(lateral) || !Number.isFinite(query.point.width) || query.point.width <= 0) {
    return null;
  }

  const roadHalfWidth = query.point.width * 0.5;
  const barrierLateral = roadHalfWidth + barrierOffset;
  const penetrationM = Math.abs(lateral) + halfWidth - barrierLateral;
  if (penetrationM <= 0) return null;

  const horizontalLateralLength = Math.hypot(query.point.nx, query.point.nz);
  if (horizontalLateralLength < 1e-8) return null;

  const side = lateral >= 0 ? 1 : -1;
  const outwardX = side * query.point.nx / horizontalLateralLength;
  const outwardZ = side * query.point.nz / horizontalLateralLength;
  const inwardNormal = { x: -outwardX, y: 0, z: -outwardZ };

  // Contact lies on the car-side proxy, slightly above the sprung-mass CG.
  // Its lever arm creates angular response for an off-axis wall impact.
  const pointWorld = {
    x: body.positionWorld.x + outwardX * halfWidth,
    y: body.positionWorld.y + 0.45,
    z: body.positionWorld.z + outwardZ * halfWidth,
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
