import { CompactCircuitBlueprint } from './trackBuilder';

/**
 * 4 Iconic Classic F1 Circuits + Skidpad Vehicle Dynamics Proving Ground.
 */
export const CLASSIC_CIRCUIT_BLUEPRINTS: CompactCircuitBlueprint[] = [
  {
    id: 'old_hockenheim',
    name: 'Old Hockenheimring (Pre-2002 Forest Layout)',
    country: 'Germany',
    city: 'Hockenheim',
    category: 'classic',
    officialLengthM: 6823,
    lapsDefault: 45,
    defaultTimeOfDay: 'noon',
    floodlights: false,
    theme: 'forest_hills',
    sectorSplits: [0.34, 0.72],
    drsZones: [
      { id: 'DRS1', detectionStartFrac: 0.14, zoneStartFrac: 0.18, zoneEndFrac: 0.31 },
      { id: 'DRS2', detectionStartFrac: 0.56, zoneStartFrac: 0.60, zoneEndFrac: 0.74 },
    ],
    lapRecordDisplay: '1:40.068',
    defaultWidth: 13.5,
    defaultRunoff: 'grass',
    segments: [
      { kind: 'straight', length: 580 },
      { kind: 'turn', length: 110, angleDeg: -85 }, // Nordkurve
      { kind: 'straight', length: 1180 }, // Forest straight 1
      { kind: 'turn', length: 65, angleDeg: -75 }, // Jim Clark chicane
      { kind: 'turn', length: 65, angleDeg: 75 },
      { kind: 'straight', length: 1120 }, // Forest straight 2
      { kind: 'turn', length: 145, angleDeg: -165 }, // Ostkurve
      { kind: 'straight', length: 1080 }, // Return straight 3
      { kind: 'turn', length: 65, angleDeg: -75 }, // Ayrton Senna chicane
      { kind: 'turn', length: 65, angleDeg: 75 },
      { kind: 'straight', length: 760 }, // Toward Motodrom
      { kind: 'turn', length: 125, angleDeg: -95 }, // Agip
      { kind: 'turn', length: 140, angleDeg: 135 }, // Sachs Kurve
      { kind: 'turn', length: 110, angleDeg: -115 }, // Sudkurve
      { kind: 'straight', length: 420 },
    ],
  },
  {
    id: 'nurburgring_gp',
    name: 'Nurburgring GP-Strecke',
    country: 'Germany',
    city: 'Nurburg',
    category: 'classic',
    officialLengthM: 5148,
    lapsDefault: 60,
    defaultTimeOfDay: 'noon',
    floodlights: false,
    theme: 'mountain_alpine',
    sectorSplits: [0.31, 0.66],
    drsZones: [
      { id: 'DRS1', detectionStartFrac: 0.94, zoneStartFrac: 0.01, zoneEndFrac: 0.12 },
      { id: 'DRS2', detectionStartFrac: 0.68, zoneStartFrac: 0.72, zoneEndFrac: 0.85 },
    ],
    lapRecordDisplay: '1:28.139',
    defaultWidth: 13.5,
    defaultRunoff: 'gravel',
    segments: [
      { kind: 'straight', length: 720 },
      { kind: 'turn', length: 80, angleDeg: -135, elevDelta: -8 }, // T1 Yokohama-S
      { kind: 'turn', length: 85, angleDeg: 115, elevDelta: -4 },
      { kind: 'turn', length: 95, angleDeg: 85 },
      { kind: 'turn', length: 135, angleDeg: -120 }, // Mercedes Arena exit
      { kind: 'straight', length: 340, elevDelta: -10 },
      { kind: 'turn', length: 110, angleDeg: 105 }, // Ford Kurve
      { kind: 'straight', length: 480, elevDelta: -14 },
      { kind: 'turn', length: 115, angleDeg: -140 }, // Dunlop Hairpin
      { kind: 'straight', length: 380, elevDelta: 16 }, // Schumacher-S uphill
      { kind: 'turn', length: 120, angleDeg: 75 },
      { kind: 'turn', length: 120, angleDeg: -75 },
      { kind: 'straight', length: 420, elevDelta: 10 },
      { kind: 'turn', length: 115, angleDeg: -105 }, // Bit Kurve
      { kind: 'straight', length: 680 },
      { kind: 'turn', length: 65, angleDeg: -75 }, // NGK Chicane
      { kind: 'turn', length: 65, angleDeg: 75 },
      { kind: 'turn', length: 110, angleDeg: -95, elevDelta: 10 }, // Coca-Cola Kurve
      { kind: 'straight', length: 320 },
    ],
  },
  {
    id: 'sepang',
    name: 'Sepang International Circuit',
    country: 'Malaysia',
    city: 'Sepang',
    category: 'classic',
    officialLengthM: 5543,
    lapsDefault: 56,
    defaultTimeOfDay: 'sunset',
    floodlights: false,
    theme: 'park_city',
    sectorSplits: [0.33, 0.67],
    drsZones: [
      { id: 'DRS1', detectionStartFrac: 0.94, zoneStartFrac: 0.01, zoneEndFrac: 0.14 },
      { id: 'DRS2', detectionStartFrac: 0.78, zoneStartFrac: 0.81, zoneEndFrac: 0.92 },
    ],
    lapRecordDisplay: '1:34.080',
    defaultWidth: 16.0, // Signature wide Hermann Tilke overtaking track
    defaultRunoff: 'gravel',
    segments: [
      { kind: 'straight', length: 880 },
      { kind: 'turn', length: 90, angleDeg: -145 }, // T1
      { kind: 'turn', length: 85, angleDeg: 115 }, // T2
      { kind: 'straight', length: 340 },
      { kind: 'turn', length: 135, angleDeg: -115 }, // T4
      { kind: 'straight', length: 280 },
      { kind: 'turn', length: 165, angleDeg: 85 }, // T5-6 ultra-fast S
      { kind: 'turn', length: 165, angleDeg: -95 },
      { kind: 'turn', length: 145, angleDeg: -115 }, // T7-8 double apex right
      { kind: 'straight', length: 320 },
      { kind: 'turn', length: 95, angleDeg: 135 }, // T9 hairpin
      { kind: 'straight', length: 280 },
      { kind: 'turn', length: 120, angleDeg: -95 }, // T11
      { kind: 'turn', length: 110, angleDeg: 75 }, // T12
      { kind: 'turn', length: 130, angleDeg: -115 }, // T14
      { kind: 'straight', length: 880 }, // Back straight
      { kind: 'turn', length: 90, angleDeg: 165 }, // T15 hairpin onto main straight
      { kind: 'straight', length: 380 },
    ],
  },
  {
    id: 'istanbul_park',
    name: 'Intercity Istanbul Park',
    country: 'Turkey',
    city: 'Istanbul',
    category: 'classic',
    officialLengthM: 5338,
    lapsDefault: 58,
    defaultTimeOfDay: 'noon',
    floodlights: false,
    theme: 'forest_hills',
    sectorSplits: [0.33, 0.67],
    drsZones: [
      { id: 'DRS1', detectionStartFrac: 0.94, zoneStartFrac: 0.01, zoneEndFrac: 0.11 },
      { id: 'DRS2', detectionStartFrac: 0.65, zoneStartFrac: 0.69, zoneEndFrac: 0.81 },
    ],
    lapRecordDisplay: '1:24.770',
    defaultWidth: 14.5,
    defaultRunoff: 'tarmac',
    segments: [
      { kind: 'straight', length: 560 },
      { kind: 'turn', length: 85, angleDeg: 105, elevDelta: -12 }, // T1 Turkish Corkscrew
      { kind: 'straight', length: 240 },
      { kind: 'turn', length: 145, angleDeg: -105, elevDelta: 10 }, // T3
      { kind: 'turn', length: 85, angleDeg: 90 }, // T4
      { kind: 'turn', length: 85, angleDeg: -85 }, // T5
      { kind: 'straight', length: 280 },
      { kind: 'turn', length: 120, angleDeg: -105 }, // T7
      { kind: 'straight', length: 220 },
      { kind: 'turn', length: 340, angleDeg: 185, bankingDeg: 7 }, // Iconic Turn 8 Quad-Apex Left!
      { kind: 'straight', length: 420 },
      { kind: 'turn', length: 75, angleDeg: -80 }, // T9-10 chicane
      { kind: 'turn', length: 75, angleDeg: 80 },
      { kind: 'straight', length: 880 }, // Back straight
      { kind: 'turn', length: 85, angleDeg: 125 }, // T12
      { kind: 'turn', length: 75, angleDeg: -95 }, // T13
      { kind: 'turn', length: 85, angleDeg: 95 }, // T14
      { kind: 'straight', length: 320 },
    ],
  },
];
