'use client';

import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  createAdaptiveCarMaterial,
  createCarbonWeaveTexture,
} from '@/engine/graphics/presets';
import { CarPhysicsSnapshot, CarSpec, GraphicsSettings, WeatherCondition } from '@/engine/types';

interface ProceduralF1CarProps {
  carSpec: CarSpec;
  snapshotRef: React.MutableRefObject<CarPhysicsSnapshot | null>;
  graphics: GraphicsSettings;
  weather: WeatherCondition;
  isCockpitView: boolean;
}

export const ProceduralF1Car: React.FC<ProceduralF1CarProps> = ({
  carSpec,
  snapshotRef,
  graphics,
  weather,
  isCockpitView,
}) => {
  const carGroupRef = useRef<THREE.Group>(null);
  const flSteerRef = useRef<THREE.Group>(null);
  const frSteerRef = useRef<THREE.Group>(null);
  const wheelMeshesRef = useRef<Array<THREE.Group | null>>([null, null, null, null]);
  const steeringWheelRef = useRef<THREE.Group>(null);
  const rearDrsFlapRef = useRef<THREE.Mesh>(null);
  const frontXFlapRef = useRef<THREE.Mesh>(null);
  const sparksGroupRef = useRef<THREE.Group>(null);
  const rainSprayRef = useRef<THREE.Group>(null);
  const smokeRef = useRef<THREE.Group>(null);

  const carbonTex = useMemo(() => createCarbonWeaveTexture(), []);

  const materials = useMemo(() => {
    const primary = createAdaptiveCarMaterial(carSpec.visual.primaryColor, 0.65, 0.22, graphics);
    const secondary = createAdaptiveCarMaterial(carSpec.visual.secondaryColor, 0.5, 0.35, graphics);
    const accent = createAdaptiveCarMaterial(carSpec.visual.accentColor, 0.4, 0.25, graphics);
    const carbon = new THREE.MeshStandardMaterial({
      color: '#1b1d22',
      map: carbonTex ?? undefined,
      roughness: 0.45,
      metalness: 0.35,
    });
    const tireMat = new THREE.MeshStandardMaterial({
      color: '#181a1f',
      roughness: carSpec.chassis.groovedTires ? 0.78 : 0.68,
      metalness: 0.05,
    });
    const rimMat = new THREE.MeshStandardMaterial({
      color: carSpec.visual.wheelCovers ? '#181b22' : '#9ca3af',
      metalness: 0.85,
      roughness: 0.22,
    });
    return { primary, secondary, accent, carbon, tireMat, rimMat };
  }, [carSpec, graphics, carbonTex]);

  const ch = carSpec.chassis;
  const frontAxleZ = ch.wheelbaseM * (1 - ch.weightDistFrontPct / 100);
  const rearAxleZ = -ch.wheelbaseM * (ch.weightDistFrontPct / 100);
  const halfFT = ch.frontTrackM * 0.5;
  const halfRT = ch.rearTrackM * 0.5;

  const targetPos = useMemo(() => new THREE.Vector3(), []);
  const targetQuat = useMemo(() => new THREE.Quaternion(), []);

  useFrame((_, delta) => {
    const snap = snapshotRef.current;
    if (!snap || !carGroupRef.current) return;

    targetPos.set(snap.pos[0], snap.pos[1] - 0.14, snap.pos[2]);
    targetQuat.set(snap.quat[0], snap.quat[1], snap.quat[2], snap.quat[3]);

    // Smooth visual interpolation to match display refresh rate cleanly
    const blend = Math.min(1, delta * 45);
    carGroupRef.current.position.lerp(targetPos, blend);
    carGroupRef.current.quaternion.slerp(targetQuat, blend);

    // Front wheel steering
    if (flSteerRef.current) flSteerRef.current.rotation.y = snap.frontWheelSteerRad;
    if (frSteerRef.current) frSteerRef.current.rotation.y = snap.frontWheelSteerRad;

    // 4-wheel rotation
    for (let i = 0; i < 4; i++) {
      const wm = wheelMeshesRef.current[i];
      if (wm) {
        wm.rotation.x = snap.wheelRotationsRad[i];
      }
    }

    // Steering wheel rotation
    if (steeringWheelRef.current) {
      steeringWheelRef.current.rotation.z = -snap.steerWheelAngleRad;
    }

    // DRS / 2026 X-Mode active aero flap animation
    const flapOpen = snap.drsActive || snap.activeAeroXMode;
    if (rearDrsFlapRef.current) {
      const targetAngle = flapOpen ? -0.52 : 0.18;
      rearDrsFlapRef.current.rotation.x += (targetAngle - rearDrsFlapRef.current.rotation.x) * Math.min(1, delta * 18);
    }
    if (frontXFlapRef.current) {
      const targetFrontAngle = snap.activeAeroXMode ? -0.45 : 0.12;
      frontXFlapRef.current.rotation.x += (targetFrontAngle - frontXFlapRef.current.rotation.x) * Math.min(1, delta * 18);
    }

    // Sparks when floor bottoms out
    if (sparksGroupRef.current) {
      sparksGroupRef.current.visible =
        graphics.particleDensity > 0 && snap.bottomingIntensity > 0.15;
      if (sparksGroupRef.current.visible) {
        sparksGroupRef.current.children.forEach((child, idx) => {
          child.position.z = rearAxleZ - 0.5 - ((snap.simTime * 35 + idx * 0.7) % 2.4);
          child.position.y = 0.04 + Math.abs(Math.sin(snap.simTime * 42 + idx)) * 0.22;
        });
      }
    }

    // Rain spray particles
    if (rainSprayRef.current) {
      rainSprayRef.current.visible =
        graphics.particleDensity > 0.15 && weather === 'wet' && snap.speedKph > 60;
    }

    // Tire lockup/wheelspin smoke
    if (smokeRef.current) {
      smokeRef.current.visible =
        graphics.particleDensity > 0.15 && snap.tireScrubIntensity > 0.45;
    }
  });

  const renderWheel = (isFront: boolean, isLeft: boolean, idx: number) => {
    const r = isFront ? ch.tireRadiusFrontM : ch.tireRadiusRearM;
    const w = isFront ? ch.tireWidthFrontM : ch.tireWidthRearM;
    const xPos = isLeft ? (isFront ? halfFT : halfRT) : -(isFront ? halfFT : halfRT);
    const zPos = isFront ? frontAxleZ : rearAxleZ;

    const wheelContent = (
      <group
        ref={(el) => {
          wheelMeshesRef.current[idx] = el;
        }}
      >
        <mesh rotation={[0, 0, Math.PI / 2]} material={materials.tireMat} castShadow>
          <cylinderGeometry args={[r, r, w, 24]} />
        </mesh>
        <mesh rotation={[0, 0, Math.PI / 2]} material={materials.rimMat}>
          <cylinderGeometry args={[r * 0.58, r * 0.58, w + 0.012, 16]} />
        </mesh>
        {/* Colored tire sidewall stripe */}
        <mesh rotation={[0, Math.PI / 2, 0]} position={[isLeft ? w * 0.51 : -w * 0.51, 0, 0]}>
          <ringGeometry args={[r * 0.62, r * 0.71, 24]} />
          <meshBasicMaterial color={carSpec.visual.accentColor} side={THREE.DoubleSide} />
        </mesh>
      </group>
    );

    if (isFront) {
      return (
        <group
          key={idx}
          ref={isLeft ? flSteerRef : frSteerRef}
          position={[xPos, r, zPos]}
        >
          {wheelContent}
        </group>
      );
    }
    return (
      <group key={idx} position={[xPos, r, zPos]}>
        {wheelContent}
      </group>
    );
  };

  const noseWidth = carSpec.visual.noseStyle === 'compact2026' ? 0.34 : 0.4;
  const rearWingWidth =
    carSpec.visual.rearWingStyle === 'tall_narrow'
      ? 0.85
      : carSpec.visual.rearWingStyle === 'wide_low'
      ? 1.05
      : 0.98;
  const rearWingY =
    carSpec.visual.rearWingStyle === 'tall_narrow' ? 0.98 : 0.88;

  return (
    <group ref={carGroupRef}>
      {/* Floor & Venturi Undertray */}
      <mesh position={[0, 0.06, -0.1]} material={materials.carbon} castShadow>
        <boxGeometry args={[ch.rearTrackM * 0.98, 0.05, ch.wheelbaseM * 0.92]} />
      </mesh>

      {/* Monocoque Survival Cell */}
      <mesh position={[0, 0.32, 0.25]} material={materials.primary} castShadow>
        <boxGeometry args={[0.56, 0.36, ch.wheelbaseM * 0.58]} />
      </mesh>

      {/* Nose Cone */}
      <mesh
        position={[0, carSpec.visual.noseStyle === 'high' ? 0.34 : 0.24, frontAxleZ + 0.38]}
        rotation={[carSpec.visual.noseStyle === 'sloped' ? 0.14 : 0.06, 0, 0]}
        material={materials.primary}
        castShadow
      >
        <boxGeometry args={[noseWidth, 0.18, 1.35]} />
      </mesh>

      {/* Engine Cover & Sharkfin / Airbox */}
      <mesh position={[0, 0.55, -0.58]} material={materials.secondary} castShadow>
        <boxGeometry args={[0.42, 0.34, 1.45]} />
      </mesh>
      <mesh position={[0, 0.72, -0.15]} material={materials.accent} castShadow>
        <boxGeometry args={[0.26, 0.22, 0.55]} />
      </mesh>

      {/* Sidepods */}
      {[-1, 1].map((side) => (
        <mesh
          key={`pod-${side}`}
          position={[side * 0.45, 0.28, -0.25]}
          material={materials.primary}
          castShadow
        >
          <boxGeometry
            args={[
              carSpec.visual.sidepodStyle === 'boxy_classic' ? 0.42 : 0.34,
              0.28,
              1.65,
            ]}
          />
        </mesh>
      ))}

      {/* Front Wing Assembly + Active X-Mode Flap */}
      <group position={[0, 0.14, frontAxleZ + 0.85]}>
        <mesh material={materials.carbon} castShadow>
          <boxGeometry args={[ch.frontTrackM + 0.24, 0.035, 0.42]} />
        </mesh>
        <mesh
          ref={frontXFlapRef}
          position={[0, 0.055, -0.1]}
          rotation={[0.12, 0, 0]}
          material={materials.accent}
        >
          <boxGeometry args={[ch.frontTrackM + 0.18, 0.025, 0.18]} />
        </mesh>
        {[-1, 1].map((side) => (
          <mesh
            key={`fep-${side}`}
            position={[side * (ch.frontTrackM * 0.5 + 0.12), 0.1, 0]}
            material={materials.primary}
          >
            <boxGeometry args={[0.03, 0.22, 0.48]} />
          </mesh>
        ))}
      </group>

      {/* Rear Wing Assembly + DRS / Active Aero Flap */}
      <group position={[0, rearWingY, rearAxleZ - 0.45]}>
        <mesh material={materials.carbon} castShadow>
          <boxGeometry args={[rearWingWidth, 0.035, 0.28]} />
        </mesh>
        <mesh
          ref={rearDrsFlapRef}
          position={[0, 0.11, -0.05]}
          rotation={[0.18, 0, 0]}
          material={materials.accent}
        >
          <boxGeometry args={[rearWingWidth - 0.04, 0.03, 0.16]} />
        </mesh>
        {[-1, 1].map((side) => (
          <mesh
            key={`rep-${side}`}
            position={[side * (rearWingWidth * 0.5 + 0.02), -0.12, 0]}
            material={materials.primary}
          >
            <boxGeometry args={[0.03, 0.45, 0.45]} />
          </mesh>
        ))}
        {/* Rain/ERS rear red blinking safety light */}
        <mesh position={[0, -0.52, -0.15]}>
          <boxGeometry args={[0.08, 0.12, 0.04]} />
          <meshBasicMaterial color="#E10600" />
        </mesh>
      </group>

      {/* Halo (2018+ cars, toggleable in cockpit view via Graphics Settings) */}
      {ch.hasHalo && (!isCockpitView || graphics.showHalo) && (
        <group position={[0, 0.58, 0.35]}>
          <mesh position={[0, 0.05, 0.25]} rotation={[0.55, 0, 0]} material={materials.carbon}>
            <cylinderGeometry args={[0.024, 0.028, 0.45, 10]} />
          </mesh>
          <mesh position={[0, 0.16, -0.04]} rotation={[Math.PI / 2, 0, 0]} material={materials.carbon}>
            <torusGeometry args={[0.25, 0.025, 8, 20, Math.PI]} />
          </mesh>
        </group>
      )}

      {/* Cockpit Steering Wheel */}
      <group ref={steeringWheelRef} position={[0, 0.45, 0.48]}>
        <mesh material={materials.carbon}>
          <boxGeometry
            args={[
              carSpec.visual.steeringWheelStyle === 'classic_round' ? 0.26 : 0.28,
              0.16,
              0.035,
            ]}
          />
        </mesh>
        {/* Wheel OLED / LCD display */}
        {carSpec.visual.steeringWheelStyle !== 'classic_round' && (
          <mesh position={[0, 0.01, -0.02]}>
            <planeGeometry args={[0.11, 0.06]} />
            <meshBasicMaterial color="#00D2BE" />
          </mesh>
        )}
      </group>

      {/* 4 Wheels */}
      {renderWheel(true, true, 0)}
      {renderWheel(true, false, 1)}
      {renderWheel(false, true, 2)}
      {renderWheel(false, false, 3)}

      {/* Bottoming Sparks */}
      <group ref={sparksGroupRef} visible={false}>
        {[0, 1, 2, 3, 4, 5].map((s) => (
          <mesh key={s} position={[(s - 2.5) * 0.12, 0.05, rearAxleZ - 0.8]}>
            <sphereGeometry args={[0.04, 6, 6]} />
            <meshBasicMaterial color="#FFCC33" />
          </mesh>
        ))}
      </group>

      {/* Wet Weather Spray Roostertail */}
      <group ref={rainSprayRef} visible={false} position={[0, 0.35, rearAxleZ - 1.4]}>
        <mesh>
          <coneGeometry args={[0.75, 2.8, 8]} />
          <meshBasicMaterial color="#cbd5e1" transparent opacity={0.22} />
        </mesh>
      </group>

      {/* Tire Lockup / Spin Smoke */}
      <group ref={smokeRef} visible={false} position={[0, 0.22, rearAxleZ - 0.4]}>
        <mesh>
          <sphereGeometry args={[0.55, 8, 8]} />
          <meshBasicMaterial color="#d1d5db" transparent opacity={0.25} />
        </mesh>
      </group>
    </group>
  );
};
