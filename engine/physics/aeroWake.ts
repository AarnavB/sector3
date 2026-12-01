export interface WakeInfluenceInput {
  /** Positive distance from the leading car's rear reference to the follower, metres. */
  longitudinalGapM: number;
  lateralOffsetM: number;
  headingAlignment: number;
}

export interface WakeInfluence {
  intensity: number;
  frontLoadLoss: number;
  rearLoadLoss: number;
  floorLoadLoss: number;
  dragReduction: number;
}

/**
 * Low-cost continuous wake envelope. The widening/recovery lengths are
 * provisional real-time approximations, not CFD-derived or measured F1 data.
 */
export function evaluateWakeInfluence(input: WakeInfluenceInput): WakeInfluence {
  const gap = Number.isFinite(input.longitudinalGapM) ? Math.max(0, input.longitudinalGapM) : 0;
  const lateral = Number.isFinite(input.lateralOffsetM) ? Math.abs(input.lateralOffsetM) : 1e6;
  const alignment = Number.isFinite(input.headingAlignment)
    ? Math.max(0, Math.min(1, input.headingAlignment))
    : 0;

  // Wake starts building behind the car, then recovers continuously with distance.
  const build = 1 - Math.exp(-gap / 4.5);
  const recovery = Math.exp(-gap / 78);
  const wakeWidthM = 1.05 + gap * 0.028;
  const lateralEnvelope = Math.exp(-0.5 * (lateral / wakeWidthM) ** 2);
  const intensity = Math.max(0, Math.min(1, build * recovery * lateralEnvelope * alignment));

  return {
    intensity,
    frontLoadLoss: intensity * 0.28,
    rearLoadLoss: intensity * 0.16,
    floorLoadLoss: intensity * 0.11,
    dragReduction: intensity * 0.17,
  };
}
