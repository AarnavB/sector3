/** SI vector helpers used by the physics core. No renderer dependencies. */
export interface Vector3 {
  x: number;
  y: number;
  z: number;
}

export const ZERO_VECTOR: Vector3 = { x: 0, y: 0, z: 0 };

export function vec3(x = 0, y = 0, z = 0): Vector3 {
  return { x, y, z };
}

export function add(a: Vector3, b: Vector3): Vector3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function subtract(a: Vector3, b: Vector3): Vector3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function scale(v: Vector3, scalar: number): Vector3 {
  return { x: v.x * scalar, y: v.y * scalar, z: v.z * scalar };
}

export function dot(a: Vector3, b: Vector3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function cross(a: Vector3, b: Vector3): Vector3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function magnitude(v: Vector3): number {
  return Math.hypot(v.x, v.y, v.z);
}

export function normalize(v: Vector3): Vector3 {
  const length = magnitude(v);
  return length > 1e-12 && Number.isFinite(length) ? scale(v, 1 / length) : ZERO_VECTOR;
}

export function isFiniteVector(v: Vector3): boolean {
  return Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
}

export function clampMagnitude(v: Vector3, maxMagnitude: number): Vector3 {
  const length = magnitude(v);
  return length > maxMagnitude && length > 0 ? scale(v, maxMagnitude / length) : v;
}
