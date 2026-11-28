'use client';

import React, { useMemo } from 'react';
import * as THREE from 'three';
import { createAsphaltTexture } from '@/engine/graphics/presets';
import { AssistSettings, GraphicsSettings, TrackSpec, WeatherCondition } from '@/engine/types';

interface ProceduralTrackProps {
  track: TrackSpec;
  weather: WeatherCondition;
  graphics: GraphicsSettings;
  assists: AssistSettings;
}

export const ProceduralTrack: React.FC<ProceduralTrackProps> = ({
  track,
  weather,
  graphics,
  assists,
}) => {
  const isSkidpad = track.id === 'skidpad';
  const samples = track.sampledPoints ?? [];

  const asphaltTex = useMemo(
    () => createAsphaltTexture(weather === 'wet', graphics.renderRubberMarbles),
    [weather, graphics.renderRubberMarbles]
  );

  // Build road, kerbs, runoff, walls, and dynamic racing line geometries
  const geometries = useMemo(() => {
    if (isSkidpad || samples.length < 10) return null;

    const n = samples.length;
    const roadPos: number[] = [];
    const roadNorm: number[] = [];
    const roadUv: number[] = [];
    const roadIdx: number[] = [];

    const runoffPos: number[] = [];
    const runoffCol: number[] = [];
    const runoffIdx: number[] = [];

    const kerbPos: number[] = [];
    const kerbCol: number[] = [];
    const kerbIdx: number[] = [];

    const wallPos: number[] = [];
    const wallCol: number[] = [];
    const wallIdx: number[] = [];

    const linePos: number[] = [];
    const lineCol: number[] = [];
    const lineIdx: number[] = [];

    const grassColor = new THREE.Color(track.theme === 'desert_night' ? '#8c7456' : '#244a24');
    const gravelColor = new THREE.Color('#9c8e78');
    const tarmacRunoffColor = new THREE.Color('#2d313a');

    const getRunoffColor = (r: 'grass' | 'gravel' | 'tarmac') =>
      r === 'gravel' ? gravelColor : r === 'tarmac' ? tarmacRunoffColor : grassColor;

    let roadVertCount = 0;
    let runoffVertCount = 0;
    let kerbVertCount = 0;
    let wallVertCount = 0;
    let lineVertCount = 0;

    for (let i = 0; i <= n; i++) {
      const p = samples[i % n];
      const hw = p.width * 0.5;
      const vCoord = i / 4;

      // Road left & right vertices
      roadPos.push(p.x - p.nx * hw, p.y - p.ny * hw + 0.01, p.z - p.nz * hw);
      roadPos.push(p.x + p.nx * hw, p.y + p.ny * hw + 0.01, p.z + p.nz * hw);
      roadNorm.push(p.ux, p.uy, p.uz, p.ux, p.uy, p.uz);
      roadUv.push(0, vCoord, 1, vCoord);

      if (i < n) {
        const b = roadVertCount;
        roadIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
      roadVertCount += 2;

      // Runoff aprons left & right (outer width = hw + 14.5m)
      const outerW = hw + 14.5;
      const cL = getRunoffColor(p.runoffLeft);
      const cR = getRunoffColor(p.runoffRight);

      runoffPos.push(p.x - p.nx * outerW, p.y - 0.04, p.z - p.nz * outerW);
      runoffPos.push(p.x - p.nx * hw, p.y - p.ny * hw - 0.01, p.z - p.nz * hw);
      runoffPos.push(p.x + p.nx * hw, p.y + p.ny * hw - 0.01, p.z + p.nz * hw);
      runoffPos.push(p.x + p.nx * outerW, p.y - 0.04, p.z + p.nz * outerW);
      runoffCol.push(cL.r, cL.g, cL.b, cL.r, cL.g, cL.b, cR.r, cR.g, cR.b, cR.r, cR.g, cR.b);

      if (i < n) {
        const b = runoffVertCount;
        runoffIdx.push(b, b + 1, b + 4, b + 1, b + 5, b + 4);
        runoffIdx.push(b + 2, b + 3, b + 6, b + 3, b + 7, b + 6);
      }
      runoffVertCount += 4;

      // Kerbs (red/white alternating blocks)
      const isRed = i % 2 === 0;
      const kc = isRed ? [0.88, 0.06, 0.04] : [0.95, 0.95, 0.95];
      if (p.kerbLeft && i < n) {
        const pNext = samples[(i + 1) % n];
        const hwN = pNext.width * 0.5;
        const kw = 1.25;
        const b = kerbVertCount;
        kerbPos.push(p.x - p.nx * (hw + kw), p.y - p.ny * hw + 0.03, p.z - p.nz * (hw + kw));
        kerbPos.push(p.x - p.nx * hw, p.y - p.ny * hw + 0.02, p.z - p.nz * hw);
        kerbPos.push(
          pNext.x - pNext.nx * (hwN + kw),
          pNext.y - pNext.ny * hwN + 0.03,
          pNext.z - pNext.nz * (hwN + kw)
        );
        kerbPos.push(pNext.x - pNext.nx * hwN, pNext.y - pNext.ny * hwN + 0.02, pNext.z - pNext.nz * hwN);
        for (let k = 0; k < 4; k++) kerbCol.push(kc[0], kc[1], kc[2]);
        kerbIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
        kerbVertCount += 4;
      }
      if (p.kerbRight && i < n) {
        const pNext = samples[(i + 1) % n];
        const hwN = pNext.width * 0.5;
        const kw = 1.25;
        const b = kerbVertCount;
        kerbPos.push(p.x + p.nx * hw, p.y + p.ny * hw + 0.02, p.z + p.nz * hw);
        kerbPos.push(p.x + p.nx * (hw + kw), p.y + p.ny * hw + 0.03, p.z + p.nz * (hw + kw));
        kerbPos.push(pNext.x + pNext.nx * hwN, pNext.y + pNext.ny * hwN + 0.02, pNext.z + pNext.nz * hwN);
        kerbPos.push(
          pNext.x + pNext.nx * (hwN + kw),
          pNext.y + pNext.ny * hwN + 0.03,
          pNext.z + pNext.nz * (hwN + kw)
        );
        for (let k = 0; k < 4; k++) kerbCol.push(kc[0], kc[1], kc[2]);
        kerbIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
        kerbVertCount += 4;
      }

      // Barriers along outer edge
      const wallOffset = outerW;
      const wallH = 1.15;
      const isTecpro = i % 6 < 2;
      const wc = isTecpro && track.theme.includes('street') ? [0.85, 0.1, 0.1] : [0.78, 0.8, 0.84];
      wallPos.push(p.x - p.nx * wallOffset, p.y, p.z - p.nz * wallOffset);
      wallPos.push(p.x - p.nx * wallOffset, p.y + wallH, p.z - p.nz * wallOffset);
      wallPos.push(p.x + p.nx * wallOffset, p.y, p.z + p.nz * wallOffset);
      wallPos.push(p.x + p.nx * wallOffset, p.y + wallH, p.z + p.nz * wallOffset);
      for (let k = 0; k < 4; k++) wallCol.push(wc[0], wc[1], wc[2]);
      if (i < n) {
        const b = wallVertCount;
        wallIdx.push(b, b + 4, b + 1, b + 1, b + 4, b + 5);
        wallIdx.push(b + 2, b + 3, b + 6, b + 3, b + 7, b + 6);
      }
      wallVertCount += 4;

      // Dynamic Racing Line
      const pNext = samples[(i + 1) % n];
      const dv = pNext.targetSpeedMps - p.targetSpeedMps;
      let lr = 0.1;
      let lg = 0.92;
      let lb = 0.35;
      if (dv < -1.1) {
        // Braking zone
        lr = 0.98;
        lg = 0.12;
        lb = 0.08;
      } else if (dv < -0.2 || p.targetSpeedMps < 55) {
        // Coast / Apex modulation
        lr = 0.98;
        lg = 0.72;
        lb = 0.05;
      }
      const lineW = 0.55;
      const lineH = assists.racingLine === '3d' ? 0.12 : 0.04;
      linePos.push(p.x - p.nx * lineW, p.y + lineH, p.z - p.nz * lineW);
      linePos.push(p.x + p.nx * lineW, p.y + lineH, p.z + p.nz * lineW);
      lineCol.push(lr, lg, lb, lr, lg, lb);
      if (i < n) {
        const b = lineVertCount;
        lineIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
      lineVertCount += 2;
    }

    const mkGeo = (
      pos: number[],
      idx: number[],
      col?: number[],
      norm?: number[],
      uv?: number[]
    ) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      if (col) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      if (norm) g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
      if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      if (!norm) g.computeVertexNormals();
      return g;
    };

    return {
      road: mkGeo(roadPos, roadIdx, undefined, roadNorm, roadUv),
      runoff: mkGeo(runoffPos, runoffIdx, runoffCol),
      kerbs: mkGeo(kerbPos, kerbIdx, kerbCol),
      walls: mkGeo(wallPos, wallIdx, wallCol),
      line: mkGeo(linePos, lineIdx, lineCol),
    };
  }, [isSkidpad, samples, track.theme, assists.racingLine]);

  // Scenery instances (grandstands, floodlights, trees/buildings)
  const scenery = useMemo(() => {
    if (isSkidpad || samples.length < 10) return { stands: [], lights: [], props: [] };

    const stands: Array<{ pos: [number, number, number]; rotY: number }> = [];
    const lights: Array<{ pos: [number, number, number]; rotY: number }> = [];
    const props: Array<{ pos: [number, number, number]; scale: [number, number, number]; color: string }> = [];

    const stepCount = graphics.preset === 'potato' ? 0 : graphics.preset === 'low' ? 35 : 14;
    if (stepCount > 0) {
      for (let i = 0; i < samples.length; i += stepCount) {
        const p = samples[i];
        const yaw = Math.atan2(p.tx, p.tz);
        if (i < 35 || i % (stepCount * 5) === 0) {
          const side = i % 2 === 0 ? 1 : -1;
          stands.push({
            pos: [p.x + p.nx * side * (p.width * 0.5 + 22), p.y, p.z + p.nz * side * (p.width * 0.5 + 22)],
            rotY: yaw + (side > 0 ? -Math.PI * 0.5 : Math.PI * 0.5),
          });
        }
        if (track.floodlights && i % (stepCount * 2) === 0) {
          const side = i % 4 === 0 ? 1 : -1;
          lights.push({
            pos: [p.x + p.nx * side * (p.width * 0.5 + 16), p.y, p.z + p.nz * side * (p.width * 0.5 + 16)],
            rotY: yaw,
          });
        }
        // Venue-specific trees or city towers
        if (i % stepCount === 0 && graphics.preset !== 'low') {
          const side = ((i / stepCount) % 2 === 0 ? 1 : -1) * (p.width * 0.5 + 26 + ((i * 7) % 24));
          const isUrban =
            track.theme === 'street_night' ||
            track.theme === 'street_day' ||
            track.theme === 'harbor_monaco';
          if (isUrban) {
            const h = 18 + ((i * 13) % 45);
            props.push({
              pos: [p.x + p.nx * side, p.y + h * 0.5, p.z + p.nz * side],
              scale: [12, h, 12],
              color: track.theme === 'street_night' ? '#1b2234' : '#646e7a',
            });
          } else if (track.theme !== 'desert_night') {
            const h = 7 + ((i * 5) % 9);
            props.push({
              pos: [p.x + p.nx * side, p.y + h * 0.5, p.z + p.nz * side],
              scale: [4.5, h, 4.5],
              color: track.theme === 'forest_hills' ? '#1c3b1e' : '#2b5229',
            });
          }
        }
      }
    }
    return { stands, lights, props };
  }, [isSkidpad, samples, track.floodlights, track.theme, graphics.preset]);

  const groundColor =
    track.theme === 'desert_night'
      ? '#4a3d2d'
      : track.theme === 'street_night' || track.theme === 'street_day'
      ? '#1b1f26'
      : '#1f361f';

  if (isSkidpad) {
    return (
      <group>
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[1200, 1200]} />
          <meshStandardMaterial
            map={asphaltTex ?? undefined}
            color="#262a31"
            roughness={weather === 'wet' ? 0.18 : 0.78}
            metalness={weather === 'wet' ? 0.35 : 0.08}
          />
        </mesh>
        {/* 50m and 100m Skidpad reference circles */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
          <ringGeometry args={[49.7, 50.3, 96]} />
          <meshBasicMaterial color="#FFB800" />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
          <ringGeometry args={[99.6, 100.4, 96]} />
          <meshBasicMaterial color="#00D2BE" />
        </mesh>
        <gridHelper args={[600, 60, '#3a4252', '#262b36']} position={[0, 0.015, 0]} />
      </group>
    );
  }

  const startPt = samples[0];
  const startYaw = startPt ? Math.atan2(startPt.tx, startPt.tz) : 0;

  return (
    <group>
      {/* Base terrain plane */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.35, 0]} receiveShadow>
        <planeGeometry args={[8000, 8000]} />
        <meshLambertMaterial color={groundColor} />
      </mesh>

      {geometries && (
        <>
          {/* Track asphalt surface */}
          <mesh geometry={geometries.road} receiveShadow>
            <meshStandardMaterial
              map={asphaltTex ?? undefined}
              color={weather === 'wet' ? '#1c222b' : '#2d3038'}
              roughness={weather === 'wet' ? 0.16 : 0.82}
              metalness={weather === 'wet' ? 0.45 : 0.06}
            />
          </mesh>

          {/* Runoff zones */}
          <mesh geometry={geometries.runoff} receiveShadow>
            <meshLambertMaterial vertexColors />
          </mesh>

          {/* Painted 3D Kerbs */}
          <mesh geometry={geometries.kerbs} receiveShadow>
            <meshStandardMaterial vertexColors roughness={0.6} />
          </mesh>

          {/* Barriers */}
          <mesh geometry={geometries.walls} castShadow={graphics.shadowResolution >= 1024}>
            <meshStandardMaterial vertexColors roughness={0.5} side={THREE.DoubleSide} />
          </mesh>

          {/* Dynamic Racing Line */}
          {assists.racingLine !== 'off' && (
            <mesh geometry={geometries.line}>
              <meshBasicMaterial vertexColors transparent opacity={0.78} />
            </mesh>
          )}
        </>
      )}

      {/* Start/Finish Gantry */}
      {startPt && (
        <group position={[startPt.x, startPt.y, startPt.z]} rotation={[0, startYaw, 0]}>
          <mesh position={[-startPt.width * 0.55, 3.2, 0]} castShadow>
            <boxGeometry args={[0.7, 6.4, 0.7]} />
            <meshStandardMaterial color="#1a1d24" metalness={0.6} roughness={0.3} />
          </mesh>
          <mesh position={[startPt.width * 0.55, 3.2, 0]} castShadow>
            <boxGeometry args={[0.7, 6.4, 0.7]} />
            <meshStandardMaterial color="#1a1d24" metalness={0.6} roughness={0.3} />
          </mesh>
          <mesh position={[0, 6.1, 0]}>
            <boxGeometry args={[startPt.width * 1.15, 1.3, 1.2]} />
            <meshStandardMaterial color="#E10600" roughness={0.3} metalness={0.4} />
          </mesh>
          {/* Start lights */}
          {[-2, -1, 0, 1, 2].map((idx) => (
            <mesh key={idx} position={[idx * 0.85, 5.1, 0.65]}>
              <sphereGeometry args={[0.22, 12, 12]} />
              <meshBasicMaterial color="#00E676" />
            </mesh>
          ))}
          {/* Checkered Start Line */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.025, 0]}>
            <planeGeometry args={[startPt.width, 1.4]} />
            <meshBasicMaterial color="#f5f5f5" />
          </mesh>
        </group>
      )}

      {/* Grandstands */}
      {scenery.stands.map((s, idx) => (
        <group key={`stand-${idx}`} position={s.pos} rotation={[0, s.rotY, 0]}>
          <mesh position={[0, 4.5, 0]} castShadow={graphics.shadowResolution >= 2048}>
            <boxGeometry args={[36, 9, 10]} />
            <meshStandardMaterial color="#232834" roughness={0.7} />
          </mesh>
          <mesh position={[0, 9.8, 0]}>
            <boxGeometry args={[38, 0.8, 12]} />
            <meshStandardMaterial color="#E10600" roughness={0.4} />
          </mesh>
        </group>
      ))}

      {/* Night Floodlight Towers */}
      {scenery.lights.map((l, idx) => (
        <group key={`light-${idx}`} position={l.pos} rotation={[0, l.rotY, 0]}>
          <mesh position={[0, 9, 0]}>
            <cylinderGeometry args={[0.25, 0.4, 18, 6]} />
            <meshStandardMaterial color="#555b66" metalness={0.7} />
          </mesh>
          <mesh position={[0, 18.2, 0]}>
            <boxGeometry args={[4, 1.2, 1.2]} />
            <meshBasicMaterial color="#fff6df" />
          </mesh>
        </group>
      ))}

      {/* Venue Trees / Urban Towers */}
      {scenery.props.map((pr, idx) => (
        <mesh key={`prop-${idx}`} position={pr.pos}>
          <boxGeometry args={pr.scale} />
          <meshLambertMaterial color={pr.color} />
        </mesh>
      ))}
    </group>
  );
};
