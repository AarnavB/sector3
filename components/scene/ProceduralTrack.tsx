'use client';

import React, { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { createAsphaltTexture } from '@/engine/graphics/presets';
import { AssistSettings, GraphicsSettings, TrackSpec, WeatherCondition } from '@/engine/types';
import { TRACKSIDE_BARRIER_OFFSET_FROM_ROAD_M } from '@/engine/physics/trackSpatial';
import { getPitLaneRouteCentreline, getPitBoxWorldPose } from '@/engine/physics/pitLaneGeometry';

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
  const kerbProfilesById = useMemo(
    () => new Map((track.canonicalLayout?.kerbProfiles ?? []).map((profile) => [profile.id, profile])),
    [track.canonicalLayout]
  );

  const asphaltTex = useMemo(
    () => createAsphaltTexture(weather === 'wet', graphics.renderRubberMarbles),
    [weather, graphics.renderRubberMarbles]
  );

  useEffect(() => () => asphaltTex?.dispose(), [asphaltTex]);

  // Build solid, properly-wound road, white edge lines, kerbs, runoff, embankment skirts, barriers, and racing line
  const { geometries, minTrackY } = useMemo(() => {
    if (isSkidpad || samples.length < 10) return { geometries: null, minTrackY: 0 };

    let minY = Infinity;
    for (const p of samples) {
      if (p.y < minY) minY = p.y;
    }
    const baseTerrainY = minY - 12;

    const n = samples.length;
    const roadPos: number[] = [];
    const roadNorm: number[] = [];
    const roadUv: number[] = [];
    const roadIdx: number[] = [];

    const edgePos: number[] = [];
    const edgeIdx: number[] = [];

    const runoffPos: number[] = [];
    const runoffCol: number[] = [];
    const runoffIdx: number[] = [];

    const skirtPos: number[] = [];
    const skirtCol: number[] = [];
    const skirtIdx: number[] = [];

    const kerbPos: number[] = [];
    const kerbCol: number[] = [];
    const kerbIdx: number[] = [];

    const wallPos: number[] = [];
    const wallCol: number[] = [];
    const wallIdx: number[] = [];

    const linePos: number[] = [];
    const lineCol: number[] = [];
    const lineIdx: number[] = [];

    const isDesert = track.theme === 'desert_night';
    const isStreet =
      track.theme === 'street_night' ||
      track.theme === 'street_day' ||
      track.theme === 'harbor_monaco';

    const grassColor = new THREE.Color(isDesert ? '#7a664b' : isStreet ? '#262b34' : '#244722');
    const gravelColor = new THREE.Color('#9e907a');
    const tarmacRunoffColor = new THREE.Color('#282c35');
    const skirtColor = new THREE.Color(isDesert ? '#594935' : isStreet ? '#1b1f27' : '#1b361a');

    const getRunoffColor = (r: 'grass' | 'gravel' | 'tarmac') =>
      r === 'gravel' ? gravelColor : r === 'tarmac' ? tarmacRunoffColor : grassColor;

    let roadVertCount = 0;
    let edgeVertCount = 0;
    let runoffVertCount = 0;
    let skirtVertCount = 0;
    let kerbVertCount = 0;
    let wallVertCount = 0;
    let lineVertCount = 0;

    for (let i = 0; i <= n; i++) {
      const p = samples[i % n];
      const fallbackHalfWidth = p.width * 0.5;
      const leftW = p.leftWidthM ?? fallbackHalfWidth;
      const rightW = p.rightWidthM ?? fallbackHalfWidth;
      const outerLeftW = leftW + TRACKSIDE_BARRIER_OFFSET_FROM_ROAD_M;
      const outerRightW = rightW + TRACKSIDE_BARRIER_OFFSET_FROM_ROAD_M;
      const vCoord = i / 4;

      // 1. Road asphalt ribbon from the canonical asymmetric cross-section.
      roadPos.push(p.x - p.nx * leftW, p.y - p.ny * leftW + 0.02, p.z - p.nz * leftW);
      roadPos.push(p.x + p.nx * rightW, p.y + p.ny * rightW + 0.02, p.z + p.nz * rightW);
      roadNorm.push(p.ux, p.uy, p.uz, p.ux, p.uy, p.uz);
      roadUv.push(0, vCoord, 1, vCoord);

      if (i < n) {
        const b = roadVertCount;
        roadIdx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
      }
      roadVertCount += 2;

      // 2. White track-limit edge lines (0.2m wide on each edge).
      const ew = 0.2;
      edgePos.push(p.x - p.nx * leftW, p.y - p.ny * leftW + 0.032, p.z - p.nz * leftW);
      edgePos.push(p.x - p.nx * (leftW - ew), p.y - p.ny * (leftW - ew) + 0.032, p.z - p.nz * (leftW - ew));
      edgePos.push(p.x + p.nx * (rightW - ew), p.y + p.ny * (rightW - ew) + 0.032, p.z + p.nz * (rightW - ew));
      edgePos.push(p.x + p.nx * rightW, p.y + p.ny * rightW + 0.032, p.z + p.nz * rightW);
      if (i < n) {
        const b = edgeVertCount;
        edgeIdx.push(b, b + 4, b + 1, b + 1, b + 4, b + 5);
        edgeIdx.push(b + 2, b + 6, b + 3, b + 3, b + 6, b + 7);
      }
      edgeVertCount += 4;

      // 3. Runoff aprons on each side follow their own road-edge width.
      const cL = getRunoffColor(p.runoffLeft);
      const cR = getRunoffColor(p.runoffRight);
      runoffPos.push(p.x - p.nx * outerLeftW, p.y - 0.02, p.z - p.nz * outerLeftW);
      runoffPos.push(p.x - p.nx * leftW, p.y - p.ny * leftW, p.z - p.nz * leftW);
      runoffPos.push(p.x + p.nx * rightW, p.y + p.ny * rightW, p.z + p.nz * rightW);
      runoffPos.push(p.x + p.nx * outerRightW, p.y - 0.02, p.z + p.nz * outerRightW);
      runoffCol.push(cL.r, cL.g, cL.b, cL.r, cL.g, cL.b, cR.r, cR.g, cR.b, cR.r, cR.g, cR.b);

      if (i < n) {
        const b = runoffVertCount;
        runoffIdx.push(b, b + 4, b + 1, b + 1, b + 4, b + 5);
        runoffIdx.push(b + 2, b + 6, b + 3, b + 3, b + 6, b + 7);
      }
      runoffVertCount += 4;

      // 4. Terrain skirts follow the matching left/right runoff extents.
      const skirtOutLeft = outerLeftW + 24;
      const skirtOutRight = outerRightW + 24;
      skirtPos.push(p.x - p.nx * skirtOutLeft, baseTerrainY, p.z - p.nz * skirtOutLeft);
      skirtPos.push(p.x - p.nx * outerLeftW, p.y - 0.02, p.z - p.nz * outerLeftW);
      skirtPos.push(p.x + p.nx * outerRightW, p.y - 0.02, p.z + p.nz * outerRightW);
      skirtPos.push(p.x + p.nx * skirtOutRight, baseTerrainY, p.z + p.nz * skirtOutRight);
      skirtCol.push(
        skirtColor.r, skirtColor.g, skirtColor.b,
        cL.r, cL.g, cL.b,
        cR.r, cR.g, cR.b,
        skirtColor.r, skirtColor.g, skirtColor.b
      );
      if (i < n) {
        const b = skirtVertCount;
        skirtIdx.push(b, b + 4, b + 1, b + 1, b + 4, b + 5);
        skirtIdx.push(b + 2, b + 6, b + 3, b + 3, b + 6, b + 7);
      }
      skirtVertCount += 4;

      // 5. Raised kerb strips follow their own side-specific road widths.
      const isRed = i % 2 === 0;
      const kc = isRed ? [0.88, 0.07, 0.05] : [0.96, 0.96, 0.96];
      if (p.kerbLeft && i < n) {
        const pNext = samples[(i + 1) % n];
        const nextLeftW = pNext.leftWidthM ?? pNext.width * 0.5;
        const profile = kerbProfilesById.get(p.kerbLeftProfileId ?? '');
        const nextProfile = kerbProfilesById.get(pNext.kerbLeftProfileId ?? '') ?? profile;
        const kw = profile?.widthM ?? 1.35;
        const nextKw = nextProfile?.widthM ?? kw;
        const innerH = profile?.innerHeightM ?? 0.025;
        const outerH = profile?.outerHeightM ?? 0.045;
        const nextInnerH = nextProfile?.innerHeightM ?? innerH;
        const nextOuterH = nextProfile?.outerHeightM ?? outerH;
        const b = kerbVertCount;
        kerbPos.push(p.x - p.nx * (leftW + kw), p.y - p.ny * leftW + outerH, p.z - p.nz * (leftW + kw));
        kerbPos.push(p.x - p.nx * leftW, p.y - p.ny * leftW + innerH, p.z - p.nz * leftW);
        kerbPos.push(pNext.x - pNext.nx * (nextLeftW + nextKw), pNext.y - pNext.ny * nextLeftW + nextOuterH, pNext.z - pNext.nz * (nextLeftW + nextKw));
        kerbPos.push(pNext.x - pNext.nx * nextLeftW, pNext.y - pNext.ny * nextLeftW + nextInnerH, pNext.z - pNext.nz * nextLeftW);
        for (let k = 0; k < 4; k++) kerbCol.push(kc[0], kc[1], kc[2]);
        kerbIdx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
        kerbVertCount += 4;
      }
      if (p.kerbRight && i < n) {
        const pNext = samples[(i + 1) % n];
        const nextRightW = pNext.rightWidthM ?? pNext.width * 0.5;
        const profile = kerbProfilesById.get(p.kerbRightProfileId ?? '');
        const nextProfile = kerbProfilesById.get(pNext.kerbRightProfileId ?? '') ?? profile;
        const kw = profile?.widthM ?? 1.35;
        const nextKw = nextProfile?.widthM ?? kw;
        const innerH = profile?.innerHeightM ?? 0.025;
        const outerH = profile?.outerHeightM ?? 0.045;
        const nextInnerH = nextProfile?.innerHeightM ?? innerH;
        const nextOuterH = nextProfile?.outerHeightM ?? outerH;
        const b = kerbVertCount;
        kerbPos.push(p.x + p.nx * rightW, p.y + p.ny * rightW + innerH, p.z + p.nz * rightW);
        kerbPos.push(p.x + p.nx * (rightW + kw), p.y + p.ny * rightW + outerH, p.z + p.nz * (rightW + kw));
        kerbPos.push(pNext.x + pNext.nx * nextRightW, pNext.y + pNext.ny * nextRightW + nextInnerH, pNext.z + pNext.nz * nextRightW);
        kerbPos.push(pNext.x + pNext.nx * (nextRightW + nextKw), pNext.y + pNext.ny * nextRightW + nextOuterH, pNext.z + pNext.nz * (nextRightW + nextKw));
        for (let k = 0; k < 4; k++) kerbCol.push(kc[0], kc[1], kc[2]);
        kerbIdx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
        kerbVertCount += 4;
      }

      // 6. Legacy continuous wall strips share the same left/right offsets
      // as the apron, but their placement is not per-circuit surveyed geometry.
      const wallOffsetLeft = outerLeftW;
      const wallOffsetRight = outerRightW;
      const wallH = isStreet ? 1.45 : 1.1;
      const isRedBlock = i % 6 < 3;
      const wc = isStreet
        ? isRedBlock
          ? [0.85, 0.12, 0.1]
          : [0.9, 0.92, 0.95]
        : [0.68, 0.72, 0.78];
      wallPos.push(p.x - p.nx * wallOffsetLeft, p.y - 0.05, p.z - p.nz * wallOffsetLeft);
      wallPos.push(p.x - p.nx * wallOffsetLeft, p.y + wallH, p.z - p.nz * wallOffsetLeft);
      wallPos.push(p.x + p.nx * wallOffsetRight, p.y - 0.05, p.z + p.nz * wallOffsetRight);
      wallPos.push(p.x + p.nx * wallOffsetRight, p.y + wallH, p.z + p.nz * wallOffsetRight);
      for (let k = 0; k < 4; k++) wallCol.push(wc[0], wc[1], wc[2]);
      if (i < n) {
        const b = wallVertCount;
        wallIdx.push(b, b + 4, b + 1, b + 1, b + 4, b + 5);
        wallIdx.push(b + 2, b + 3, b + 6, b + 3, b + 7, b + 6);
      }
      wallVertCount += 4;

      // 7. Dynamic Racing Line
      const pNext = samples[(i + 1) % n];
      const dv = pNext.targetSpeedMps - p.targetSpeedMps;
      let lr = 0.12;
      let lg = 0.92;
      let lb = 0.38;
      if (dv < -1.1) {
        lr = 0.98;
        lg = 0.14;
        lb = 0.08;
      } else if (dv < -0.2 || p.targetSpeedMps < 55) {
        lr = 0.98;
        lg = 0.72;
        lb = 0.06;
      }
      const lineW = 0.45;
      const lineH = assists.racingLine === '3d' ? 0.09 : 0.04;
      linePos.push(p.x - p.nx * lineW, p.y + lineH, p.z - p.nz * lineW);
      linePos.push(p.x + p.nx * lineW, p.y + lineH, p.z + p.nz * lineW);
      lineCol.push(lr, lg, lb, lr, lg, lb);
      if (i < n) {
        const b = lineVertCount;
        lineIdx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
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
      minTrackY: baseTerrainY,
      geometries: {
        road: mkGeo(roadPos, roadIdx, undefined, roadNorm, roadUv),
        edges: mkGeo(edgePos, edgeIdx),
        runoff: mkGeo(runoffPos, runoffIdx, runoffCol),
        skirts: mkGeo(skirtPos, skirtIdx, skirtCol),
        kerbs: mkGeo(kerbPos, kerbIdx, kerbCol),
        walls: mkGeo(wallPos, wallIdx, wallCol),
        line: mkGeo(linePos, lineIdx, lineCol),
      },
    };
  }, [isSkidpad, samples, track.theme, track.canonicalLayout, kerbProfilesById, assists.racingLine]);

  // Render the independently authored pit-lane ribbon using the same segment
  // frame, bank, widths and 20 mm surface lift as TrackSpatialIndex pit queries.
  const pitLaneGeometry = useMemo(() => {
    const pitLane = track.canonicalLayout?.pitLane;
    if (!pitLane) return null;
    const routePoints = getPitLaneRouteCentreline(pitLane);
    if (routePoints.length < 2) return null;

    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    let vertex = 0;

    for (let i = 0; i < routePoints.length - 1; i++) {
      const a = routePoints[i];
      const b = routePoints[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dz = b.z - a.z;
      const length = Math.hypot(dx, dy, dz);
      if (length < 1e-5) continue;

      const tx = dx / length;
      const ty = dy / length;
      const tz = dz / length;
      const rightRaw = { x: -tz, y: 0, z: tx };
      const rightLength = Math.hypot(rightRaw.x, rightRaw.y, rightRaw.z);
      const right = rightLength > 1e-8
        ? { x: rightRaw.x / rightLength, y: 0, z: rightRaw.z / rightLength }
        : { x: 1, y: 0, z: 0 };
      const upRaw = {
        x: right.y * tz - right.z * ty,
        y: right.z * tx - right.x * tz,
        z: right.x * ty - right.y * tx,
      };
      const upLength = Math.hypot(upRaw.x, upRaw.y, upRaw.z) || 1;
      const up = {
        x: upRaw.x / upLength,
        y: upRaw.y / upLength,
        z: upRaw.z / upLength,
      };

      const pushSection = (point: typeof a, bank: number, v: number) => {
        const cb = Math.cos(bank);
        const sb = Math.sin(bank);
        const lateral = {
          x: right.x * cb + up.x * sb,
          y: right.y * cb + up.y * sb,
          z: right.z * cb + up.z * sb,
        };
        const surfaceNormal = {
          x: up.x * cb - right.x * sb,
          y: up.y * cb - right.y * sb,
          z: up.z * cb - right.z * sb,
        };
        positions.push(
          point.x - lateral.x * point.leftWidthM,
          point.y - lateral.y * point.leftWidthM + 0.02,
          point.z - lateral.z * point.leftWidthM,
          point.x + lateral.x * point.rightWidthM,
          point.y + lateral.y * point.rightWidthM + 0.02,
          point.z + lateral.z * point.rightWidthM
        );
        normals.push(
          surfaceNormal.x, surfaceNormal.y, surfaceNormal.z,
          surfaceNormal.x, surfaceNormal.y, surfaceNormal.z
        );
        uvs.push(0, v, 1, v);
      };

      const base = vertex;
      pushSection(a, a.bankingRad + a.camberRad, i);
      pushSection(b, b.bankingRad + b.camberRad, i + 1);
      indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
      vertex += 4;
    }

    if (indices.length === 0) return null;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeBoundingSphere();
    return geometry;
  }, [track.canonicalLayout?.pitLane]);

  const pitBoxGeometry = useMemo(() => {
    const pitLane = track.canonicalLayout?.pitLane;
    if (!pitLane?.pitBoxes.length) return null;
    const positions: number[] = [];
    for (const box of pitLane.pitBoxes) {
      const pose = getPitBoxWorldPose(pitLane, box);
      const corner = (longitudinal: number, lateral: number) => ({
        x: pose.center.x + pose.forward.x * longitudinal + pose.right.x * lateral + pose.normal.x * 0.012,
        y: pose.center.y + pose.forward.y * longitudinal + pose.right.y * lateral + pose.normal.y * 0.012,
        z: pose.center.z + pose.forward.z * longitudinal + pose.right.z * lateral + pose.normal.z * 0.012,
      });
      const halfLength = box.lengthM * 0.5;
      const halfWidth = box.widthM * 0.5;
      const corners = [
        corner(-halfLength, -halfWidth),
        corner(halfLength, -halfWidth),
        corner(halfLength, halfWidth),
        corner(-halfLength, halfWidth),
      ];
      for (let i = 0; i < 4; i++) {
        const a = corners[i];
        const b = corners[(i + 1) % 4];
        positions.push(a.x, a.y, a.z, b.x, b.y, b.z);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.computeBoundingSphere();
    return geometry;
  }, [track.canonicalLayout?.pitLane]);

  // Dispose derived GPU buffers when a layout or its geometry changes and when
  // the track component unmounts. Source TrackSpec/canonical data remains immutable.
  useEffect(() => {
    return () => {
      if (geometries) {
        Object.values(geometries).forEach((geometry) => geometry.dispose());
      }
      pitLaneGeometry?.dispose();
      pitBoxGeometry?.dispose();
    };
  }, [geometries, pitLaneGeometry, pitBoxGeometry]);

  // Richer Scenery: Grandstands, Floodlights, Trees (trunk + canopy), City Towers, Mountains
  const scenery = useMemo(() => {
    if (isSkidpad || samples.length < 10) {
      return { stands: [], lights: [], trees: [], towers: [], mountains: [] };
    }

    const stands: Array<{ pos: [number, number, number]; rotY: number }> = [];
    const lights: Array<{ pos: [number, number, number]; rotY: number }> = [];
    const trees: Array<{ pos: [number, number, number]; scale: number }> = [];
    const towers: Array<{ pos: [number, number, number]; scale: [number, number, number]; color: string }> = [];
    const mountains: Array<{ pos: [number, number, number]; radius: number; height: number }> = [];

    const stepCount = graphics.preset === 'potato' ? 0 : graphics.preset === 'low' ? 32 : 12;
    const isUrban =
      track.theme === 'street_night' ||
      track.theme === 'street_day' ||
      track.theme === 'harbor_monaco';

    if (stepCount > 0) {
      for (let i = 0; i < samples.length; i += stepCount) {
        const p = samples[i];
        const yaw = Math.atan2(p.tx, p.tz);

        if (i < 30 || i % (stepCount * 5) === 0) {
          const side = i % 2 === 0 ? 1 : -1;
          stands.push({
            pos: [
              p.x + p.nx * side * (p.width * 0.5 + 24),
              p.y,
              p.z + p.nz * side * (p.width * 0.5 + 24),
            ],
            rotY: yaw + (side > 0 ? -Math.PI * 0.5 : Math.PI * 0.5),
          });
        }

        if (track.floodlights && i % (stepCount * 2) === 0) {
          const side = i % 4 === 0 ? 1 : -1;
          lights.push({
            pos: [
              p.x + p.nx * side * (p.width * 0.5 + 16),
              p.y,
              p.z + p.nz * side * (p.width * 0.5 + 16),
            ],
            rotY: yaw,
          });
        }

        if (graphics.preset !== 'low') {
          const side =
            ((i / stepCount) % 2 === 0 ? 1 : -1) *
            (p.width * 0.5 + 32 + ((i * 11) % 36));
          if (isUrban) {
            const h = 24 + ((i * 17) % 58);
            const w = 12 + ((i * 7) % 10);
            towers.push({
              pos: [p.x + p.nx * side, p.y + h * 0.5 - 2, p.z + p.nz * side],
              scale: [w, h, w],
              color: track.theme === 'street_night' ? '#161d2e' : '#5e6875',
            });
          } else if (track.theme !== 'desert_night') {
            trees.push({
              pos: [p.x + p.nx * side, p.y, p.z + p.nz * side],
              scale: 0.8 + ((i * 3) % 5) * 0.22,
            });
          }
        }
      }

      // Distant mountain silhouettes for alpine / hills / forest tracks
      if (
        (track.theme === 'mountain_alpine' ||
          track.theme === 'forest_hills' ||
          track.theme === 'coastal_dunes') &&
        graphics.preset !== 'low'
      ) {
        for (let m = 0; m < 18; m++) {
          const ang = (m / 18) * Math.PI * 2;
          const dist = 1450 + (m % 3) * 350;
          mountains.push({
            pos: [Math.cos(ang) * dist, minTrackY - 5, Math.sin(ang) * dist],
            radius: 260 + (m % 4) * 90,
            height: 160 + (m % 5) * 65,
          });
        }
      }
    }

    return { stands, lights, trees, towers, mountains };
  }, [isSkidpad, samples, track.floodlights, track.theme, graphics.preset, minTrackY]);

  const groundColor =
    track.theme === 'desert_night'
      ? '#4a3d2d'
      : track.theme === 'street_night' || track.theme === 'street_day'
      ? '#181c24'
      : '#1b331a';

  if (isSkidpad) {
    return (
      <group>
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[1400, 1400]} />
          <meshStandardMaterial
            map={asphaltTex ?? undefined}
            color="#262a31"
            roughness={weather === 'wet' ? 0.16 : 0.78}
            metalness={weather === 'wet' ? 0.35 : 0.08}
          />
        </mesh>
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
      {/* Solid base terrain below lowest track elevation */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, minTrackY, 0]} receiveShadow>
        <planeGeometry args={[9000, 9000]} />
        <meshLambertMaterial color={groundColor} />
      </mesh>

      {geometries && (
        <>
          {/* Sloped terrain embankments connecting track to ground */}
          <mesh geometry={geometries.skirts} receiveShadow>
            <meshLambertMaterial vertexColors side={THREE.DoubleSide} />
          </mesh>

          {/* Runoff zones */}
          <mesh geometry={geometries.runoff} receiveShadow>
            <meshLambertMaterial vertexColors side={THREE.DoubleSide} />
          </mesh>

          {/* Track asphalt surface */}
          <mesh geometry={geometries.road} receiveShadow>
            <meshStandardMaterial
              map={asphaltTex ?? undefined}
              color={weather === 'wet' ? '#1c232d' : '#2d313a'}
              roughness={weather === 'wet' ? 0.14 : 0.82}
              metalness={weather === 'wet' ? 0.48 : 0.06}
              side={THREE.DoubleSide}
            />
          </mesh>
          {pitLaneGeometry && (
            <mesh geometry={pitLaneGeometry} receiveShadow>
              <meshStandardMaterial
                color={weather === 'wet' ? '#202832' : '#343a44'}
                roughness={weather === 'wet' ? 0.2 : 0.78}
                metalness={weather === 'wet' ? 0.24 : 0.05}
                side={THREE.DoubleSide}
              />
            </mesh>
          )}
          {pitBoxGeometry && (
            <lineSegments geometry={pitBoxGeometry}>
              <lineBasicMaterial color="#fbbf24" transparent opacity={0.95} />
            </lineSegments>
          )}


          {/* White track-limit lines */}
          <mesh geometry={geometries.edges}>
            <meshBasicMaterial color="#e5e7eb" side={THREE.DoubleSide} />
          </mesh>

          {/* Painted 3D Kerbs */}
          <mesh geometry={geometries.kerbs} receiveShadow>
            <meshStandardMaterial vertexColors roughness={0.55} side={THREE.DoubleSide} />
          </mesh>

          {/* Legacy generic wall strip is shown only when the layout has no authored obstacles. */}
          {(!track.canonicalLayout || track.canonicalLayout.obstacles.length === 0) && (
            <mesh geometry={geometries.walls} castShadow={graphics.shadowResolution >= 1024}>
              <meshStandardMaterial vertexColors roughness={0.45} metalness={0.2} side={THREE.DoubleSide} />
            </mesh>
          )}

          {/* Canonical obstacle boxes use the same source endpoints/dimensions as physics collision. */}
          {track.canonicalLayout?.obstacles.map((obstacle) => {
            const dx = obstacle.end.x - obstacle.start.x;
            const dz = obstacle.end.z - obstacle.start.z;
            const length = Math.hypot(dx, dz);
            const yaw = Math.atan2(dx, dz);
            const color =
              obstacle.kind === 'tyre-barrier' ? '#252a31' :
              obstacle.kind === 'tecpro' ? '#e4e7eb' :
              obstacle.kind === 'armco' ? '#8d98a4' :
              obstacle.kind === 'pit-wall' ? '#454d58' :
              obstacle.kind === 'concrete-wall' ? '#707780' : '#646d78';
            return (
              <mesh
                key={obstacle.id}
                position={[
                  (obstacle.start.x + obstacle.end.x) * 0.5,
                  (obstacle.start.y + obstacle.end.y) * 0.5 + obstacle.heightM * 0.5,
                  (obstacle.start.z + obstacle.end.z) * 0.5,
                ]}
                rotation={[0, yaw, 0]}
                castShadow={graphics.shadowResolution >= 1024}
                receiveShadow
              >
                <boxGeometry args={[obstacle.thicknessM, obstacle.heightM, length]} />
                <meshStandardMaterial
                  color={color}
                  roughness={obstacle.kind === 'armco' ? 0.32 : 0.72}
                  metalness={obstacle.kind === 'armco' ? 0.72 : 0.12}
                />
              </mesh>
            );
          })}

          {/* Dynamic Racing Line */}
          {assists.racingLine !== 'off' && (
            <mesh geometry={geometries.line}>
              <meshBasicMaterial vertexColors transparent opacity={0.78} side={THREE.DoubleSide} />
            </mesh>
          )}
        </>
      )}

      {/* Start/Finish Gantry, Checkered Line & Starting Grid Slots */}
      {startPt && (
        <group position={[startPt.x, startPt.y, startPt.z]} rotation={[0, startYaw, 0]}>
          <mesh position={[-startPt.width * 0.58, 3.5, 0]} castShadow>
            <boxGeometry args={[0.7, 7.0, 0.7]} />
            <meshStandardMaterial color="#1a1d24" metalness={0.7} roughness={0.3} />
          </mesh>
          <mesh position={[startPt.width * 0.58, 3.5, 0]} castShadow>
            <boxGeometry args={[0.7, 7.0, 0.7]} />
            <meshStandardMaterial color="#1a1d24" metalness={0.7} roughness={0.3} />
          </mesh>
          <mesh position={[0, 6.4, 0]}>
            <boxGeometry args={[startPt.width * 1.2, 1.35, 1.3]} />
            <meshStandardMaterial color="#E10600" roughness={0.3} metalness={0.45} />
          </mesh>
          {[-2, -1, 0, 1, 2].map((idx) => (
            <mesh key={idx} position={[idx * 0.9, 5.3, 0.7]}>
              <sphereGeometry args={[0.22, 12, 12]} />
              <meshBasicMaterial color="#00E676" />
            </mesh>
          ))}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]}>
            <planeGeometry args={[startPt.width - 0.5, 1.5]} />
            <meshBasicMaterial color="#f5f5f5" />
          </mesh>
          {/* Pit building structure */}
          <mesh position={[startPt.width * 0.5 + 17, 4.5, -18]} castShadow>
            <boxGeometry args={[12, 9, 85]} />
            <meshStandardMaterial color="#1e2430" metalness={0.4} roughness={0.5} />
          </mesh>
        </group>
      )}

      {/* Multi-tier Grandstands */}
      {scenery.stands.map((s, idx) => (
        <group key={`stand-${idx}`} position={s.pos} rotation={[0, s.rotY, 0]}>
          <mesh position={[0, 2.5, 0]} castShadow={graphics.shadowResolution >= 2048}>
            <boxGeometry args={[38, 5, 11]} />
            <meshStandardMaterial color="#252b38" roughness={0.75} />
          </mesh>
          <mesh position={[0, 6.2, -1.5]}>
            <boxGeometry args={[38, 4.5, 7]} />
            <meshStandardMaterial color="#333b4d" roughness={0.65} />
          </mesh>
          <mesh position={[0, 10.2, -0.5]}>
            <boxGeometry args={[40, 0.6, 13]} />
            <meshStandardMaterial color="#E10600" roughness={0.35} metalness={0.3} />
          </mesh>
        </group>
      ))}

      {/* Night Floodlight Towers */}
      {scenery.lights.map((l, idx) => (
        <group key={`light-${idx}`} position={l.pos} rotation={[0, l.rotY, 0]}>
          <mesh position={[0, 10, 0]}>
            <cylinderGeometry args={[0.25, 0.45, 20, 8]} />
            <meshStandardMaterial color="#555b66" metalness={0.75} />
          </mesh>
          <mesh position={[0, 20.2, 0]}>
            <boxGeometry args={[4.5, 1.4, 1.2]} />
            <meshBasicMaterial color="#fff7e2" />
          </mesh>
        </group>
      ))}

      {/* Realistic Trees (Trunk + Layered Canopy) */}
      {scenery.trees.map((tr, idx) => (
        <group key={`tree-${idx}`} position={tr.pos} scale={[tr.scale, tr.scale, tr.scale]}>
          <mesh position={[0, 2.2, 0]}>
            <cylinderGeometry args={[0.3, 0.45, 4.4, 6]} />
            <meshLambertMaterial color="#4a3525" />
          </mesh>
          <mesh position={[0, 6.0, 0]}>
            <coneGeometry args={[2.6, 5.5, 7]} />
            <meshLambertMaterial color="#1f4421" />
          </mesh>
          <mesh position={[0, 8.6, 0]}>
            <coneGeometry args={[1.9, 4.2, 7]} />
            <meshLambertMaterial color="#275629" />
          </mesh>
        </group>
      ))}

      {/* City Skyline Towers */}
      {scenery.towers.map((tw, idx) => (
        <mesh key={`tower-${idx}`} position={tw.pos}>
          <boxGeometry args={tw.scale} />
          <meshStandardMaterial color={tw.color} metalness={0.5} roughness={0.35} />
        </mesh>
      ))}

      {/* Distant Mountain Ring */}
      {scenery.mountains.map((mt, idx) => (
        <mesh key={`mtn-${idx}`} position={[mt.pos[0], mt.pos[1] + mt.height * 0.5, mt.pos[2]]}>
          <coneGeometry args={[mt.radius, mt.height, 7]} />
          <meshLambertMaterial color={track.theme === 'coastal_dunes' ? '#8c7a5b' : '#26343d'} />
        </mesh>
      ))}
    </group>
  );
};
