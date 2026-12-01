import type { TrackCanonicalCentrelinePoint, TrackPitLaneGeometry } from '../types';

/**
 * Returns the connected driveable pit route in travel order:
 * main track -> entry connector -> pit lane -> exit connector -> main track.
 * Connector endpoint continuity is enforced by validateCanonicalTrackLayout.
 */
export function getPitLaneRouteCentreline(
  pitLane: TrackPitLaneGeometry
): TrackCanonicalCentrelinePoint[] {
  return [
    // The duplicated connector/lane junctions use the pit-lane endpoint's
    // cross-section and surface metadata, rather than blending connector defaults
    // into the pit lane at the first/last physical sample.
    ...pitLane.entryConnector.centreline.slice(0, -1),
    ...pitLane.centreline,
    ...pitLane.exitConnector.centreline.slice(1),
  ];
}
