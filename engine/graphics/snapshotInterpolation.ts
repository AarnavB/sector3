import type { CarPhysicsSnapshot } from '../types';

/**
 * The render thread consumes a deliberately small, interpolated view of the
 * physics state. The simulation snapshot itself remains immutable and is still
 * used by the HUD, audio and force-feedback paths.
 */
export type RenderTrafficCar = CarPhysicsSnapshot['trafficCars'][number];

export type RenderSnapshot = Pick<
  CarPhysicsSnapshot,
  | 'pos'
  | 'quat'
  | 'speedKph'
  | 'frontWheelSteerRad'
  | 'wheelRotationsRad'
  | 'steerWheelAngleRad'
  | 'drsActive'
  | 'activeAeroXMode'
  | 'bottomingIntensity'
  | 'simTime'
  | 'tireScrubIntensity'
  | 'trackProgressFrac'
> & {
  trafficCars: RenderTrafficCar[];
};

export interface SnapshotHistory {
  previous: CarPhysicsSnapshot | null;
  current: CarPhysicsSnapshot | null;
  previousReceivedAtMs: number;
  currentReceivedAtMs: number;
}

export function createSnapshotHistory(): SnapshotHistory {
  return {
    previous: null,
    current: null,
    previousReceivedAtMs: 0,
    currentReceivedAtMs: 0,
  };
}

export function createRenderSnapshot(snapshot: CarPhysicsSnapshot): RenderSnapshot {
  return {
    pos: [...snapshot.pos] as [number, number, number],
    quat: [...snapshot.quat] as [number, number, number, number],
    speedKph: snapshot.speedKph,
    frontWheelSteerRad: snapshot.frontWheelSteerRad,
    wheelRotationsRad: [...snapshot.wheelRotationsRad] as [number, number, number, number],
    steerWheelAngleRad: snapshot.steerWheelAngleRad,
    drsActive: snapshot.drsActive,
    activeAeroXMode: snapshot.activeAeroXMode,
    bottomingIntensity: snapshot.bottomingIntensity,
    simTime: snapshot.simTime,
    tireScrubIntensity: snapshot.tireScrubIntensity,
    trackProgressFrac: snapshot.trackProgressFrac,
    trafficCars: snapshot.trafficCars.map((car) => ({
      ...car,
      pos: [...car.pos] as [number, number, number],
      quat: [...car.quat] as [number, number, number, number],
    })),
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function lerp(a: number, b: number, alpha: number): number {
  return a + (b - a) * alpha;
}

function lerpAngle(a: number, b: number, alpha: number): number {
  const tau = Math.PI * 2;
  const delta = ((b - a + Math.PI) % tau + tau) % tau - Math.PI;
  return a + delta * alpha;
}

function lerpUnitInterval(a: number, b: number, alpha: number): number {
  const delta = ((b - a + 0.5) % 1 + 1) % 1 - 0.5;
  return (a + delta * alpha + 1) % 1;
}

function slerpQuaternion(
  a: [number, number, number, number],
  b: [number, number, number, number],
  alpha: number,
  out: [number, number, number, number]
): void {
  let bx = b[0];
  let by = b[1];
  let bz = b[2];
  let bw = b[3];

  let dot = a[0] * bx + a[1] * by + a[2] * bz + a[3] * bw;
  if (dot < 0) {
    dot = -dot;
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
  }

  if (dot > 0.9995) {
    out[0] = lerp(a[0], bx, alpha);
    out[1] = lerp(a[1], by, alpha);
    out[2] = lerp(a[2], bz, alpha);
    out[3] = lerp(a[3], bw, alpha);
  } else {
    const theta = Math.acos(clamp(dot, -1, 1));
    const sinTheta = Math.sin(theta);
    const scaleA = Math.sin((1 - alpha) * theta) / sinTheta;
    const scaleB = Math.sin(alpha * theta) / sinTheta;
    out[0] = a[0] * scaleA + bx * scaleB;
    out[1] = a[1] * scaleA + by * scaleB;
    out[2] = a[2] * scaleA + bz * scaleB;
    out[3] = a[3] * scaleA + bw * scaleB;
  }

  const length = Math.hypot(out[0], out[1], out[2], out[3]) || 1;
  out[0] /= length;
  out[1] /= length;
  out[2] /= length;
  out[3] /= length;
}

/**
 * Render one received snapshot interval behind the latest worker state.
 * This creates a bounded interpolation window instead of smoothing toward
 * the newest snapshot with a frame-rate-dependent exponential filter.
 */
export function calculateInterpolationAlpha(
  previousReceivedAtMs: number,
  currentReceivedAtMs: number,
  renderNowMs: number
): number {
  const intervalMs = currentReceivedAtMs - previousReceivedAtMs;
  if (!Number.isFinite(intervalMs) || intervalMs <= 0) return 1;

  const delayedRenderTimeMs = renderNowMs - intervalMs;
  return clamp(
    (delayedRenderTimeMs - previousReceivedAtMs) / intervalMs,
    0,
    1
  );
}

/**
 * Writes interpolated values into a reusable output object. The caller should
 * allocate the output once with createRenderSnapshot(); this function avoids
 * per-frame allocations for the main car pose and traffic pose arrays.
 */
export function interpolateRenderSnapshot(
  previous: CarPhysicsSnapshot,
  current: CarPhysicsSnapshot,
  alpha: number,
  out: RenderSnapshot
): void {
  const t = clamp(alpha, 0, 1);

  for (let axis = 0; axis < 3; axis++) {
    out.pos[axis] = lerp(previous.pos[axis], current.pos[axis], t);
  }
  slerpQuaternion(previous.quat, current.quat, t, out.quat);

  out.speedKph = lerp(previous.speedKph, current.speedKph, t);
  out.frontWheelSteerRad = lerp(
    previous.frontWheelSteerRad,
    current.frontWheelSteerRad,
    t
  );
  for (let wheel = 0; wheel < 4; wheel++) {
    out.wheelRotationsRad[wheel] = lerpAngle(
      previous.wheelRotationsRad[wheel],
      current.wheelRotationsRad[wheel],
      t
    );
  }
  out.steerWheelAngleRad = lerp(
    previous.steerWheelAngleRad,
    current.steerWheelAngleRad,
    t
  );
  out.drsActive = current.drsActive;
  out.activeAeroXMode = current.activeAeroXMode;
  out.bottomingIntensity = lerp(
    previous.bottomingIntensity,
    current.bottomingIntensity,
    t
  );
  out.simTime = lerp(previous.simTime, current.simTime, t);
  out.tireScrubIntensity = lerp(
    previous.tireScrubIntensity,
    current.tireScrubIntensity,
    t
  );
  out.trackProgressFrac = lerpUnitInterval(
    previous.trackProgressFrac,
    current.trackProgressFrac,
    t
  );

  const trafficById = new Map(
    previous.trafficCars.map((car) => [car.id, car] as const)
  );
  out.trafficCars.length = current.trafficCars.length;

  current.trafficCars.forEach((car, index) => {
    const previousCar = trafficById.get(car.id);
    let renderCar = out.trafficCars[index];

    if (!renderCar || renderCar.id !== car.id) {
      renderCar = {
        ...car,
        pos: [...car.pos],
        quat: [...car.quat],
      };
      out.trafficCars[index] = renderCar;
    }

    if (previousCar) {
      for (let axis = 0; axis < 3; axis++) {
        renderCar.pos[axis] = lerp(
          previousCar.pos[axis],
          car.pos[axis],
          t
        );
      }
      slerpQuaternion(previousCar.quat, car.quat, t, renderCar.quat);
      renderCar.speedKph = lerp(previousCar.speedKph, car.speedKph, t);
      renderCar.progressFrac = lerpUnitInterval(
        previousCar.progressFrac,
        car.progressFrac,
        t
      );
    } else {
      renderCar.pos[0] = car.pos[0];
      renderCar.pos[1] = car.pos[1];
      renderCar.pos[2] = car.pos[2];
      renderCar.quat[0] = car.quat[0];
      renderCar.quat[1] = car.quat[1];
      renderCar.quat[2] = car.quat[2];
      renderCar.quat[3] = car.quat[3];
      renderCar.speedKph = car.speedKph;
      renderCar.progressFrac = car.progressFrac;
    }

    renderCar.color = car.color;
  });
}
