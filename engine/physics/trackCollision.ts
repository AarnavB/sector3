import type { CanonicalTrackLayout, TrackObstacleSegment } from '../types';
import type { TrackQueryResult } from './trackSpatial';
import { resolveStaticContact, type StaticContactResult, type RigidBodyState } from './rigidBody';
import { TRACKSIDE_BARRIER_OFFSET_FROM_ROAD_M } from './trackSpatial';
import { cross, dot, magnitude, normalize } from './vector3';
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


export interface CanonicalObstacleContactResult {
  obstacleId: string;
  contact: StaticContactResult;
}

interface CompiledObstacle {
  source: TrackObstacleSegment;
  center: { x: number; y: number; z: number };
  longAxis: { x: number; y: number; z: number };
  upAxis: { x: number; y: number; z: number };
  normalAxis: { x: number; y: number; z: number };
  halfLengthM: number;
  halfHeightM: number;
  halfThicknessM: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface ObbContact {
  normalWorld: { x: number; y: number; z: number };
  pointWorld: { x: number; y: number; z: number };
  penetrationM: number;
}

/**
 * Immutable broadphase for authored canonical obstacle segments.
 *
 * Each obstacle is compiled into a vertical oriented box whose longitudinal
 * axis follows the authored segment. A 3D separating-axis test checks that box
 * against an oriented vehicle-body proxy. The proxy is deliberately configurable
 * and is not a substitute for detailed wheel, wing or suspension-arm collision
 * shapes. Multiple obstacle contacts are resolved sequentially with the rigid
 * body impulse solver.
 */
export class CanonicalTrackObstacleIndex {
  private readonly cellSizeM = 40;
  private readonly obstacles: CompiledObstacle[];
  private readonly cells = new Map<string, number[]>();
  private readonly visited: Uint32Array;
  private stamp = 0;
  private readonly candidateIndices: number[] = [];

  constructor(layout?: CanonicalTrackLayout | null) {
    this.obstacles = (layout?.obstacles ?? []).map((source) => {
      const dx = source.end.x - source.start.x;
      const dz = source.end.z - source.start.z;
      const horizontalLength = Math.hypot(dx, dz);
      if (horizontalLength < 1e-4) {
        throw new Error('Obstacle "' + source.id + '" must have non-zero horizontal length');
      }
      const longAxis = { x: dx / horizontalLength, y: 0, z: dz / horizontalLength };
      const upAxis = { x: 0, y: 1, z: 0 };
      const normalAxis = normalize(cross(upAxis, longAxis));
      const center = {
        x: (source.start.x + source.end.x) * 0.5,
        y: (source.start.y + source.end.y) * 0.5 + source.heightM * 0.5,
        z: (source.start.z + source.end.z) * 0.5,
      };
      const halfThicknessM = source.thicknessM * 0.5;
      const halfLengthM = horizontalLength * 0.5;
      const halfHeightM = source.heightM * 0.5;
      const extentX =
        Math.abs(longAxis.x) * halfLengthM +
        Math.abs(normalAxis.x) * halfThicknessM;
      const extentZ =
        Math.abs(longAxis.z) * halfLengthM +
        Math.abs(normalAxis.z) * halfThicknessM;
      return {
        source,
        center,
        longAxis,
        upAxis,
        normalAxis,
        halfLengthM,
        halfHeightM,
        halfThicknessM,
        minX: Math.min(source.start.x, source.end.x) - halfThicknessM,
        maxX: Math.max(source.start.x, source.end.x) + halfThicknessM,
        minZ: Math.min(source.start.z, source.end.z) - halfThicknessM,
        maxZ: Math.max(source.start.z, source.end.z) + halfThicknessM,
      };
    });
    this.visited = new Uint32Array(this.obstacles.length);
    this.buildGrid();
  }

  public get obstacleCount(): number {
    return this.obstacles.length;
  }

  private key(x: number, z: number): string {
    return String(x) + ':' + String(z);
  }

  private buildGrid(): void {
    for (let i = 0; i < this.obstacles.length; i++) {
      const obstacle = this.obstacles[i];
      const minCellX = Math.floor(obstacle.minX / this.cellSizeM);
      const maxCellX = Math.floor(obstacle.maxX / this.cellSizeM);
      const minCellZ = Math.floor(obstacle.minZ / this.cellSizeM);
      const maxCellZ = Math.floor(obstacle.maxZ / this.cellSizeM);
      for (let x = minCellX; x <= maxCellX; x++) {
        for (let z = minCellZ; z <= maxCellZ; z++) {
          const key = this.key(x, z);
          const list = this.cells.get(key);
          if (list) list.push(i);
          else this.cells.set(key, [i]);
        }
      }
    }
  }

  private gatherCandidates(body: RigidBodyState, halfWidthM: number, halfLengthM: number): void {
    this.candidateIndices.length = 0;
    if (this.obstacles.length === 0) return;
    this.stamp = (this.stamp + 1) >>> 0;
    if (this.stamp === 0) {
      this.visited.fill(0);
      this.stamp = 1;
    }
    const radius = Math.hypot(halfWidthM, halfLengthM) + 1;
    const minCellX = Math.floor((body.positionWorld.x - radius) / this.cellSizeM);
    const maxCellX = Math.floor((body.positionWorld.x + radius) / this.cellSizeM);
    const minCellZ = Math.floor((body.positionWorld.z - radius) / this.cellSizeM);
    const maxCellZ = Math.floor((body.positionWorld.z + radius) / this.cellSizeM);
    for (let x = minCellX; x <= maxCellX; x++) {
      for (let z = minCellZ; z <= maxCellZ; z++) {
        const list = this.cells.get(this.key(x, z));
        if (!list) continue;
        for (let j = 0; j < list.length; j++) {
          const index = list[j];
          if (this.visited[index] === this.stamp) continue;
          this.visited[index] = this.stamp;
          this.candidateIndices.push(index);
        }
      }
    }
  }

  private testObbContact(
    body: RigidBodyState,
    obstacle: CompiledObstacle,
    halfWidthM: number,
    halfHeightM: number,
    halfLengthM: number
  ): ObbContact | null {
    const carAxes = [
      normalize(rotateVector(body.orientationBodyToWorld, { x: 1, y: 0, z: 0 })),
      normalize(rotateVector(body.orientationBodyToWorld, { x: 0, y: 1, z: 0 })),
      normalize(rotateVector(body.orientationBodyToWorld, { x: 0, y: 0, z: 1 })),
    ];
    const carExtents = [halfWidthM, halfHeightM, halfLengthM];
    const obstacleAxes = [obstacle.longAxis, obstacle.upAxis, obstacle.normalAxis];
    const obstacleExtents = [
      obstacle.halfLengthM,
      obstacle.halfHeightM,
      obstacle.halfThicknessM,
    ];
    const delta = {
      x: body.positionWorld.x - obstacle.center.x,
      y: body.positionWorld.y - obstacle.center.y,
      z: body.positionWorld.z - obstacle.center.z,
    };

    const candidateAxes: Array<{ x: number; y: number; z: number }> = [
      ...carAxes,
      ...obstacleAxes,
    ];
    for (const carAxis of carAxes) {
      for (const obstacleAxis of obstacleAxes) {
        const axis = cross(carAxis, obstacleAxis);
        if (magnitude(axis) > 1e-6) candidateAxes.push(normalize(axis));
      }
    }

    let minimumPenetration = Infinity;
    let contactNormal = { x: 0, y: 0, z: 0 };
    for (const rawAxis of candidateAxes) {
      const axis = normalize(rawAxis);
      const distance = dot(delta, axis);
      let carRadius = 0;
      let obstacleRadius = 0;
      for (let i = 0; i < 3; i++) {
        carRadius += Math.abs(dot(carAxes[i], axis)) * carExtents[i];
        obstacleRadius += Math.abs(dot(obstacleAxes[i], axis)) * obstacleExtents[i];
      }
      const penetration = carRadius + obstacleRadius - Math.abs(distance);
      if (penetration <= 0) return null;
      if (penetration < minimumPenetration) {
        minimumPenetration = penetration;
        const sign = distance >= 0 ? 1 : -1;
        contactNormal = {
          x: axis.x * sign,
          y: axis.y * sign,
          z: axis.z * sign,
        };
      }
    }

    if (!Number.isFinite(minimumPenetration) || minimumPenetration <= 0) return null;

    // Support point on the vehicle's side facing the obstacle. Near-zero
    // projections do not force an arbitrary corner, reducing false yaw torque.
    const pointWorld = { ...body.positionWorld };
    for (let i = 0; i < 3; i++) {
      const projection = dot(carAxes[i], contactNormal);
      if (Math.abs(projection) < 1e-6) continue;
      const amount = -Math.sign(projection) * carExtents[i];
      pointWorld.x += carAxes[i].x * amount;
      pointWorld.y += carAxes[i].y * amount;
      pointWorld.z += carAxes[i].z * amount;
    }

    return {
      normalWorld: contactNormal,
      pointWorld,
      penetrationM: minimumPenetration,
    };
  }

  /**
   * Resolve nearby authored obstacle contacts. Returns the applied contacts for
   * diagnostics; returns an empty list when the layout has no nearby obstacles.
   */
  public resolveContacts(
    body: RigidBodyState,
    options: {
      vehicleHalfWidthM?: number;
      vehicleHalfHeightM?: number;
      vehicleHalfLengthM?: number;
      maxContacts?: number;
    } = {}
  ): CanonicalObstacleContactResult[] {
    const halfWidth = options.vehicleHalfWidthM ?? 0.98;
    const halfHeight = options.vehicleHalfHeightM ?? 0.58;
    const halfLength = options.vehicleHalfLengthM ?? 2.8;
    const maxContacts = Math.max(1, Math.min(6, Math.floor(options.maxContacts ?? 3)));
    if (![halfWidth, halfHeight, halfLength].every((value) => Number.isFinite(value) && value > 0)) {
      throw new RangeError('Vehicle obstacle proxy dimensions must be finite and positive');
    }
    this.gatherCandidates(body, halfWidth, halfLength);
    if (this.candidateIndices.length === 0) return [];

    const results: CanonicalObstacleContactResult[] = [];
    // Resolve at most a small number of distinct obstacle contacts per 240 Hz
    // step to avoid unbounded solver work in barrier corners.
    for (let j = 0; j < this.candidateIndices.length && results.length < maxContacts; j++) {
      const obstacle = this.obstacles[this.candidateIndices[j]];
      const contact = this.testObbContact(body, obstacle, halfWidth, halfHeight, halfLength);
      if (!contact) continue;
      const result = resolveStaticContact(body, {
        pointWorld: contact.pointWorld,
        normalWorld: contact.normalWorld,
        penetrationM: contact.penetrationM,
        restitution: obstacle.source.restitution,
        friction: obstacle.source.friction,
        correctionFraction: 0.25,
        maxCorrectionM: 0.08,
        penetrationSlopM: 0.003,
      });
      if (result.applied) {
        results.push({
          obstacleId: obstacle.source.id,
          contact: result,
        });
      }
    }
    return results;
  }
}
