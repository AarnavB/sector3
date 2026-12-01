import type {
  CanonicalTrackLayout,
  TrackCanonicalCentrelinePoint,
  TrackPitLaneConnector,
  TrackSurfacePhysicalProperties,
} from '../types';

export interface TrackGeometryValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

function finite(value: number): boolean {
  return Number.isFinite(value);
}

function findPlanarSegmentIntersection(
  a: TrackCanonicalCentrelinePoint,
  b: TrackCanonicalCentrelinePoint,
  c: TrackCanonicalCentrelinePoint,
  d: TrackCanonicalCentrelinePoint
): { ta: number; tb: number } | null {
  const abX = b.x - a.x;
  const abZ = b.z - a.z;
  const cdX = d.x - c.x;
  const cdZ = d.z - c.z;
  const denominator = abX * cdZ - abZ * cdX;
  if (Math.abs(denominator) < 1e-9) return null;

  const acX = c.x - a.x;
  const acZ = c.z - a.z;
  const ta = (acX * cdZ - acZ * cdX) / denominator;
  const tb = (acX * abZ - acZ * abX) / denominator;
  const epsilon = 1e-6;
  if (ta <= epsilon || ta >= 1 - epsilon || tb <= epsilon || tb >= 1 - epsilon) {
    return null;
  }
  return { ta, tb };
}

function validatePoint(
  point: TrackCanonicalCentrelinePoint,
  index: number,
  surfaceIds: Set<string>,
  kerbProfileIds: Set<string>,
  errors: string[],
  prefix = 'centreline'
): void {
  const label = prefix + '[' + index + ']';
  if (typeof point.id !== 'string' || !point.id.trim()) errors.push(label + ': stable point id is required');
  if (![point.x, point.y, point.z, point.leftWidthM, point.rightWidthM, point.bankingRad, point.camberRad]
    .every(finite)) {
    errors.push(label + ': coordinates, widths, banking and camber must be finite');
  }
  if (point.leftWidthM <= 0 || point.rightWidthM <= 0) {
    errors.push(label + ': left and right road widths must be positive');
  }
  if (!surfaceIds.has(point.roadSurfaceId)) {
    errors.push(label + ': unknown road surface id "' + point.roadSurfaceId + '"');
  }
  if (!surfaceIds.has(point.runoffLeftSurfaceId)) {
    errors.push(label + ': unknown left runoff surface id "' + point.runoffLeftSurfaceId + '"');
  }
  if (!surfaceIds.has(point.runoffRightSurfaceId)) {
    errors.push(label + ': unknown right runoff surface id "' + point.runoffRightSurfaceId + '"');
  }
  if (point.kerbLeftProfileId && !kerbProfileIds.has(point.kerbLeftProfileId)) {
    errors.push(label + ': unknown left kerb profile id "' + point.kerbLeftProfileId + '"');
  }
  if (point.kerbRightProfileId && !kerbProfileIds.has(point.kerbRightProfileId)) {
    errors.push(label + ': unknown right kerb profile id "' + point.kerbRightProfileId + '"');
  }
}

function validateSurfaceProperties(
  properties: TrackSurfacePhysicalProperties | undefined,
  id: string,
  errors: string[]
): void {
  if (!properties) return;
  const propertyKeys: Array<keyof TrackSurfacePhysicalProperties> = [
    'dryFrictionCoefficient',
    'wetGripRatio',
    'rollingResistanceCoefficient',
    'roughnessRmsM',
    'waterRetentionFactor',
    'drainageCoefficient',
    'thermalConductivityWmK',
  ];
  for (const key of propertyKeys) {
    const value = properties[key];
    if (value === undefined) continue;
    if (!finite(value) || value < 0) {
      errors.push('surface "' + id + '": ' + key + ' must be finite and non-negative');
    }
  }
  if (
    properties.dryFrictionCoefficient !== undefined &&
    properties.dryFrictionCoefficient <= 0
  ) {
    errors.push('surface "' + id + '": dry friction coefficient must be positive when supplied');
  }
  if (
    properties.wetGripRatio !== undefined &&
    properties.wetGripRatio > 1
  ) {
    errors.push('surface "' + id + '": wet grip ratio must be between 0 and 1');
  }
  if (
    properties.waterRetentionFactor !== undefined &&
    properties.waterRetentionFactor > 1
  ) {
    errors.push('surface "' + id + '": water retention factor must be between 0 and 1');
  }
}

export function validateCanonicalTrackLayout(
  layout: CanonicalTrackLayout
): TrackGeometryValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (layout.schemaVersion !== 1) errors.push('unsupported canonical layout schema version');
  if (typeof layout.layoutId !== 'string' || !layout.layoutId.trim()) errors.push('layout id is required');
  if (!Number.isInteger(layout.revision) || layout.revision < 1) {
    errors.push('layout revision must be a positive integer');
  }
  if (layout.units !== 'metres-radians-seconds') errors.push('canonical layout units are not supported');
  if (layout.coordinateSystem !== 'right-handed-world-y-up') {
    errors.push('canonical layout coordinate system is not supported');
  }
  if (
    !layout.provenance ||
    typeof layout.provenance.sourceName !== 'string' || !layout.provenance.sourceName.trim() ||
    typeof layout.provenance.notes !== 'string' || !layout.provenance.notes.trim()
  ) {
    errors.push('geometry provenance must include a source name and confidence notes');
  }

  const uniqueIds = (ids: string[], label: string): Set<string> => {
    const set = new Set<string>();
    for (const id of ids) {
      if (typeof id !== 'string' || !id.trim()) errors.push(label + ': empty stable id');
      if (set.has(id)) errors.push(label + ': duplicate id "' + id + '"');
      set.add(id);
    }
    return set;
  };

  const surfaceIds = uniqueIds(layout.surfaceMaterials.map((surface) => surface.id), 'surface materials');
  for (const surface of layout.surfaceMaterials) {
    if (typeof surface.notes !== 'string' || !surface.notes.trim()) errors.push('surface "' + surface.id + '": notes are required');
    if (surface.calibrationStatus === 'reference-calibrated' && !surface.physicalProperties) {
      errors.push('surface "' + surface.id + '": calibrated surface requires physical properties');
    }
    validateSurfaceProperties(surface.physicalProperties, surface.id, errors);
  }

  const kerbIds = uniqueIds(layout.kerbProfiles.map((profile) => profile.id), 'kerb profiles');
  for (const kerb of layout.kerbProfiles) {
    if (![kerb.widthM, kerb.innerHeightM, kerb.outerHeightM].every(finite) || kerb.widthM <= 0) {
      errors.push('kerb "' + kerb.id + '": width and height profile must be finite; width must be positive');
    }
    if (!surfaceIds.has(kerb.surfaceId)) {
      errors.push('kerb "' + kerb.id + '": unknown surface id "' + kerb.surfaceId + '"');
    }
    if (kerb.calibrationStatus === 'reference-calibrated' && !kerb.notes.trim()) {
      errors.push('kerb "' + kerb.id + '": calibrated profile requires provenance notes');
    }
  }

  uniqueIds(layout.centreline.map((point) => point.id), 'centreline');
  if (layout.centreline.length < 4) errors.push('closed circuit centreline requires at least four control points');
  layout.centreline.forEach((point, index) => validatePoint(
    point, index, surfaceIds, kerbIds, errors
  ));

  // Validate the closed control polygon. Adjacent segments are expected to share
  // endpoints; non-adjacent plan-view crossings are only allowed when their
  // interpolated elevations are clearly grade-separated (e.g. an overpass).
  const centrelineCount = layout.centreline.length;
  for (let i = 0; i < centrelineCount; i++) {
    const a = layout.centreline[i];
    const b = layout.centreline[(i + 1) % centrelineCount];
    if (Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) < 1e-3) {
      errors.push('centreline segment[' + i + ']: zero-length or duplicate consecutive points');
    }

    for (let j = i + 2; j < centrelineCount; j++) {
      // First and last segments are adjacent at the implicit closed-loop seam.
      if (i === 0 && j === centrelineCount - 1) continue;
      const c = layout.centreline[j];
      const d = layout.centreline[(j + 1) % centrelineCount];
      const intersection = findPlanarSegmentIntersection(a, b, c, d);
      if (!intersection) continue;
      const yA = a.y + (b.y - a.y) * intersection.ta;
      const yB = c.y + (d.y - c.y) * intersection.tb;
      if (Math.abs(yA - yB) < 1.2) {
        const message =
          'centreline control segments[' + i + '] and [' + j + ']: same-grade plan-view intersection';
        // The existing catalogue is a manually reconstructed control polygon,
        // not a surveyed final road spline. Keep such layouts loadable, but make
        // the defect visible as a warning until the geometry is replaced by
        // source-backed data. User-authored and reference-backed geometry must
        // not silently accept the same topology defect.
        if (layout.provenance?.method === 'manual-reconstruction') {
          warnings.push(message + ' (provisional source geometry)');
        } else {
          errors.push(message);
        }
      }
    }
  }

  uniqueIds(layout.boundaries.map((boundary) => boundary.id), 'boundaries');
  for (const boundary of layout.boundaries) {
    if (typeof boundary.notes !== 'string' || !boundary.notes.trim()) errors.push('boundary "' + boundary.id + '": notes are required');
  }

  uniqueIds(layout.obstacles.map((obstacle) => obstacle.id), 'obstacles');
  for (const obstacle of layout.obstacles) {
    const coords = [
      obstacle.start.x, obstacle.start.y, obstacle.start.z,
      obstacle.end.x, obstacle.end.y, obstacle.end.z,
      obstacle.heightM, obstacle.thicknessM, obstacle.restitution, obstacle.friction,
    ];
    if (!coords.every(finite)) errors.push('obstacle "' + obstacle.id + '": all geometry and contact properties must be finite');
    if (obstacle.heightM <= 0 || obstacle.thicknessM <= 0) {
      errors.push('obstacle "' + obstacle.id + '": height and thickness must be positive');
    }
    if (obstacle.restitution < 0 || obstacle.restitution > 1 || obstacle.friction < 0) {
      errors.push('obstacle "' + obstacle.id + '": restitution must be in [0,1] and friction non-negative');
    }
  }

  const validateLine = (line: { id: string; distanceFraction: number }, label: string): void => {
    if (!line.id.trim()) errors.push(label + ': stable id is required');
    if (!finite(line.distanceFraction) || line.distanceFraction < 0 || line.distanceFraction >= 1) {
      errors.push(label + ': distance fraction must be in [0,1)');
    }
  };
  validateLine(layout.startFinish, 'start/finish');
  uniqueIds(layout.sectors.map((line) => line.id), 'sectors');
  layout.sectors.forEach((line, index) => validateLine(line, 'sector[' + index + ']'));
  uniqueIds(layout.drsZones.map((zone) => zone.id), 'DRS zones');
  for (const zone of layout.drsZones) {
    validateLine(zone.detection, 'DRS detection "' + zone.id + '"');
    if (
      !finite(zone.zoneStartFraction) ||
      !finite(zone.zoneEndFraction) ||
      zone.zoneStartFraction < 0 || zone.zoneStartFraction >= 1 ||
      zone.zoneEndFraction < 0 || zone.zoneEndFraction >= 1 ||
      (zone.coversEntireLap === true
        ? zone.zoneStartFraction !== zone.zoneEndFraction
        : zone.zoneStartFraction === zone.zoneEndFraction)
    ) {
      errors.push('DRS zone "' + zone.id + '": fractions must be in [0,1); equal endpoints require coversEntireLap=true');
    }
  }

  uniqueIds(layout.gridSlots.map((slot) => slot.id), 'grid slots');
  for (const slot of layout.gridSlots) {
    if (
      !finite(slot.distanceFraction) || slot.distanceFraction < 0 || slot.distanceFraction >= 1 ||
      !finite(slot.lateralOffsetM) || !finite(slot.headingOffsetRad)
    ) {
      errors.push('grid slot "' + slot.id + '": progress, lateral offset and heading must be finite and progress in [0,1)');
    }
  }

  if (layout.pitLane) {
    if (layout.pitLane.centreline.length < 2) {
      errors.push('pit lane requires at least two centreline points');
    }
    if (
      !finite(layout.pitLane.leftWidthM) || layout.pitLane.leftWidthM <= 0 ||
      !finite(layout.pitLane.rightWidthM) || layout.pitLane.rightWidthM <= 0 ||
      !finite(layout.pitLane.speedLimitKph) || layout.pitLane.speedLimitKph <= 0
    ) {
      errors.push('pit lane widths and speed limit must be finite and positive');
    }
    if (
      typeof layout.pitLane.entryConnectorId !== 'string' || !layout.pitLane.entryConnectorId.trim() ||
      typeof layout.pitLane.exitConnectorId !== 'string' || !layout.pitLane.exitConnectorId.trim()
    ) {
      errors.push('pit lane entry and exit connector ids are required');
    }
    uniqueIds(layout.pitLane.centreline.map((point) => point.id), 'pit lane centreline');
    layout.pitLane.centreline.forEach((point, index) =>
      validatePoint(point, index, surfaceIds, kerbIds, errors, 'pitLane.centreline')
    );

    if (layout.pitLane.entryConnectorId !== layout.pitLane.entryConnector.id) {
      errors.push('pit lane entry connector reference does not match the authored connector id');
    }
    if (layout.pitLane.exitConnectorId !== layout.pitLane.exitConnector.id) {
      errors.push('pit lane exit connector reference does not match the authored connector id');
    }

    const trackAttachment = (fraction: number, lateralOffsetM: number) => {
      const points = layout.centreline;
      const segmentLengths = points.map((point, index) => {
        const next = points[(index + 1) % points.length];
        return Math.hypot(next.x - point.x, next.y - point.y, next.z - point.z);
      });
      const total = segmentLengths.reduce((sum, length) => sum + length, 0);
      let target = fraction * total;
      let index = 0;
      while (index < segmentLengths.length - 1 && target > segmentLengths[index]) {
        target -= segmentLengths[index];
        index++;
      }
      const a = points[index];
      const b = points[(index + 1) % points.length];
      const t = segmentLengths[index] > 1e-9 ? target / segmentLengths[index] : 0;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dz = b.z - a.z;
      const horizontalLength = Math.hypot(dx, dz);
      const rightX = horizontalLength > 1e-9 ? -dz / horizontalLength : 1;
      const rightZ = horizontalLength > 1e-9 ? dx / horizontalLength : 0;
      return {
        x: a.x + dx * t + rightX * lateralOffsetM,
        y: a.y + dy * t,
        z: a.z + dz * t + rightZ * lateralOffsetM,
      };
    };
    const distance3 = (
      a: { x: number; y: number; z: number },
      b: { x: number; y: number; z: number }
    ) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

    const validateConnector = (
      connector: TrackPitLaneConnector,
      expectedKind: 'entry' | 'exit',
      label: string
    ) => {
      if (connector.kind !== expectedKind) {
        errors.push(label + ': connector kind must be ' + expectedKind);
      }
      if (connector.centreline.length < 2) {
        errors.push(label + ': connector requires at least two centreline points');
      }
      if (
        !finite(connector.mainTrackDistanceFraction) ||
        connector.mainTrackDistanceFraction < 0 ||
        connector.mainTrackDistanceFraction >= 1 ||
        !finite(connector.mainTrackLateralOffsetM)
      ) {
        errors.push(label + ': main-track attachment fraction and lateral offset must be finite; fraction must be in [0,1)');
      }
      uniqueIds(connector.centreline.map((point) => point.id), label + ' centreline');
      connector.centreline.forEach((point, index) =>
        validatePoint(point, index, surfaceIds, kerbIds, errors, label + '.centreline')
      );
      if (connector.centreline.length < 2 ||
          !finite(connector.mainTrackDistanceFraction) ||
          connector.mainTrackDistanceFraction < 0 ||
          connector.mainTrackDistanceFraction >= 1 ||
          !finite(connector.mainTrackLateralOffsetM)) return;

      const anchor = trackAttachment(
        connector.mainTrackDistanceFraction,
        connector.mainTrackLateralOffsetM
      );
      const trackEndpoint = expectedKind === 'entry'
        ? connector.centreline[0]
        : connector.centreline[connector.centreline.length - 1];
      if (distance3(anchor, trackEndpoint) > 1) {
        errors.push(label + ': connector track endpoint must meet its authored main-track attachment within 1 m');
      }
    };

    validateConnector(layout.pitLane.entryConnector, 'entry', 'pit lane entry connector');
    validateConnector(layout.pitLane.exitConnector, 'exit', 'pit lane exit connector');

    if (
      layout.pitLane.entryConnector.centreline.length >= 2 &&
      distance3(
        layout.pitLane.entryConnector.centreline[layout.pitLane.entryConnector.centreline.length - 1],
        layout.pitLane.centreline[0]
      ) > 0.25
    ) {
      errors.push('pit lane entry connector must join the first pit-lane point within 0.25 m');
    }
    if (
      layout.pitLane.exitConnector.centreline.length >= 2 &&
      distance3(
        layout.pitLane.exitConnector.centreline[0],
        layout.pitLane.centreline[layout.pitLane.centreline.length - 1]
      ) > 0.25
    ) {
      errors.push('pit lane exit connector must join the final pit-lane point within 0.25 m');
    }
    if (layout.pitLane.entryConnector.mainTrackDistanceFraction ===
        layout.pitLane.exitConnector.mainTrackDistanceFraction) {
      errors.push('pit lane entry and exit must attach at different main-track fractions');
    }

    uniqueIds(layout.pitLane.pitBoxes.map((box) => box.id), 'pit boxes');
    uniqueIds(layout.pitLane.pitBoxIds, 'pit box id references');
    if (
      layout.pitLane.pitBoxIds.length !== layout.pitLane.pitBoxes.length ||
      layout.pitLane.pitBoxes.some((box) => !layout.pitLane!.pitBoxIds.includes(box.id))
    ) {
      errors.push('pit box id references must exactly match authored pit-box definitions');
    }

    const laneSegmentLengths = layout.pitLane.centreline.slice(0, -1).map((point, index) => {
      const next = layout.pitLane!.centreline[index + 1];
      return Math.hypot(next.x - point.x, next.y - point.y, next.z - point.z);
    });
    const laneTotalLength = laneSegmentLengths.reduce((sum, length) => sum + length, 0);
    for (const box of layout.pitLane.pitBoxes) {
      if (
        !finite(box.distanceFraction) || box.distanceFraction < 0 || box.distanceFraction > 1 ||
        !finite(box.lateralOffsetM) ||
        !finite(box.lengthM) || box.lengthM <= 0 ||
        !finite(box.widthM) || box.widthM <= 0 ||
        !finite(box.headingOffsetRad)
      ) {
        errors.push('pit box "' + box.id + '": progress, offset and heading must be finite; progress in [0,1] and dimensions positive');
        continue;
      }
      if (laneTotalLength <= 1e-6) {
        errors.push('pit box "' + box.id + '": pit-lane centreline must have positive length');
        continue;
      }
      let target = box.distanceFraction * laneTotalLength;
      let segmentIndex = Math.max(0, laneSegmentLengths.length - 1);
      for (let i = 0; i < laneSegmentLengths.length; i++) {
        segmentIndex = i;
        if (target <= laneSegmentLengths[i] || i === laneSegmentLengths.length - 1) break;
        target -= laneSegmentLengths[i];
      }
      const a = layout.pitLane.centreline[segmentIndex];
      const b = layout.pitLane.centreline[segmentIndex + 1];
      const t = laneSegmentLengths[segmentIndex] > 1e-9
        ? target / laneSegmentLengths[segmentIndex] : 0;
      const leftWidth = a.leftWidthM + (b.leftWidthM - a.leftWidthM) * t;
      const rightWidth = a.rightWidthM + (b.rightWidthM - a.rightWidthM) * t;
      if (
        box.lateralOffsetM - box.widthM * 0.5 < -leftWidth ||
        box.lateralOffsetM + box.widthM * 0.5 > rightWidth
      ) {
        errors.push('pit box "' + box.id + '": box width extends beyond the authored pit-lane road envelope');
      }
    }
  }

  return { valid: errors.length === 0, errors, warnings };
}

export function assertCanonicalTrackLayout(layout: CanonicalTrackLayout): void {
  const result = validateCanonicalTrackLayout(layout);
  if (!result.valid) {
    throw new Error(
      'Invalid canonical track layout "' + layout.layoutId + '":\n - ' +
      result.errors.join('\n - ')
    );
  }
}
