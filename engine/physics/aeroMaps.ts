import { AeroRideHeightMap } from '../types';

export interface AeroRideHeightMapSample {
  frontDownforceAreaM2: number;
  rearDownforceAreaM2: number;
}

// Map definitions are vehicle configuration and are expected to be immutable after startup.
const mapValidationCache = new WeakMap<AeroRideHeightMap, boolean>();
const MAX_MAP_RIDE_HEIGHT_MM = 500;
const MAX_MAP_EFFECTIVE_AREA_M2 = 25;

function isStrictlyIncreasingFinite(axis: number[]): boolean {
  if (
    axis.length < 2 ||
    axis.some((value) => !Number.isFinite(value) || value < 0 || value > MAX_MAP_RIDE_HEIGHT_MM)
  ) return false;
  for (let i = 1; i < axis.length; i++) {
    if (axis[i] <= axis[i - 1]) return false;
  }
  return true;
}

/** Validates a map once at configuration boundaries, not on every physics operation. */
export function validateAeroRideHeightMap(map: AeroRideHeightMap): boolean {
  const cached = mapValidationCache.get(map);
  if (cached !== undefined) return cached;
  const frontCount = map.frontRideHeightMm.length;
  const rearCount = map.rearRideHeightMm.length;
  const validAxes =
    isStrictlyIncreasingFinite(map.frontRideHeightMm) &&
    isStrictlyIncreasingFinite(map.rearRideHeightMm);
  const validGrid = (grid: number[][]): boolean =>
    grid.length === frontCount &&
    grid.every((row) => row.length === rearCount && row.every(
      (value) => Number.isFinite(value) && value >= 0 && value <= MAX_MAP_EFFECTIVE_AREA_M2
    ));
  const valid = validAxes && validGrid(map.frontDownforceAreaM2) && validGrid(map.rearDownforceAreaM2);
  mapValidationCache.set(map, valid);
  return valid;
}

function interval(axis: number[], value: number): [number, number, number] {
  const bounded = Math.max(axis[0], Math.min(axis[axis.length - 1], value));
  let low = 0;
  let high = axis.length - 1;
  while (high - low > 1) {
    const mid = (low + high) >>> 1;
    if (axis[mid] <= bounded) low = mid;
    else high = mid;
  }
  const span = axis[high] - axis[low];
  return [low, high, span > 0 ? (bounded - axis[low]) / span : 0];
}

function bilinear(
  grid: number[][],
  front: [number, number, number],
  rear: [number, number, number]
): number {
  const [f0, f1, ft] = front;
  const [r0, r1, rt] = rear;
  const a = grid[f0][r0] + (grid[f1][r0] - grid[f0][r0]) * ft;
  const b = grid[f0][r1] + (grid[f1][r1] - grid[f0][r1]) * ft;
  return Math.max(0, a + (b - a) * rt);
}

/**
 * Bilinear interpolation in front/rear ride height. Out-of-range values clamp
 * to the nearest edge, avoiding extrapolation spikes at map boundaries.
 */
export function interpolateAeroRideHeightMap(
  map: AeroRideHeightMap,
  frontRideHeightMm: number,
  rearRideHeightMm: number
): AeroRideHeightMapSample | null {
  if (
    !Number.isFinite(frontRideHeightMm) ||
    !Number.isFinite(rearRideHeightMm) ||
    !validateAeroRideHeightMap(map)
  ) {
    return null;
  }
  const front = interval(map.frontRideHeightMm, frontRideHeightMm);
  const rear = interval(map.rearRideHeightMm, rearRideHeightMm);
  const frontArea = bilinear(map.frontDownforceAreaM2, front, rear);
  const rearArea = bilinear(map.rearDownforceAreaM2, front, rear);
  if (![frontArea, rearArea].every(Number.isFinite)) return null;
  return { frontDownforceAreaM2: frontArea, rearDownforceAreaM2: rearArea };
}
