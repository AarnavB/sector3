'use client';

import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  createAdaptiveCarMaterial,
  createCarbonWeaveTexture,
} from '@/engine/graphics/presets';
import { CarSpec, GraphicsSettings, WeatherCondition } from '@/engine/types';
import type { RenderSnapshot } from '@/engine/graphics/snapshotInterpolation';

interface ProceduralF1CarProps {
  carSpec: CarSpec;
  snapshotRef: React.MutableRefObject<RenderSnapshot | null>;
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

  // Sculpted side-profile monocoque & engine-cover extrude geometry
  const { bodyGeo, noseGeo, sidepodGeo } = useMemo(() => {
    // Central chassis & engine cover silhouette (extruded in X, centered)
    const bodyShape = new THREE.Shape();
    bodyShape.moveTo(-1.55, 0.08);
    bodyShape.lineTo(1.15, 0.08);
    bodyShape.lineTo(1.22, 0.28);
    bodyShape.quadraticCurveTo(0.8, 0.44, 0.25, 0.46); // Cockpit coaming
    bodyShape.lineTo(0.05, 0.48);
    bodyShape.lineTo(-0.18, 0.84); // Airbox rollhoop peak
    bodyShape.quadraticCurveTo(-0.75, 0.78, -1.45, 0.36); // Tapered engine cover
    bodyShape.lineTo(-1.6, 0.14);
    bodyShape.closePath();

    const bGeo = new THREE.ExtrudeGeometry(bodyShape, {
      depth: 0.46,
      bevelEnabled: true,
      bevelThickness: 0.05,
      bevelSize: 0.04,
      bevelSegments: 3,
    });
    bGeo.rotateY(Math.PI / 2); // Map shape X -> +Z forward, extrude depth -> X
    bGeo.translate(-0.23, 0, 0);

    // Tapered nosecone
    const nGeo = new THREE.ConeGeometry(0.22, 1.35, 12);
    nGeo.rotateX(Math.PI / 2);
    nGeo.scale(1.0, 0.52, 1.0);

    // Sculpted sidepod profile
    const podShape = new THREE.Shape();
    podShape.moveTo(-1.1, 0.08);
    podShape.lineTo(0.55, 0.08);
    podShape.quadraticCurveTo(0.62, 0.38, 0.35, 0.42);
    podShape.quadraticCurveTo(-0.25, 0.4, -1.05, 0.16);
    podShape.closePath();

    const pGeo = new THREE.ExtrudeGeometry(podShape, {
      depth: 0.32,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.035,
      bevelSegments: 3,
    });
    pGeo.rotateY(Math.PI / 2);
    pGeo.translate(-0.16, 0, 0);

    return { bodyGeo: bGeo, noseGeo: nGeo, sidepodGeo: pGeo };
  }, []);

  const materials = useMemo(() => {
    const primary = createAdaptiveCarMaterial(carSpec.visual.primaryColor, 0.72, 0.18, graphics, 0.95);
    const secondary = createAdaptiveCarMaterial(carSpec.visual.secondaryColor, 0.55, 0.28, graphics, 0.85);
    const accent = createAdaptiveCarMaterial(carSpec.visual.accentColor, 0.45, 0.22, graphics, 0.8);
    const carbon = new THREE.MeshStandardMaterial({
      color: '#191c22',
      map: carbonTex ?? undefined,
      roughness: 0.42,
      metalness: 0.38,
    });
    const tireMat = new THREE.MeshStandardMaterial({
      color: '#15171c',
      roughness: carSpec.chassis.groovedTires ? 0.76 : 0.64,
      metalness: 0.06,
    });
    const rimMat = new THREE.MeshStandardMaterial({
      color: carSpec.visual.wheelCovers ? '#181b22' : '#b4bcc8',
      metalness: 0.88,
      roughness: 0.18,
    });
    const visorMat = new THREE.MeshPhysicalMaterial({
      color: '#0b101a',
      metalness: 0.95,
      roughness: 0.05,
      clearcoat: 1.0,
    });
    return { primary, secondary, accent, carbon, tireMat, rimMat, visorMat };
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

    // The pose is already interpolated in simulation time by RaceCanvas.
    // Avoid applying a second frame-rate-dependent smoothing filter here.
    carGroupRef.current.position.copy(targetPos);
    carGroupRef.current.quaternion.copy(targetQuat);

    if (flSteerRef.current) flSteerRef.current.rotation.y = snap.frontWheelSteerRad;
    if (frSteerRef.current) frSteerRef.current.rotation.y = snap.frontWheelSteerRad;

    for (let i = 0; i < 4; i++) {
      const wm = wheelMeshesRef.current[i];
      if (wm) {
        wm.rotation.x = snap.wheelRotationsRad[i];
      }
    }

    if (steeringWheelRef.current) {
      steeringWheelRef.current.rotation.z = -snap.steerWheelAngleRad;
    }

    const flapOpen = snap.drsActive || snap.activeAeroXMode;
    if (rearDrsFlapRef.current) {
      const targetAngle = flapOpen ? -0.52 : 0.18;
      rearDrsFlapRef.current.rotation.x += (targetAngle - rearDrsFlapRef.current.rotation.x) * Math.min(1, delta * 18);
    }
    if (frontXFlapRef.current) {
      const targetFrontAngle = snap.activeAeroXMode ? -0.45 : 0.12;
      frontXFlapRef.current.rotation.x += (targetFrontAngle - frontXFlapRef.current.rotation.x) * Math.min(1, delta * 18);
    }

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

    if (rainSprayRef.current) {
      rainSprayRef.current.visible =
        graphics.particleDensity > 0.15 && weather === 'wet' && snap.speedKph > 60;
    }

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
        {/* Main rubber tire */}
        <mesh rotation={[0, 0, Math.PI / 2]} material={materials.tireMat} castShadow>
          <cylinderGeometry args={[r, r, w, 28]} />
        </mesh>
        {/* Inner alloy rim */}
        <mesh rotation={[0, 0, Math.PI / 2]} material={materials.rimMat}>
          <cylinderGeometry args={[r * 0.58, r * 0.58, w + 0.012, 18]} />
        </mesh>
        {/* Center lock wheel nut */}
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.055, 0.055, w + 0.03, 10]} />
          <meshStandardMaterial color={isLeft ? '#E10600' : '#00D2BE'} metalness={0.85} roughness={0.2} />
        </mesh>
        {/* Pirelli-style colored sidewall ring */}
        <mesh rotation={[0, Math.PI / 2, 0]} position={[isLeft ? w * 0.51 : -w * 0.51, 0, 0]}>
          <ringGeometry args={[r * 0.63, r * 0.71, 28]} />
          <meshBasicMaterial color={carSpec.visual.accentColor} side={THREE.DoubleSide} />
        </mesh>
      </group>
    );

    if (isFront) {
      return (
        <group key={idx} ref={isLeft ? flSteerRef : frSteerRef} position={[xPos, r, zPos]}>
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

  const rearWingWidth =
    carSpec.visual.rearWingStyle === 'tall_narrow'
      ? 0.88
      : carSpec.visual.rearWingStyle === 'wide_low'
      ? 1.08
      : 1.02;
  const rearWingY = carSpec.visual.rearWingStyle === 'tall_narrow' ? 0.98 : 0.88;

  return (
    <group ref={carGroupRef}>
      {/* Venturi Undertray Floor + Diffuser */}
      <mesh position={[0, 0.055, -0.08]} material={materials.carbon} castShadow>
        <boxGeometry args={[ch.rearTrackM * 0.96, 0.04, ch.wheelbaseM * 0.94]} />
      </mesh>
      <mesh position={[0, 0.14, rearAxleZ - 0.25]} rotation={[-0.25, 0, 0]} material={materials.carbon}>
        <boxGeometry args={[0.88, 0.04, 0.55]} />
      </mesh>

      {/* Sculpted Monocoque + Engine Cover */}
      <mesh geometry={bodyGeo} material={materials.primary} castShadow />

      {/* Tapered Aerodynamic Nosecone */}
      <mesh
        geometry={noseGeo}
        position={[0, carSpec.visual.noseStyle === 'high' ? 0.30 : 0.22, frontAxleZ + 0.52]}
        rotation={[carSpec.visual.noseStyle === 'sloped' ? 0.14 : 0.06, 0, 0]}
        material={materials.primary}
        castShadow
      />

      {/* Sculpted Sidepods */}
      {[-1, 1].map((side) => (
        <mesh
          key={`pod-${side}`}
          geometry={sidepodGeo}
          position={[side * 0.42, 0.06, -0.05]}
          material={materials.secondary}
          castShadow
        />
      ))}

      {/* Upper & Lower Carbon Suspension Wishbones (A-arms) */}
      {[
        [halfFT * 0.55, 0.28, frontAxleZ],
        [-halfFT * 0.55, 0.28, frontAxleZ],
        [halfFT * 0.55, 0.19, frontAxleZ],
        [-halfFT * 0.55, 0.19, frontAxleZ],
        [halfRT * 0.55, 0.28, rearAxleZ],
        [-halfRT * 0.55, 0.28, rearAxleZ],
        [halfRT * 0.55, 0.19, rearAxleZ],
        [-halfRT * 0.55, 0.19, rearAxleZ],
      ].map(([wx, wy, wz], idx) => (
        <mesh key={`arm-${idx}`} position={[wx, wy, wz]} material={materials.carbon}>
          <boxGeometry args={[0.62, 0.022, 0.06]} />
        </mesh>
      ))}

      {/* Driver Helmet & Visor (visible in external/T-cam views) */}
      {!isCockpitView && (
        <group position={[0, 0.56, 0.12]}>
          <mesh material={materials.accent}>
            <sphereGeometry args={[0.145, 16, 16]} />
          </mesh>
          <mesh position={[0, 0.015, 0.09]} material={materials.visorMat}>
            <boxGeometry args={[0.2, 0.065, 0.12]} />
          </mesh>
        </group>
      )}

      {/* T-Cam above airbox */}
      <mesh position={[0, 0.91, -0.18]} material={materials.carbon}>
        <boxGeometry args={[0.32, 0.03, 0.08]} />
      </mesh>

      {/* Multi-Element Front Wing + Endplates + Active Flap */}
      <group position={[0, 0.12, frontAxleZ + 0.88]}>
        <mesh material={materials.carbon} castShadow>
          <boxGeometry args={[ch.frontTrackM + 0.26, 0.03, 0.44]} />
        </mesh>
        <mesh
          ref={frontXFlapRef}
          position={[0, 0.055, -0.1]}
          rotation={[0.12, 0, 0]}
          material={materials.accent}
        >
          <boxGeometry args={[ch.frontTrackM + 0.2, 0.025, 0.18]} />
        </mesh>
        {[-1, 1].map((side) => (
          <mesh
            key={`fep-${side}`}
            position={[side * (ch.frontTrackM * 0.5 + 0.13), 0.11, 0]}
            material={materials.primary}
          >
            <boxGeometry args={[0.03, 0.24, 0.48]} />
          </mesh>
        ))}
      </group>

      {/* Rear Wing Assembly + DRS / Active Aero Flap + Rain Light */}
      <group position={[0, rearWingY, rearAxleZ - 0.48]}>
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
            position={[side * (rearWingWidth * 0.5 + 0.02), -0.14, 0]}
            material={materials.primary}
          >
            <boxGeometry args={[0.03, 0.48, 0.46]} />
          </mesh>
        ))}
        <mesh position={[0, -0.54, -0.14]}>
          <boxGeometry args={[0.075, 0.11, 0.04]} />
          <meshBasicMaterial color="#E10600" />
        </mesh>
      </group>

      {/* Halo (2018+ cars, toggleable in cockpit view) */}
      {ch.hasHalo && (!isCockpitView || graphics.showHalo) && (
        <group position={[0, 0.54, 0.34]}>
          <mesh position={[0, 0.05, 0.24]} rotation={[0.55, 0, 0]} material={materials.carbon}>
            <cylinderGeometry args={[0.022, 0.026, 0.44, 10]} />
          </mesh>
          <mesh position={[0, 0.15, -0.04]} rotation={[Math.PI / 2, 0, 0]} material={materials.carbon}>
            <torusGeometry args={[0.25, 0.024, 10, 24, Math.PI]} />
          </mesh>
        </group>
      )}

      {/* Cockpit Steering Wheel */}
      <group ref={steeringWheelRef} position={[0, 0.44, 0.48]}>
        <mesh material={materials.carbon}>
          <boxGeometry
            args={[
              carSpec.visual.steeringWheelStyle === 'classic_round' ? 0.26 : 0.28,
              0.15,
              0.035,
            ]}
          />
        </mesh>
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
