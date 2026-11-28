'use client';

import React, { useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { CameraMode, TrackSpec } from '@/engine/types';
import type { RenderSnapshot } from '@/engine/graphics/snapshotInterpolation';

interface CameraRigProps {
  cameraMode: CameraMode;
  snapshotRef: React.MutableRefObject<RenderSnapshot | null>;
  track: TrackSpec;
}

export const CameraRig: React.FC<CameraRigProps> = ({
  cameraMode,
  snapshotRef,
  track,
}) => {
  const { camera } = useThree();
  const smoothedPos = useMemo(() => new THREE.Vector3(0, 2, -6), []);
  const smoothedLook = useMemo(() => new THREE.Vector3(0, 0.6, 5), []);
  const carPos = useMemo(() => new THREE.Vector3(), []);
  const carQuat = useMemo(() => new THREE.Quaternion(), []);
  const offsetVec = useMemo(() => new THREE.Vector3(), []);
  const lookVec = useMemo(() => new THREE.Vector3(), []);

  useFrame((_, delta) => {
    const snap = snapshotRef.current;
    if (!snap) return;

    carPos.set(snap.pos[0], snap.pos[1] - 0.14, snap.pos[2]);
    carQuat.set(snap.quat[0], snap.quat[1], snap.quat[2], snap.quat[3]);

    if (cameraMode === 'cockpit') {
      offsetVec.set(0, 0.62, 0.18).applyQuaternion(carQuat).add(carPos);
      lookVec.set(0, 0.56, 14).applyQuaternion(carQuat).add(carPos);
      camera.position.copy(offsetVec);
      camera.lookAt(lookVec);
      return;
    }

    if (cameraMode === 'tcam') {
      offsetVec.set(0, 1.06, -0.15).applyQuaternion(carQuat).add(carPos);
      lookVec.set(0, 0.72, 16).applyQuaternion(carQuat).add(carPos);
      camera.position.lerp(offsetVec, Math.min(1, delta * 35));
      camera.lookAt(lookVec);
      return;
    }

    if (cameraMode === 'nose') {
      offsetVec.set(0, 0.34, 1.75).applyQuaternion(carQuat).add(carPos);
      lookVec.set(0, 0.3, 18).applyQuaternion(carQuat).add(carPos);
      camera.position.copy(offsetVec);
      camera.lookAt(lookVec);
      return;
    }

    if (cameraMode === 'trackside') {
      const samples = track.sampledPoints ?? [];
      if (samples.length > 10) {
        const idx =
          (Math.floor(snap.trackProgressFrac * samples.length) + 18) % samples.length;
        const tp = samples[idx];
        offsetVec.set(
          tp.x + tp.nx * (tp.width * 0.5 + 11),
          tp.y + 5.2,
          tp.z + tp.nz * (tp.width * 0.5 + 11)
        );
        camera.position.lerp(offsetVec, Math.min(1, delta * 4));
        camera.lookAt(carPos.x, carPos.y + 0.4, carPos.z);
        return;
      }
    }

    // Chase Cam (speed-adaptive distance + smooth damping)
    const speedExtra = Math.min(1.6, snap.speedKph / 240);
    offsetVec
      .set(0, 1.85 + speedExtra * 0.25, -5.1 - speedExtra * 0.9)
      .applyQuaternion(carQuat)
      .add(carPos);
    lookVec.set(0, 0.65, 8).applyQuaternion(carQuat).add(carPos);

    const alpha = Math.min(1, delta * 14);
    smoothedPos.lerp(offsetVec, alpha);
    smoothedLook.lerp(lookVec, Math.min(1, delta * 18));

    camera.position.copy(smoothedPos);
    camera.lookAt(smoothedLook);
  });

  return null;
};
