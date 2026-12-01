import { Vector3, cross, normalize, scale } from './vector3';

/** Quaternion rotating vectors from the vehicle body frame into world space. */
export interface Quaternion {
  x: number;
  y: number;
  z: number;
  w: number;
}

export function identityQuaternion(): Quaternion {
  return { x: 0, y: 0, z: 0, w: 1 };
}

export function normalizeQuaternion(q: Quaternion): Quaternion {
  const length = Math.hypot(q.x, q.y, q.z, q.w);
  if (!Number.isFinite(length) || length < 1e-12) return identityQuaternion();
  return { x: q.x / length, y: q.y / length, z: q.z / length, w: q.w / length };
}

export function multiplyQuaternions(a: Quaternion, b: Quaternion): Quaternion {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}

export function conjugateQuaternion(q: Quaternion): Quaternion {
  return { x: -q.x, y: -q.y, z: -q.z, w: q.w };
}

export function quaternionFromAxisAngle(axis: Vector3, angleRad: number): Quaternion {
  const unitAxis = normalize(axis);
  if (Math.hypot(unitAxis.x, unitAxis.y, unitAxis.z) < 1e-12) return identityQuaternion();
  const half = angleRad * 0.5;
  const s = Math.sin(half);
  return normalizeQuaternion({
    x: unitAxis.x * s,
    y: unitAxis.y * s,
    z: unitAxis.z * s,
    w: Math.cos(half),
  });
}

/** Rotate a body-frame vector into world space. */
export function rotateVector(qInput: Quaternion, v: Vector3): Vector3 {
  const q = normalizeQuaternion(qInput);
  const qv = { x: q.x, y: q.y, z: q.z };
  const t = scale(cross(qv, v), 2);
  const c = cross(qv, t);
  return {
    x: v.x + q.w * t.x + c.x,
    y: v.y + q.w * t.y + c.y,
    z: v.z + q.w * t.z + c.z,
  };
}

/** Rotate a world-frame vector into vehicle body coordinates. */
export function inverseRotateVector(q: Quaternion, v: Vector3): Vector3 {
  return rotateVector(conjugateQuaternion(normalizeQuaternion(q)), v);
}


/**
 * Build body-to-world attitude from the track surface up vector and forward tangent.
 * The resulting body axes are +X left, +Y up, +Z forward.
 */
export function quaternionFromSurfaceBasis(surfaceUp: Vector3, forwardInput: Vector3): Quaternion {
  const up0 = normalize(surfaceUp);
  const forward0 = normalize(forwardInput);
  if (Math.hypot(up0.x, up0.y, up0.z) < 1e-12 ||
      Math.hypot(forward0.x, forward0.y, forward0.z) < 1e-12) {
    return identityQuaternion();
  }
  const right = normalize(cross(up0, forward0));
  const up = normalize(cross(forward0, right));
  const forward = normalize(cross(right, up));

  // Rotation matrix whose columns are the body basis vectors in world space.
  const m00 = right.x, m01 = up.x, m02 = forward.x;
  const m10 = right.y, m11 = up.y, m12 = forward.y;
  const m20 = right.z, m21 = up.z, m22 = forward.z;
  const trace = m00 + m11 + m22;
  let q: Quaternion;
  if (trace > 0) {
    const s = Math.sqrt(trace + 1) * 2;
    q = { w: 0.25 * s, x: (m21 - m12) / s, y: (m02 - m20) / s, z: (m10 - m01) / s };
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    q = { w: (m21 - m12) / s, x: 0.25 * s, y: (m01 + m10) / s, z: (m02 + m20) / s };
  } else if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    q = { w: (m02 - m20) / s, x: (m01 + m10) / s, y: 0.25 * s, z: (m12 + m21) / s };
  } else {
    const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
    q = { w: (m10 - m01) / s, x: (m02 + m20) / s, y: (m12 + m21) / s, z: 0.25 * s };
  }
  return normalizeQuaternion(q);
}

export interface EulerYXZ {
  yaw: number;
  pitch: number;
  roll: number;
}

/**
 * Extract yaw(Y), pitch(X), roll(Z) for the Y-X-Z composition used by Sector3.
 * Euler values are diagnostic projections only; the quaternion remains authoritative.
 */
export function quaternionToEulerYXZ(qInput: Quaternion): EulerYXZ {
  const q = normalizeQuaternion(qInput);
  const { x, y, z, w } = q;
  const r02 = 2 * (x * z + y * w);
  const r10 = 2 * (x * y + z * w);
  const r11 = 1 - 2 * (x * x + z * z);
  const r12 = 2 * (y * z - x * w);
  const r22 = 1 - 2 * (x * x + y * y);
  const sinPitch = Math.max(-1, Math.min(1, -r12));
  const pitch = Math.asin(sinPitch);
  const cosPitch = Math.cos(pitch);

  if (Math.abs(cosPitch) < 1e-7) {
    return {
      yaw: Math.atan2(-2 * (x * z - y * w), 1 - 2 * (y * y + z * z)),
      pitch,
      roll: 0,
    };
  }

  return {
    yaw: Math.atan2(r02, r22),
    pitch,
    roll: Math.atan2(r10, r11),
  };
}
