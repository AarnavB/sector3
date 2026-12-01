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
    ...pitLane.entryConnector.centreline,
    ...pitLane.centreline.slice(1),
    ...pitLane.exitConnector.centreline.slice(1),
  ];
}
