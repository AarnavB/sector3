import { CompactCircuitBlueprint } from './trackBuilder';

/**
 * All 24 Circuits of the Modern FIA F1 Calendar.
 * Each blueprint captures the recognizable corner geometry, elevation profile,
 * banking, kerbs, runoff surfaces, DRS zones, and venue lighting/theme.
 */
export const MODERN_CIRCUIT_BLUEPRINTS: CompactCircuitBlueprint[] = [
  // 1. Bahrain
  {
    id: 'bahrain',
    name: 'Bahrain International Circuit',
    country: 'Bahrain',
    city: 'Sakhir',
    category: 'modern',
    calendarRound: 1,
    officialLengthM: 5412,
    lapsDefault: 57,
    defaultTimeOfDay: 'night',
    floodlights: true,
    theme: 'desert_night',
    sectorSplits: [0.31, 0.68],
    drsZones: [
      { id: 'DRS1', detectionStartFrac: 0.94, zoneStartFrac: 0.02, zoneEndFrac: 0.14 },
      { id: 'DRS2', detectionStartFrac: 0.17, zoneStartFrac: 0.2, zoneEndFrac: 0.29 },
      { id: 'DRS3', detectionStartFrac: 0.72, zoneStartFrac: 0.76, zoneEndFrac: 0.88 },
    ],
    lapRecordDisplay: '1:31.447',
    defaultWidth: 14.5,
    defaultRunoff: 'tarmac',
    segments: [
      { kind: 'straight', length: 920 },
      { kind: 'turn', length: 95, angleDeg: -125, elevDelta: 3 }, // T1 hairpin
      { kind: 'turn', length: 75, angleDeg: 45 }, // T2
      { kind: 'turn', length: 70, angleDeg: -15 }, // T3
      { kind: 'straight', length: 580, elevDelta: 4 },
      { kind: 'turn', length: 105, angleDeg: -105 }, // T4
      { kind: 'turn', length: 75, angleDeg: 45 }, // T5
      { kind: 'turn', length: 70, angleDeg: -50 }, // T6
      { kind: 'turn', length: 85, angleDeg: 55 }, // T7
      { kind: 'straight', length: 240, elevDelta: -5 },
      { kind: 'turn', length: 85, angleDeg: -145 }, // T8 hairpin
      { kind: 'straight', length: 340 },
      { kind: 'turn', length: 110, angleDeg: 105 }, // T9-T10 double apex left
      { kind: 'straight', length: 650, elevDelta: 3 },
      { kind: 'turn', length: 140, angleDeg: 85 }, // T11
      { kind: 'turn', length: 160, angleDeg: -75 }, // T12
      { kind: 'turn', length: 115, angleDeg: -105, elevDelta: -3 }, // T13
      { kind: 'straight', length: 760 },
      { kind: 'turn', length: 115, angleDeg: -95 }, // T14-15 final corner
      { kind: 'straight', length: 280 },
    ],
  },
  // 2. Jeddah
  {
    id: 'jeddah',
    name: 'Jeddah Corniche Circuit',
    country: 'Saudi Arabia',
    city: 'Jeddah',
    category: 'modern',
    calendarRound: 2,
    officialLengthM: 6174,
    lapsDefault: 50,
    defaultTimeOfDay: 'night',
    floodlights: true,
    theme: 'street_night',
    sectorSplits: [0.34, 0.67],
    drsZones: [
      { id: 'DRS1', detectionStartFrac: 0.95, zoneStartFrac: 0.01, zoneEndFrac: 0.11 },
      { id: 'DRS2', detectionStartFrac: 0.56, zoneStartFrac: 0.6, zoneEndFrac: 0.72 },
      { id: 'DRS3', detectionStartFrac: 0.82, zoneStartFrac: 0.85, zoneEndFrac: 0.96 },
    ],
    lapRecordDisplay: '1:30.734',
    defaultWidth: 12.0,
    defaultRunoff: 'tarmac',
    segments: [
      { kind: 'straight', length: 780 },
      { kind: 'turn', length: 85, angleDeg: 95 }, // T1
      { kind: 'turn', length: 70, angleDeg: -95 }, // T2
      { kind: 'straight', length: 340 },
      { kind: 'turn', length: 180, angleDeg: -35 },
      { kind: 'turn', length: 190, angleDeg: 40 },
      { kind: 'turn', length: 180, angleDeg: -35 },
      { kind: 'turn', length: 170, angleDeg: 35 },
      { kind: 'turn', length: 200, angleDeg: -45 },
      { kind: 'straight', length: 480 },
      { kind: 'turn', length: 175, angleDeg: 145, bankingDeg: 12 }, // T13 banked hairpin
      { kind: 'straight', length: 520 },
      { kind: 'turn', length: 150, angleDeg: 35 },
      { kind: 'turn', length: 140, angleDeg: -45 },
      { kind: 'turn', length: 150, angleDeg: 40 },
      { kind: 'straight', length: 760 },
      { kind: 'turn', length: 150, angleDeg: -50 },
      { kind: 'straight', length: 650 },
      { kind: 'turn', length: 100, angleDeg: 175 }, // T27 final hairpin
      { kind: 'straight', length: 420 },
    ],
  },
  // 3. Albert Park
  {
    id: 'albert_park',
    name: 'Albert Park Circuit',
    country: 'Australia',
    city: 'Melbourne',
    category: 'modern',
    calendarRound: 3,
    officialLengthM: 5278,
    lapsDefault: 58,
    defaultTimeOfDay: 'noon',
    floodlights: false,
    theme: 'park_city',
    sectorSplits: [0.3, 0.64],
    drsZones: [
      { id: 'DRS1', detectionStartFrac: 0.93, zoneStartFrac: 0.02, zoneEndFrac: 0.11 },
      { id: 'DRS2', detectionStartFrac: 0.14, zoneStartFrac: 0.17, zoneEndFrac: 0.25 },
      { id: 'DRS3', detectionStartFrac: 0.44, zoneStartFrac: 0.47, zoneEndFrac: 0.56 },
    ],
    lapRecordDisplay: '1:19.813',
    defaultWidth: 13.0,
    defaultRunoff: 'grass',
    segments: [
      { kind: 'straight', length: 680 },
      { kind: 'turn', length: 90, angleDeg: -85 }, // T1
      { kind: 'turn', length: 75, angleDeg: 65 }, // T2
      { kind: 'straight', length: 450 },
      { kind: 'turn', length: 95, angleDeg: -105 }, // T3
      { kind: 'turn', length: 90, angleDeg: 75 }, // T4
      { kind: 'straight', length: 340 },
      { kind: 'turn', length: 110, angleDeg: -85, runoff: 'gravel' }, // T6
      { kind: 'straight', length: 780 },
      { kind: 'turn', length: 110, angleDeg: -65 }, // T9-10 fast chicane
      { kind: 'turn', length: 110, angleDeg: 65 },
      { kind: 'straight', length: 460 },
      { kind: 'turn', length: 105, angleDeg: -100, runoff: 'gravel' }, // T11
      { kind: 'straight', length: 320 },
      { kind: 'turn', length: 110, angleDeg: -80 }, // T12
      { kind: 'turn', length: 115, angleDeg: -95 }, // T13
      { kind: 'turn', length: 90, angleDeg: 55 }, // T14
      { kind: 'turn', length: 95, angleDeg: -100 }, // Final
      { kind: 'straight', length: 320 },
    ],
  },
  // 4. Suzuka
  {
    id: 'suzuka',
    name: 'Suzuka International Racing Course',
    country: 'Japan',
    city: 'Suzuka',
    category: 'modern',
    calendarRound: 4,
    officialLengthM: 5807,
    lapsDefault: 53,
    defaultTimeOfDay: 'noon',
    floodlights: false,
    theme: 'forest_hills',
    sectorSplits: [0.33, 0.68],
    drsZones: [{ id: 'DRS1', detectionStartFrac: 0.92, zoneStartFrac: 0.01, zoneEndFrac: 0.12 }],
    lapRecordDisplay: '1:30.983',
    defaultWidth: 12.5,
    defaultRunoff: 'gravel',
    segments: [
      { kind: 'straight', length: 680, elevDelta: -6 },
      { kind: 'turn', length: 170, angleDeg: -115, elevDelta: -4 }, // T1-T2
      { kind: 'turn', length: 140, angleDeg: 95, elevDelta: 5 }, // S curves
      { kind: 'turn', length: 130, angleDeg: -80, elevDelta: 4 },
      { kind: 'turn', length: 130, angleDeg: 75, elevDelta: 4 },
      { kind: 'turn', length: 175, angleDeg: 115, elevDelta: 5 }, // Dunlop
      { kind: 'straight', length: 240 },
      { kind: 'turn', length: 105, angleDeg: -75 }, // Degner 1
      { kind: 'straight', length: 120, elevDelta: -4 },
      { kind: 'turn', length: 95, angleDeg: -85 }, // Degner 2
      { kind: 'straight', length: 290 },
      { kind: 'turn', length: 95, angleDeg: 165, elevDelta: -3 }, // Hairpin
      { kind: 'straight', length: 350, elevDelta: 6 },
      { kind: 'turn', length: 260, angleDeg: -135 }, // Spoon curve
      { kind: 'straight', length: 820, elevDelta: -8 }, // Back straight
      { kind: 'turn', length: 145, angleDeg: 75 }, // 130R
      { kind: 'straight', length: 320, elevDelta: -3 },
      { kind: 'turn', length: 75, angleDeg: -75 }, // Casio triangle chicane
      { kind: 'turn', length: 75, angleDeg: 75 },
      { kind: 'turn', length: 110, angleDeg: -65, elevDelta: 4 },
      { kind: 'straight', length: 260 },
    ],
  },
  // 5. Shanghai
  {
    id: 'shanghai',
    name: 'Shanghai International Circuit',
    country: 'China',
    city: 'Shanghai',
    category: 'modern',
    calendarRound: 5,
    officialLengthM: 5451,
    lapsDefault: 56,
    defaultTimeOfDay: 'noon',
    floodlights: false,
    theme: 'stadium_flat',
    sectorSplits: [0.32, 0.66],
    drsZones: [
      { id: 'DRS1', detectionStartFrac: 0.94, zoneStartFrac: 0.02, zoneEndFrac: 0.12 },
      { id: 'DRS2', detectionStartFrac: 0.68, zoneStartFrac: 0.72, zoneEndFrac: 0.87 },
    ],
    lapRecordDisplay: '1:32.238',
    defaultWidth: 14.5,
    defaultRunoff: 'tarmac',
    segments: [
      { kind: 'straight', length: 650 },
      { kind: 'turn', length: 280, angleDeg: -235, elevDelta: 4 }, // Iconic T1-2-3 snail
      { kind: 'turn', length: 110, angleDeg: 95, elevDelta: -3 }, // T4
      { kind: 'straight', length: 420 },
      { kind: 'turn', length: 95, angleDeg: -145 }, // T6 hairpin
      { kind: 'straight', length: 280 },
      { kind: 'turn', length: 150, angleDeg: 75 }, // T7
      { kind: 'turn', length: 150, angleDeg: -85 }, // T8
      { kind: 'turn', length: 120, angleDeg: 95 }, // T9-10
      { kind: 'straight', length: 340 },
      { kind: 'turn', length: 100, angleDeg: 110 }, // T11
      { kind: 'turn', length: 170, angleDeg: -155, bankingDeg: 6 }, // T12-13 onto back straight
      { kind: 'straight', length: 1150 }, // 1.17 km back straight
      { kind: 'turn', length: 85, angleDeg: -165 }, // T14 hairpin
      { kind: 'straight', length: 290 },
      { kind: 'turn', length: 100, angleDeg: 85 }, // T16 final corner
      { kind: 'straight', length: 320 },
    ],
  },
  // 6. Miami
  {
    id: 'miami',
    name: 'Miami International Autodrome',
    country: 'USA',
    city: 'Miami Gardens',
    category: 'modern',
    calendarRound: 6,
    officialLengthM: 5412,
    lapsDefault: 57,
    defaultTimeOfDay: 'noon',
    floodlights: false,
    theme: 'stadium_flat',
    sectorSplits: [0.32, 0.67],
    drsZones: [
      { id: 'DRS1', detectionStartFrac: 0.95, zoneStartFrac: 0.02, zoneEndFrac: 0.11 },
      { id: 'DRS2', detectionStartFrac: 0.25, zoneStartFrac: 0.29, zoneEndFrac: 0.43 },
      { id: 'DRS3', detectionStartFrac: 0.72, zoneStartFrac: 0.76, zoneEndFrac: 0.90 },
    ],
    lapRecordDisplay: '1:29.708',
    defaultWidth: 13.5,
    defaultRunoff: 'tarmac',
    segments: [
      { kind: 'straight', length: 620 },
      { kind: 'turn', length: 95, angleDeg: 95 },
      { kind: 'straight', length: 260 },
      { kind: 'turn', length: 140, angleDeg: -55 },
      { kind: 'turn', length: 140, angleDeg: 65 },
      { kind: 'turn', length: 170, angleDeg: -105 },
      { kind: 'straight', length: 880 },
      { kind: 'turn', length: 95, angleDeg: 105 },
      { kind: 'straight', length: 260, elevDelta: 4 },
      { kind: 'turn', length: 90, angleDeg: 85 },
      { kind: 'turn', length: 80, angleDeg: -95 },
      { kind: 'turn', length: 80, angleDeg: 75 },
      { kind: 'straight', length: 220, elevDelta: -4 },
      { kind: 'turn', length: 100, angleDeg: 145 },
      { kind: 'straight', length: 980 },
      { kind: 'turn', length: 95, angleDeg: 90 },
      { kind: 'straight', length: 340 },
    ],
  },
  // 7. Imola
  {
    id: 'imola',
    name: 'Autodromo Enzo e Dino Ferrari',
    country: 'Italy',
    city: 'Imola',
    category: 'modern',
    calendarRound: 7,
    officialLengthM: 4909,
    lapsDefault: 63,
    defaultTimeOfDay: 'noon',
    floodlights: false,
    theme: 'forest_hills',
    sectorSplits: [0.33, 0.67],
    drsZones: [{ id: 'DRS1', detectionStartFrac: 0.93, zoneStartFrac: 0.01, zoneEndFrac: 0.14 }],
    lapRecordDisplay: '1:15.484',
    defaultWidth: 12.0,
    defaultRunoff: 'gravel',
    segments: [
      { kind: 'straight', length: 780 },
      { kind: 'turn', length: 90, angleDeg: 75 }, // Tamburello
      { kind: 'turn', length: 90, angleDeg: -60 },
      { kind: 'turn', length: 95, angleDeg: 70 },
      { kind: 'straight', length: 380 },
      { kind: 'turn', length: 85, angleDeg: -65 }, // Villeneuve
      { kind: 'turn', length: 85, angleDeg: 70 },
      { kind: 'turn', length: 105, angleDeg: 135, elevDelta: -8 }, // Tosa hairpin
      { kind: 'straight', length: 420, elevDelta: 12 }, // Climb to Piratella
      { kind: 'turn', length: 135, angleDeg: 85 }, // Piratella
      { kind: 'straight', length: 320, elevDelta: -10 },
      { kind: 'turn', length: 145, angleDeg: -120 }, // Acque Minerali
      { kind: 'straight', length: 350, elevDelta: 10 },
      { kind: 'turn', length: 75, angleDeg: 75 }, // Variante Alta
      { kind: 'turn', length: 75, angleDeg: -75 },
      { kind: 'straight', length: 560, elevDelta: -8 },
      { kind: 'turn', length: 125, angleDeg: 95 }, // Rivazza 1
      { kind: 'turn', length: 120, angleDeg: 85 }, // Rivazza 2
      { kind: 'straight', length: 420 },
    ],
  },
  // 8. Monaco
  {
    id: 'monaco',
    name: 'Circuit de Monaco',
    country: 'Monaco',
    city: 'Monte Carlo',
    category: 'modern',
    calendarRound: 8,
    officialLengthM: 3337,
    lapsDefault: 78,
    defaultTimeOfDay: 'noon',
    floodlights: false,
    theme: 'harbor_monaco',
    sectorSplits: [0.34, 0.68],
    drsZones: [{ id: 'DRS1', detectionStartFrac: 0.94, zoneStartFrac: 0.01, zoneEndFrac: 0.11 }],
    lapRecordDisplay: '1:12.909',
    defaultWidth: 10.0,
    defaultRunoff: 'tarmac',
    segments: [
      { kind: 'straight', length: 340 },
      { kind: 'turn', length: 65, angleDeg: -105 }, // Sainte Devote
      { kind: 'straight', length: 340, elevDelta: 22 }, // Beau Rivage climb
      { kind: 'turn', length: 90, angleDeg: 65 }, // Massenet
      { kind: 'turn', length: 85, angleDeg: -95 }, // Casino
      { kind: 'straight', length: 240, elevDelta: -14 },
      { kind: 'turn', length: 60, angleDeg: -95 }, // Mirabeau
      { kind: 'turn', length: 55, angleDeg: 175, elevDelta: -10 }, // Fairmont Hairpin
      { kind: 'turn', length: 60, angleDeg: -85 }, // Portier
      { kind: 'straight', length: 480, elevDelta: -5 }, // Tunnel
      { kind: 'turn', length: 65, angleDeg: 75 }, // Nouvelle Chicane
      { kind: 'turn', length: 65, angleDeg: -75 },
      { kind: 'straight', length: 240 },
      { kind: 'turn', length: 75, angleDeg: 85 }, // Tabac
      { kind: 'turn', length: 90, angleDeg: -65 }, // Swimming pool
      { kind: 'turn', length: 90, angleDeg: 70 },
      { kind: 'turn', length: 65, angleDeg: -145 }, // Rascasse
      { kind: 'turn', length: 65, angleDeg: -75 }, // Anthony Noghes
      { kind: 'straight', length: 220 },
    ],
  },
  // 9. Montreal
  {
    id: 'montreal',
    name: 'Circuit Gilles-Villeneuve',
    country: 'Canada',
    city: 'Montreal',
    category: 'modern',
    calendarRound: 9,
    officialLengthM: 4361,
    lapsDefault: 70,
    defaultTimeOfDay: 'noon',
    floodlights: false,
    theme: 'park_city',
    sectorSplits: [0.31, 0.65],
    drsZones: [
      { id: 'DRS1', detectionStartFrac: 0.94, zoneStartFrac: 0.02, zoneEndFrac: 0.11 },
      { id: 'DRS2', detectionStartFrac: 0.72, zoneStartFrac: 0.76, zoneEndFrac: 0.89 },
    ],
    lapRecordDisplay: '1:13.078',
    defaultWidth: 12.5,
    defaultRunoff: 'grass',
    segments: [
      { kind: 'straight', length: 420 },
      { kind: 'turn', length: 70, angleDeg: 65 }, // T1
      { kind: 'turn', length: 85, angleDeg: -145 }, // T2 Senna hairpin
      { kind: 'straight', length: 340 },
      { kind: 'turn', length: 65, angleDeg: -75 }, // T3-4 chicane
      { kind: 'turn', length: 65, angleDeg: 75 },
      { kind: 'straight', length: 450 },
      { kind: 'turn', length: 70, angleDeg: 75 }, // T6-7 chicane
      { kind: 'turn', length: 70, angleDeg: -75 },
      { kind: 'straight', length: 480 },
      { kind: 'turn', length: 65, angleDeg: -70 }, // T8-9 chicane
      { kind: 'turn', length: 65, angleDeg: 70 },
      { kind: 'straight', length: 380 },
      { kind: 'turn', length: 75, angleDeg: -175 }, // L'Epingle hairpin
      { kind: 'straight', length: 980 }, // Casino straight
      { kind: 'turn', length: 65, angleDeg: -80 }, // Wall of Champions chicane
      { kind: 'turn', length: 65, angleDeg: 80 },
      { kind: 'straight', length: 260 },
    ],
  },
  // 10. Barcelona
  {
    id: 'barcelona',
    name: 'Circuit de Barcelona-Catalunya',
    country: 'Spain',
    city: 'Montmelo',
    category: 'modern',
    calendarRound: 10,
    officialLengthM: 4657,
    lapsDefault: 66,
    defaultTimeOfDay: 'noon',
    floodlights: false,
    theme: 'mountain_alpine',
    sectorSplits: [0.31, 0.67],
    drsZones: [
      { id: 'DRS1', detectionStartFrac: 0.93, zoneStartFrac: 0.01, zoneEndFrac: 0.14 },
      { id: 'DRS2', detectionStartFrac: 0.50, zoneStartFrac: 0.54, zoneEndFrac: 0.64 },
    ],
    lapRecordDisplay: '1:16.330',
    defaultWidth: 13.5,
    defaultRunoff: 'gravel',
    segments: [
      { kind: 'straight', length: 920 },
      { kind: 'turn', length: 85, angleDeg: -85 }, // Elf T1
      { kind: 'turn', length: 85, angleDeg: 75 }, // T2
      { kind: 'turn', length: 230, angleDeg: -135, elevDelta: 6 }, // T3 Renault long right
      { kind: 'straight', length: 240 },
      { kind: 'turn', length: 120, angleDeg: -130 }, // T4 Repsol
      { kind: 'straight', length: 280, elevDelta: -8 },
      { kind: 'turn', length: 85, angleDeg: 135 }, // T5 Seat hairpin
      { kind: 'straight', length: 340, elevDelta: 6 },
      { kind: 'turn', length: 90, angleDeg: 75 }, // T7
      { kind: 'turn', length: 95, angleDeg: -80 }, // T8
      { kind: 'turn', length: 135, angleDeg: -95 }, // T9 Campsa
      { kind: 'straight', length: 560, elevDelta: -6 },
      { kind: 'turn', length: 85, angleDeg: 140 }, // T10 La Caixa
      { kind: 'turn', length: 145, angleDeg: 85 }, // T12 Banc Sabadell
      { kind: 'turn', length: 140, angleDeg: -90 }, // T13-14 New Holland fast sweeping right
      { kind: 'straight', length: 340 },
    ],
  },
  // 11. Red Bull Ring
  {
    id: 'red_bull_ring',
    name: 'Red Bull Ring',
    country: 'Austria',
    city: 'Spielberg',
    category: 'modern',
    calendarRound: 11,
    officialLengthM: 4318,
    lapsDefault: 71,
    defaultTimeOfDay: 'noon',
    floodlights: false,
    theme: 'mountain_alpine',
    sectorSplits: [0.3, 0.65],
    drsZones: [
      { id: 'DRS1', detectionStartFrac: 0.94, zoneStartFrac: 0.02, zoneEndFrac: 0.13 },
      { id: 'DRS2', detectionStartFrac: 0.16, zoneStartFrac: 0.2, zoneEndFrac: 0.31 },
      { id: 'DRS3', detectionStartFrac: 0.35, zoneStartFrac: 0.38, zoneEndFrac: 0.49 },
    ],
    lapRecordDisplay: '1:05.619',
    defaultWidth: 13.5,
    defaultRunoff: 'gravel',
    segments: [
      { kind: 'straight', length: 580, elevDelta: 18 }, // Uphill to T1
      { kind: 'turn', length: 85, angleDeg: -95 }, // T1 Niki Lauda
      { kind: 'straight', length: 880, elevDelta: 22 }, // Uphill to T3
      { kind: 'turn', length: 80, angleDeg: -135 }, // T3 Remus hairpin
      { kind: 'straight', length: 680, elevDelta: -24 }, // Downhill to T4
      { kind: 'turn', length: 95, angleDeg: -115 }, // T4 Rauch
      { kind: 'straight', length: 320, elevDelta: -12 },
      { kind: 'turn', length: 150, angleDeg: 75 }, // T6
      { kind: 'turn', length: 145, angleDeg: 65 }, // T7
      { kind: 'straight', length: 280 },
      { kind: 'turn', length: 115, angleDeg: -75 }, // T9 Rindt
      { kind: 'turn', length: 110, angleDeg: -80 }, // T10 final corner
      { kind: 'straight', length: 340 },
    ],
  },
  // 12. Silverstone
  {
    id: 'silverstone',
    name: 'Silverstone Circuit',
    country: 'United Kingdom',
    city: 'Silverstone',
    category: 'modern',
    calendarRound: 12,
    officialLengthM: 5891,
    lapsDefault: 52,
    defaultTimeOfDay: 'noon',
    floodlights: false,
    theme: 'park_city',
    sectorSplits: [0.32, 0.68],
    drsZones: [
      { id: 'DRS1', detectionStartFrac: 0.22, zoneStartFrac: 0.25, zoneEndFrac: 0.34 },
      { id: 'DRS2', detectionStartFrac: 0.62, zoneStartFrac: 0.66, zoneEndFrac: 0.77 },
    ],
    lapRecordDisplay: '1:27.097',
    defaultWidth: 14.5,
    defaultRunoff: 'grass',
    segments: [
      { kind: 'straight', length: 520 },
      { kind: 'turn', length: 145, angleDeg: -75 }, // Abbey
      { kind: 'turn', length: 110, angleDeg: 65 }, // Farm
      { kind: 'turn', length: 95, angleDeg: -115 }, // Village
      { kind: 'turn', length: 95, angleDeg: 110 }, // The Loop
      { kind: 'straight', length: 680 }, // Wellington straight
      { kind: 'turn', length: 150, angleDeg: 110 }, // Brooklands
      { kind: 'turn', length: 170, angleDeg: -135 }, // Luffield
      { kind: 'straight', length: 420 },
      { kind: 'turn', length: 140, angleDeg: -80 }, // Copse
      { kind: 'straight', length: 340 },
      { kind: 'turn', length: 125, angleDeg: 55 }, // Maggotts
      { kind: 'turn', length: 125, angleDeg: -65 }, // Becketts
      { kind: 'turn', length: 125, angleDeg: 70 }, // Chapel
      { kind: 'straight', length: 820 }, // Hangar straight
      { kind: 'turn', length: 150, angleDeg: -95 }, // Stowe
      { kind: 'straight', length: 420 },
      { kind: 'turn', length: 80, angleDeg: 75 }, // Vale
      { kind: 'turn', length: 110, angleDeg: -120 }, // Club
      { kind: 'straight', length: 360 },
    ],
  },
  // 13. Hungaroring
  {
    id: 'hungaroring',
    name: 'Hungaroring',
    country: 'Hungary',
    city: 'Mogyorod',
    category: 'modern',
    calendarRound: 13,
    officialLengthM: 4381,
    lapsDefault: 70,
    defaultTimeOfDay: 'noon',
    floodlights: false,
    theme: 'forest_hills',
    sectorSplits: [0.34, 0.68],
    drsZones: [
      { id: 'DRS1', detectionStartFrac: 0.94, zoneStartFrac: 0.01, zoneEndFrac: 0.14 },
      { id: 'DRS2', detectionStartFrac: 0.15, zoneStartFrac: 0.18, zoneEndFrac: 0.25 },
    ],
    lapRecordDisplay: '1:16.627',
    defaultWidth: 12.5,
    defaultRunoff: 'gravel',
    segments: [
      { kind: 'straight', length: 720, elevDelta: 4 },
      { kind: 'turn', length: 90, angleDeg: -155 }, // T1 hairpin
      { kind: 'straight', length: 340, elevDelta: -10 },
      { kind: 'turn', length: 115, angleDeg: 115 }, // T2
      { kind: 'turn', length: 120, angleDeg: -65 }, // T3
      { kind: 'straight', length: 320, elevDelta: 12 },
      { kind: 'turn', length: 115, angleDeg: 80 }, // T4 blind left
      { kind: 'turn', length: 135, angleDeg: -105 }, // T5
      { kind: 'turn', length: 65, angleDeg: -65 }, // T6-7 chicane
      { kind: 'turn', length: 65, angleDeg: 65 },
      { kind: 'turn', length: 110, angleDeg: 80 }, // T8
      { kind: 'turn', length: 110, angleDeg: -85 }, // T9
      { kind: 'turn', length: 120, angleDeg: 75 }, // T10-11
      { kind: 'straight', length: 240, elevDelta: -8 },
      { kind: 'turn', length: 95, angleDeg: -115 }, // T12
      { kind: 'turn', length: 105, angleDeg: 145 }, // T13
      { kind: 'turn', length: 135, angleDeg: -130 }, // T14 final corner
      { kind: 'straight', length: 340 },
    ],
  },
  // 14. Spa-Francorchamps
  {
    id: 'spa',
    name: 'Circuit de Spa-Francorchamps',
    country: 'Belgium',
    city: 'Stavelot',
    category: 'modern',
    calendarRound: 14,
    officialLengthM: 7004,
    lapsDefault: 44,
    defaultTimeOfDay: 'noon',
    floodlights: false,
    theme: 'forest_hills',
    sectorSplits: [0.31, 0.72],
    drsZones: [
      { id: 'DRS1', detectionStartFrac: 0.11, zoneStartFrac: 0.14, zoneEndFrac: 0.27 },
      { id: 'DRS2', detectionStartFrac: 0.94, zoneStartFrac: 0.01, zoneEndFrac: 0.08 },
    ],
    lapRecordDisplay: '1:44.701',
    defaultWidth: 13.5,
    defaultRunoff: 'gravel',
    segments: [
      { kind: 'straight', length: 380 },
      { kind: 'turn', length: 75, angleDeg: -165 }, // La Source
      { kind: 'straight', length: 480, elevDelta: -18 }, // Downhill to Eau Rouge
      { kind: 'turn', length: 110, angleDeg: 35, elevDelta: 12 }, // Eau Rouge
      { kind: 'turn', length: 140, angleDeg: -45, elevDelta: 24 }, // Raidillon climb
      { kind: 'straight', length: 820, elevDelta: 6 }, // Kemmel Straight
      { kind: 'turn', length: 85, angleDeg: -75 }, // Les Combes
      { kind: 'turn', length: 85, angleDeg: 75 },
      { kind: 'turn', length: 110, angleDeg: -85, elevDelta: -12 }, // Malmedy
      { kind: 'straight', length: 260 },
      { kind: 'turn', length: 115, angleDeg: -135, elevDelta: -14 }, // Bruxelles
      { kind: 'turn', length: 120, angleDeg: 95 }, // T9
      { kind: 'straight', length: 340, elevDelta: -10 },
      { kind: 'turn', length: 210, angleDeg: 105 }, // Pouhon double-apex left
      { kind: 'straight', length: 320 },
      { kind: 'turn', length: 95, angleDeg: -75 }, // Fagnes
      { kind: 'turn', length: 95, angleDeg: 75 },
      { kind: 'turn', length: 145, angleDeg: -105, elevDelta: -12 }, // Campus/Stavelot
      { kind: 'straight', length: 950, elevDelta: 14 }, // Blanchimont run
      { kind: 'turn', length: 140, angleDeg: 45 }, // Blanchimont
      { kind: 'straight', length: 480 },
      { kind: 'turn', length: 65, angleDeg: -85 }, // Bus Stop chicane
      { kind: 'turn', length: 65, angleDeg: 85 },
      { kind: 'straight', length: 260 },
    ],
  },
  // 15. Zandvoort
  {
    id: 'zandvoort',
    name: 'Circuit Zandvoort',
    country: 'Netherlands',
    city: 'Zandvoort',
    category: 'modern',
    calendarRound: 15,
    officialLengthM: 4259,
    lapsDefault: 72,
    defaultTimeOfDay: 'noon',
    floodlights: false,
    theme: 'coastal_dunes',
    sectorSplits: [0.33, 0.67],
    drsZones: [
      { id: 'DRS1', detectionStartFrac: 0.90, zoneStartFrac: 0.93, zoneEndFrac: 0.11 },
      { id: 'DRS2', detectionStartFrac: 0.62, zoneStartFrac: 0.65, zoneEndFrac: 0.75 },
    ],
    lapRecordDisplay: '1:11.097',
    defaultWidth: 11.5,
    defaultRunoff: 'gravel',
    segments: [
      { kind: 'straight', length: 580 },
      { kind: 'turn', length: 95, angleDeg: -155 }, // Tarzan
      { kind: 'straight', length: 220, elevDelta: 8 },
      { kind: 'turn', length: 140, angleDeg: 135, bankingDeg: 18 }, // Hugenholz banked
      { kind: 'straight', length: 280, elevDelta: 10 },
      { kind: 'turn', length: 140, angleDeg: -115 }, // Scheivlak
      { kind: 'straight', length: 340, elevDelta: -12 },
      { kind: 'turn', length: 120, angleDeg: -75 },
      { kind: 'turn', length: 115, angleDeg: 110 },
      { kind: 'turn', length: 110, angleDeg: -120 }, // Hans Ernst chicane
      { kind: 'turn', length: 110, angleDeg: 95 },
      { kind: 'straight', length: 420 },
      { kind: 'turn', length: 120, angleDeg: -90 }, // Kumho
      { kind: 'turn', length: 220, angleDeg: -125, bankingDeg: 18 }, // Arie Luyendyk 18-deg bank
      { kind: 'straight', length: 360 },
    ],
  },
  // 16. Monza
  {
    id: 'monza',
    name: 'Autodromo Nazionale Monza',
    country: 'Italy',
    city: 'Monza',
    category: 'modern',
    calendarRound: 16,
    officialLengthM: 5793,
    lapsDefault: 53,
    defaultTimeOfDay: 'noon',
    floodlights: false,
    theme: 'forest_hills',
    sectorSplits: [0.33, 0.66],
    drsZones: [
      { id: 'DRS1', detectionStartFrac: 0.94, zoneStartFrac: 0.01, zoneEndFrac: 0.14 },
      { id: 'DRS2', detectionStartFrac: 0.45, zoneStartFrac: 0.49, zoneEndFrac: 0.61 },
    ],
    lapRecordDisplay: '1:21.046',
    defaultWidth: 13.5,
    defaultRunoff: 'gravel',
    segments: [
      { kind: 'straight', length: 1020 }, // Main straight
      { kind: 'turn', length: 55, angleDeg: -85 }, // Rettifilo chicane
      { kind: 'turn', length: 55, angleDeg: 85 },
      { kind: 'turn', length: 320, angleDeg: -85 }, // Curva Grande
      { kind: 'straight', length: 420 },
      { kind: 'turn', length: 60, angleDeg: 80 }, // Roggia chicane
      { kind: 'turn', length: 60, angleDeg: -80 },
      { kind: 'straight', length: 380 },
      { kind: 'turn', length: 125, angleDeg: -75 }, // Lesmo 1
      { kind: 'straight', length: 220 },
      { kind: 'turn', length: 115, angleDeg: -85 }, // Lesmo 2
      { kind: 'straight', length: 820 }, // Serraglio run
      { kind: 'turn', length: 90, angleDeg: 65 }, // Ascari chicane
      { kind: 'turn', length: 95, angleDeg: -65 },
      { kind: 'turn', length: 95, angleDeg: 65 },
      { kind: 'straight', length: 840 }, // Back straight
      { kind: 'turn', length: 280, angleDeg: -145 }, // Parabolica (Alboreto)
      { kind: 'straight', length: 420 },
    ],
  },
  // 17. Baku
  {
    id: 'baku',
    name: 'Baku City Circuit',
    country: 'Azerbaijan',
    city: 'Baku',
    category: 'modern',
    calendarRound: 17,
    officialLengthM: 6003,
    lapsDefault: 51,
    defaultTimeOfDay: 'sunset',
    floodlights: false,
    theme: 'street_day',
    sectorSplits: [0.3, 0.67],
    drsZones: [
      { id: 'DRS1', detectionStartFrac: 0.94, zoneStartFrac: 0.01, zoneEndFrac: 0.10 },
      { id: 'DRS2', detectionStartFrac: 0.14, zoneStartFrac: 0.17, zoneEndFrac: 0.25 },
    ],
    lapRecordDisplay: '1:43.009',
    defaultWidth: 11.0,
    defaultRunoff: 'tarmac',
    segments: [
      { kind: 'straight', length: 680 },
      { kind: 'turn', length: 70, angleDeg: 90 }, // T1
      { kind: 'straight', length: 340 },
      { kind: 'turn', length: 70, angleDeg: 90 }, // T2
      { kind: 'straight', length: 720 },
      { kind: 'turn', length: 75, angleDeg: 90 }, // T3
      { kind: 'straight', length: 320 },
      { kind: 'turn', length: 75, angleDeg: -90 }, // T4
      { kind: 'turn', length: 70, angleDeg: 85 }, // T5-6 chicane
      { kind: 'turn', length: 70, angleDeg: -85 },
      { kind: 'straight', length: 280 },
      { kind: 'turn', length: 75, angleDeg: 90 }, // T7
      { kind: 'straight', length: 240, elevDelta: 18, width: 8.5 }, // Castle section climb
      { kind: 'turn', length: 65, angleDeg: 85, width: 8.5 }, // Castle chicane
      { kind: 'turn', length: 75, angleDeg: -75, width: 9.5 },
      { kind: 'straight', length: 360, elevDelta: -18 },
      { kind: 'turn', length: 85, angleDeg: 90 }, // T15
      { kind: 'straight', length: 260 },
      { kind: 'turn', length: 90, angleDeg: 90 }, // T16 onto giant flat-out section
      { kind: 'straight', length: 420 },
      { kind: 'turn', length: 140, angleDeg: -25 },
      { kind: 'turn', length: 140, angleDeg: 25 },
      { kind: 'straight', length: 1100 }, // Main straight blast
    ],
  },
  // 18. Marina Bay (Singapore)
  {
    id: 'marina_bay',
    name: 'Marina Bay Street Circuit',
    country: 'Singapore',
    city: 'Singapore',
    category: 'modern',
    calendarRound: 18,
    officialLengthM: 4940,
    lapsDefault: 62,
    defaultTimeOfDay: 'night',
    floodlights: true,
    theme: 'street_night',
    sectorSplits: [0.33, 0.67],
    drsZones: [
      { id: 'DRS1', detectionStartFrac: 0.94, zoneStartFrac: 0.01, zoneEndFrac: 0.10 },
      { id: 'DRS2', detectionStartFrac: 0.25, zoneStartFrac: 0.28, zoneEndFrac: 0.38 },
      { id: 'DRS3', detectionStartFrac: 0.68, zoneStartFrac: 0.72, zoneEndFrac: 0.83 },
    ],
    lapRecordDisplay: '1:34.486',
    defaultWidth: 11.5,
    defaultRunoff: 'tarmac',
    segments: [
      { kind: 'straight', length: 480 },
      { kind: 'turn', length: 75, angleDeg: 90 }, // T1
      { kind: 'turn', length: 70, angleDeg: -85 }, // T2
      { kind: 'turn', length: 75, angleDeg: 85 }, // T3
      { kind: 'straight', length: 340 },
      { kind: 'turn', length: 75, angleDeg: 85 }, // T5
      { kind: 'straight', length: 680 }, // Raffles Blvd
      { kind: 'turn', length: 75, angleDeg: 90 }, // T7 Memorial
      { kind: 'straight', length: 240 },
      { kind: 'turn', length: 75, angleDeg: -90 }, // T8
      { kind: 'turn', length: 85, angleDeg: 90 }, // T9
      { kind: 'straight', length: 280 },
      { kind: 'turn', length: 75, angleDeg: 90 }, // T10 Singapore Sling
      { kind: 'turn', length: 75, angleDeg: -85 },
      { kind: 'turn', length: 80, angleDeg: 135 }, // T13 Anderson Bridge hairpin
      { kind: 'straight', length: 560 }, // Esplanade Drive
      { kind: 'turn', length: 85, angleDeg: 90 }, // T14
      { kind: 'straight', length: 320 },
      { kind: 'turn', length: 85, angleDeg: 90 }, // T16
      { kind: 'turn', length: 90, angleDeg: -75 },
      { kind: 'turn', length: 120, angleDeg: 85 }, // Final sweeper
      { kind: 'straight', length: 340 },
    ],
  },
  // 19. COTA (Austin)
  {
    id: 'cota',
    name: 'Circuit of the Americas',
    country: 'USA',
    city: 'Austin',
    category: 'modern',
    calendarRound: 19,
    officialLengthM: 5513,
    lapsDefault: 56,
    defaultTimeOfDay: 'noon',
    floodlights: false,
    theme: 'stadium_flat',
    sectorSplits: [0.33, 0.67],
    drsZones: [
      { id: 'DRS1', detectionStartFrac: 0.94, zoneStartFrac: 0.01, zoneEndFrac: 0.11 },
      { id: 'DRS2', detectionStartFrac: 0.45, zoneStartFrac: 0.49, zoneEndFrac: 0.63 },
    ],
    lapRecordDisplay: '1:36.169',
    defaultWidth: 14.5,
    defaultRunoff: 'tarmac',
    segments: [
      { kind: 'straight', length: 520, elevDelta: 32 }, // Huge uphill to T1
      { kind: 'turn', length: 95, angleDeg: 145 }, // T1 uphill hairpin
      { kind: 'straight', length: 240, elevDelta: -18 },
      { kind: 'turn', length: 115, angleDeg: -65 }, // Esses
      { kind: 'turn', length: 115, angleDeg: 75 },
      { kind: 'turn', length: 115, angleDeg: -70 },
      { kind: 'turn', length: 115, angleDeg: 65 },
      { kind: 'turn', length: 105, angleDeg: -60 },
      { kind: 'straight', length: 280, elevDelta: -8 },
      { kind: 'turn', length: 85, angleDeg: 155 }, // T11 hairpin
      { kind: 'straight', length: 960 }, // Back straight
      { kind: 'turn', length: 85, angleDeg: 95 }, // T12
      { kind: 'turn', length: 95, angleDeg: -95 }, // T13
      { kind: 'turn', length: 95, angleDeg: -90 }, // T14
      { kind: 'turn', length: 90, angleDeg: 115 }, // T15
      { kind: 'turn', length: 260, angleDeg: -165 }, // T16-18 triple-apex carousel
      { kind: 'turn', length: 105, angleDeg: 90 }, // T19
      { kind: 'turn', length: 100, angleDeg: 90 }, // T20 final corner
      { kind: 'straight', length: 280 },
    ],
  },
  // 20. Mexico City
  {
    id: 'mexico',
    name: 'Autodromo Hermanos Rodriguez',
    country: 'Mexico',
    city: 'Mexico City',
    category: 'modern',
    calendarRound: 20,
    officialLengthM: 4304,
    lapsDefault: 71,
    defaultTimeOfDay: 'noon',
    floodlights: false,
    theme: 'stadium_flat',
    sectorSplits: [0.33, 0.67],
    drsZones: [
      { id: 'DRS1', detectionStartFrac: 0.94, zoneStartFrac: 0.02, zoneEndFrac: 0.16 },
      { id: 'DRS2', detectionStartFrac: 0.21, zoneStartFrac: 0.24, zoneEndFrac: 0.34 },
      { id: 'DRS3', detectionStartFrac: 0.72, zoneStartFrac: 0.76, zoneEndFrac: 0.84 },
    ],
    lapRecordDisplay: '1:17.774',
    defaultWidth: 13.0,
    defaultRunoff: 'tarmac',
    segments: [
      { kind: 'straight', length: 1120 }, // Giant main straight
      { kind: 'turn', length: 70, angleDeg: -85 }, // T1-2-3 complex
      { kind: 'turn', length: 70, angleDeg: 85 },
      { kind: 'turn', length: 75, angleDeg: -95 },
      { kind: 'straight', length: 480 },
      { kind: 'turn', length: 85, angleDeg: 115 }, // T4-5
      { kind: 'turn', length: 85, angleDeg: -120 }, // T6
      { kind: 'straight', length: 260 },
      { kind: 'turn', length: 110, angleDeg: 75 }, // Esses
      { kind: 'turn', length: 110, angleDeg: -80 },
      { kind: 'turn', length: 110, angleDeg: 75 },
      { kind: 'turn', length: 110, angleDeg: -75 },
      { kind: 'straight', length: 340 },
      { kind: 'turn', length: 85, angleDeg: -90 }, // Foro Sol stadium entry
      { kind: 'turn', length: 90, angleDeg: 95 },
      { kind: 'turn', length: 95, angleDeg: -100 },
      { kind: 'turn', length: 165, angleDeg: -90 }, // Peraltada exit
      { kind: 'straight', length: 280 },
    ],
  },
  // 21. Interlagos
  {
    id: 'interlagos',
    name: 'Autodromo Jose Carlos Pace (Interlagos)',
    country: 'Brazil',
    city: 'Sao Paulo',
    category: 'modern',
    calendarRound: 21,
    officialLengthM: 4309,
    lapsDefault: 71,
    defaultTimeOfDay: 'noon',
    floodlights: false,
    theme: 'park_city',
    sectorSplits: [0.32, 0.69],
    drsZones: [
      { id: 'DRS1', detectionStartFrac: 0.90, zoneStartFrac: 0.93, zoneEndFrac: 0.11 },
      { id: 'DRS2', detectionStartFrac: 0.20, zoneStartFrac: 0.23, zoneEndFrac: 0.34 },
    ],
    lapRecordDisplay: '1:10.540',
    defaultWidth: 13.0,
    defaultRunoff: 'grass',
    segments: [
      { kind: 'straight', length: 520, elevDelta: 8 },
      { kind: 'turn', length: 80, angleDeg: 85, elevDelta: -12 }, // Senna S left
      { kind: 'turn', length: 85, angleDeg: -75, elevDelta: -8 }, // Senna S right
      { kind: 'turn', length: 185, angleDeg: 115 }, // Curva do Sol
      { kind: 'straight', length: 620 }, // Reta Oposta
      { kind: 'turn', length: 115, angleDeg: 105 }, // Descida do Lago
      { kind: 'straight', length: 280 },
      { kind: 'turn', length: 120, angleDeg: -85, elevDelta: 10 }, // Ferradura
      { kind: 'turn', length: 95, angleDeg: -120 }, // Laranjinha
      { kind: 'turn', length: 90, angleDeg: 125 }, // Pinheirinho
      { kind: 'turn', length: 95, angleDeg: -115 }, // Bico de Pato
      { kind: 'turn', length: 95, angleDeg: 135, elevDelta: -10 }, // Mergulho
      { kind: 'turn', length: 115, angleDeg: 95 }, // Juncao
      { kind: 'straight', length: 620, elevDelta: 12 }, // Subida dos Boxes uphill
    ],
  },
  // 22. Las Vegas
  {
    id: 'las_vegas',
    name: 'Las Vegas Strip Circuit',
    country: 'USA',
    city: 'Las Vegas',
    category: 'modern',
    calendarRound: 22,
    officialLengthM: 6201,
    lapsDefault: 50,
    defaultTimeOfDay: 'night',
    floodlights: true,
    theme: 'street_night',
    sectorSplits: [0.33, 0.67],
    drsZones: [
      { id: 'DRS1', detectionStartFrac: 0.22, zoneStartFrac: 0.26, zoneEndFrac: 0.38 },
      { id: 'DRS2', detectionStartFrac: 0.65, zoneStartFrac: 0.69, zoneEndFrac: 0.85 },
    ],
    lapRecordDisplay: '1:34.876',
    defaultWidth: 13.0,
    defaultRunoff: 'tarmac',
    segments: [
      { kind: 'straight', length: 580 },
      { kind: 'turn', length: 95, angleDeg: 135 }, // T1 hairpin
      { kind: 'turn', length: 145, angleDeg: -85 }, // T3 sweeper
      { kind: 'turn', length: 135, angleDeg: 85 }, // Sphere curve
      { kind: 'straight', length: 620 }, // Koval straight
      { kind: 'turn', length: 85, angleDeg: 90 }, // T5
      { kind: 'straight', length: 420 },
      { kind: 'turn', length: 75, angleDeg: -85 }, // T7-9 chicane
      { kind: 'turn', length: 75, angleDeg: 85 },
      { kind: 'straight', length: 320 },
      { kind: 'turn', length: 95, angleDeg: 90 }, // Onto The Strip
      { kind: 'straight', length: 1750 }, // 1.9 km Las Vegas Blvd Strip!
      { kind: 'turn', length: 75, angleDeg: 75 }, // T14-16 chicane
      { kind: 'turn', length: 75, angleDeg: -75 },
      { kind: 'turn', length: 130, angleDeg: 85 },
      { kind: 'straight', length: 460 },
    ],
  },
  // 23. Lusail (Qatar)
  {
    id: 'lusail',
    name: 'Lusail International Circuit',
    country: 'Qatar',
    city: 'Lusail',
    category: 'modern',
    calendarRound: 23,
    officialLengthM: 5419,
    lapsDefault: 57,
    defaultTimeOfDay: 'night',
    floodlights: true,
    theme: 'desert_night',
    sectorSplits: [0.33, 0.67],
    drsZones: [{ id: 'DRS1', detectionStartFrac: 0.93, zoneStartFrac: 0.01, zoneEndFrac: 0.14 }],
    lapRecordDisplay: '1:22.384',
    defaultWidth: 13.5,
    defaultRunoff: 'gravel',
    segments: [
      { kind: 'straight', length: 1050 }, // 1.068 km main straight
      { kind: 'turn', length: 115, angleDeg: -115 }, // T1
      { kind: 'turn', length: 110, angleDeg: 105 }, // T2
      { kind: 'straight', length: 260 },
      { kind: 'turn', length: 145, angleDeg: -85 }, // T4
      { kind: 'turn', length: 145, angleDeg: -75 }, // T5
      { kind: 'turn', length: 115, angleDeg: 135 }, // T6 hairpin
      { kind: 'straight', length: 280 },
      { kind: 'turn', length: 145, angleDeg: -95 }, // T7
      { kind: 'straight', length: 340 },
      { kind: 'turn', length: 120, angleDeg: 105 }, // T10
      { kind: 'straight', length: 280 },
      { kind: 'turn', length: 240, angleDeg: -145 }, // T12-13-14 triple right high-G!
      { kind: 'straight', length: 260 },
      { kind: 'turn', length: 130, angleDeg: 75 }, // T15
      { kind: 'turn', length: 125, angleDeg: -85 }, // T16 final corner
      { kind: 'straight', length: 320 },
    ],
  },
  // 24. Yas Marina (Abu Dhabi)
  {
    id: 'yas_marina',
    name: 'Yas Marina Circuit',
    country: 'UAE',
    city: 'Abu Dhabi',
    category: 'modern',
    calendarRound: 24,
    officialLengthM: 5281,
    lapsDefault: 58,
    defaultTimeOfDay: 'sunset',
    floodlights: true,
    theme: 'desert_night',
    sectorSplits: [0.31, 0.66],
    drsZones: [
      { id: 'DRS1', detectionStartFrac: 0.34, zoneStartFrac: 0.38, zoneEndFrac: 0.50 },
      { id: 'DRS2', detectionStartFrac: 0.52, zoneStartFrac: 0.56, zoneEndFrac: 0.66 },
    ],
    lapRecordDisplay: '1:25.637',
    defaultWidth: 14.0,
    defaultRunoff: 'tarmac',
    segments: [
      { kind: 'straight', length: 480 },
      { kind: 'turn', length: 95, angleDeg: 85 }, // T1
      { kind: 'turn', length: 145, angleDeg: -45 }, // T2
      { kind: 'turn', length: 145, angleDeg: 45 }, // T3
      { kind: 'straight', length: 320 },
      { kind: 'turn', length: 95, angleDeg: 155 }, // T5 hairpin
      { kind: 'straight', length: 1120 }, // Back straight
      { kind: 'turn', length: 65, angleDeg: 80 }, // T6-7 chicane
      { kind: 'turn', length: 65, angleDeg: -80 },
      { kind: 'straight', length: 820 }, // Second DRS straight
      { kind: 'turn', length: 175, angleDeg: 145, bankingDeg: 5 }, // T9 Marsa corner
      { kind: 'straight', length: 240 },
      { kind: 'turn', length: 95, angleDeg: 90 }, // Hotel section
      { kind: 'turn', length: 95, angleDeg: -85 },
      { kind: 'turn', length: 95, angleDeg: 85 },
      { kind: 'turn', length: 105, angleDeg: 95 }, // Final corner
      { kind: 'straight', length: 340 },
    ],
  },
];
