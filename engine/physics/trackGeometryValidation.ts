import type {
  CanonicalTrackLayout,
  TrackCanonicalCentrelinePoint,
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
