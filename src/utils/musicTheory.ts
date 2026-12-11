import type { AtmosphereId } from '../three/worldMath';

export interface AudioReactiveFrame {
  active: boolean;
  bass: number;      // 0..1 sub & kick energy
  mid: number;       // 0..1 chords, piano & melody energy
  treble: number;    // 0..1 sparkles, hi-hats & shimmer
  overall: number;   // 0..1 weighted RMS energy
  beatPulse: number; // 0..1 decaying transient pulse on kicks/beats
  bars: Float32Array; // 24 normalized frequency bins (0..1)
}

export interface MovementScore {
  id: AtmosphereId;
  title: string;
  subtitle: string;
  bpm: number;
  chords: number[][];      // 4-bar MIDI chord voicings
  bassNotes: number[];     // 4-bar root bass MIDI notes
  melodyScale: number[];   // Pentatonic/Lydian MIDI melody palette
  arpPattern: number[];    // Indices into current chord voicing
  kickSteps: number[];     // 16-step bar kick triggers
  snareSteps: number[];    // 16-step bar brush/snare triggers
  hatSteps: number[];      // 16-step bar hi-hat/shaker triggers
  padWaveform: OscillatorType;
  leadWaveform: OscillatorType;
  filterCutoff: number;
}

export const SPECTRUM_BAR_COUNT = 24;

export function createEmptyAudioFrame(): AudioReactiveFrame {
  return {
    active: false,
    bass: 0,
    mid: 0,
    treble: 0,
    overall: 0,
    beatPulse: 0,
    bars: new Float32Array(SPECTRUM_BAR_COUNT),
  };
}

/**
 * Converts a MIDI note number (69 = A4 = 440Hz) to exact frequency in Hz.
 */
export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Four complete original musical movements crafted for Cubbon Park's 4 atmospheres.
 */
export const CUBBON_MOVEMENTS: Record<AtmosphereId, MovementScore> = {
  morning: {
    id: 'morning',
    title: 'Morning Bloom',
    subtitle: 'Felt Piano · Harp · Soft Lo-Fi Pulse',
    bpm: 92,
    // Fmaj9 -> Dm9 -> Bbmaj9 -> C13sus4
    chords: [
      [53, 57, 60, 64, 67],
      [50, 53, 57, 60, 64],
      [46, 50, 53, 57, 60],
      [48, 53, 55, 58, 62],
    ],
    bassNotes: [41, 38, 34, 36],
    melodyScale: [65, 67, 69, 72, 74, 77, 79, 81],
    arpPattern: [0, 2, 3, 4, 3, 2, 4, 1],
    kickSteps: [0, 6, 10],
    snareSteps: [4, 12],
    hatSteps: [0, 2, 4, 6, 8, 10, 12, 14],
    padWaveform: 'triangle',
    leadWaveform: 'sine',
    filterCutoff: 1950,
  },
  azure: {
    id: 'azure',
    title: 'Azure Canopy',
    subtitle: 'Sunlit Synth Plucks · Sky Pads · Groove',
    bpm: 112,
    // Dmaj9 -> Bm9 -> Gmaj9 -> A6/9
    chords: [
      [50, 54, 57, 61, 64],
      [47, 50, 54, 57, 61],
      [43, 47, 50, 54, 57],
      [45, 49, 52, 54, 59],
    ],
    bassNotes: [38, 35, 31, 33],
    melodyScale: [62, 64, 66, 69, 71, 74, 76, 78],
    arpPattern: [0, 1, 2, 4, 2, 3, 4, 1],
    kickSteps: [0, 4, 8, 12],
    snareSteps: [4, 12],
    hatSteps: [0, 2, 3, 6, 8, 10, 11, 14],
    padWaveform: 'sawtooth',
    leadWaveform: 'triangle',
    filterCutoff: 2800,
  },
  sunburst: {
    id: 'sunburst',
    title: 'Golden Sunburst',
    subtitle: 'Bansuri Flute · Warm Strings · Amber Rhodes',
    bpm: 86,
    // Ebmaj9 -> Cm9 -> Abmaj9 -> Bb9sus4
    chords: [
      [51, 55, 58, 62, 65],
      [48, 51, 55, 58, 62],
      [44, 48, 51, 55, 58],
      [46, 51, 53, 56, 60],
    ],
    bassNotes: [39, 36, 32, 34],
    melodyScale: [63, 65, 67, 70, 72, 75, 77, 79],
    arpPattern: [0, 2, 4, 3, 1, 3, 4, 2],
    kickSteps: [0, 7, 10],
    snareSteps: [4, 12],
    hatSteps: [0, 4, 6, 8, 12, 14],
    padWaveform: 'sawtooth',
    leadWaveform: 'sine',
    filterCutoff: 1650,
  },
  dusk: {
    id: 'dusk',
    title: 'Velvet Dusk',
    subtitle: 'Nocturnal Synthwave · Deep Bass · Shimmer',
    bpm: 78,
    // Fm9 -> Dbmaj9 -> Bbm9 -> C7sus4
    chords: [
      [53, 56, 60, 63, 67],
      [49, 53, 56, 60, 63],
      [46, 49, 53, 56, 60],
      [48, 53, 55, 58, 63],
    ],
    bassNotes: [41, 37, 34, 36],
    melodyScale: [60, 63, 65, 67, 70, 72, 75, 79],
    arpPattern: [0, 3, 2, 4, 1, 3, 4, 2],
    kickSteps: [0, 8, 11],
    snareSteps: [4, 12],
    hatSteps: [2, 6, 10, 14],
    padWaveform: 'sawtooth',
    leadWaveform: 'triangle',
    filterCutoff: 1400,
  },
};

/**
 * Extracts normalized 4-band audio energy (bass, mid, treble, overall) and 24-bin
 * logarithmic spectrum bars from an AnalyserNode byte frequency buffer (0..255).
 * Pure function suitable for deterministic unit tests and zero-allocation animation loops.
 */
export function extractAudioBands(
  freqBytes: Uint8Array,
  outBars: Float32Array,
  prevBeatPulse: number,
  dt: number
): { bass: number; mid: number; treble: number; overall: number; beatPulse: number } {
  const len = freqBytes.length;
  if (len === 0) {
    outBars.fill(0);
    return { bass: 0, mid: 0, treble: 0, overall: 0, beatPulse: 0 };
  }

  // Band bin ranges (for standard fftSize = 256 -> 128 bins)
  const bassEnd = Math.max(2, Math.floor(len * 0.09));
  const midEnd = Math.max(bassEnd + 2, Math.floor(len * 0.36));
  const trebleEnd = Math.max(midEnd + 2, Math.floor(len * 0.78));

  let bassSum = 0;
  for (let i = 0; i < bassEnd; i++) bassSum += freqBytes[i];
  const bass = Math.min(1, bassSum / (bassEnd * 255) * 1.25);

  let midSum = 0;
  for (let i = bassEnd; i < midEnd; i++) midSum += freqBytes[i];
  const mid = Math.min(1, midSum / ((midEnd - bassEnd) * 255) * 1.35);

  let trebleSum = 0;
  for (let i = midEnd; i < trebleEnd; i++) trebleSum += freqBytes[i];
  const treble = Math.min(1, trebleSum / ((trebleEnd - midEnd) * 255) * 1.55);

  const overall = Math.min(1, bass * 0.45 + mid * 0.37 + treble * 0.18);

  // Fill 24 perceptually spaced spectrum bars with gentle smoothing
  const barCount = outBars.length;
  const maxBin = Math.max(barCount, Math.floor(len * 0.72));
  const smoothFactor = 1 - Math.exp(-14 * Math.min(Math.max(dt, 0.008), 0.1));

  for (let b = 0; b < barCount; b++) {
    const startRatio = Math.pow(b / barCount, 1.35);
    const endRatio = Math.pow((b + 1) / barCount, 1.35);
    const startBin = Math.min(maxBin - 1, Math.floor(startRatio * maxBin));
    const endBin = Math.max(startBin + 1, Math.min(maxBin, Math.ceil(endRatio * maxBin)));

    let sum = 0;
    for (let k = startBin; k < endBin; k++) {
      sum += freqBytes[k];
    }
    const raw = Math.min(1, (sum / ((endBin - startBin) * 255)) * 1.3);
    outBars[b] = outBars[b] + (raw - outBars[b]) * smoothFactor;
  }

  // Punchy beat envelope that rises fast on bass transients and decays musically
  const decayed = Math.max(0, prevBeatPulse - Math.min(dt, 0.1) * 2.8);
  const beatPulse = bass > decayed ? bass : decayed;

  return { bass, mid, treble, overall, beatPulse };
}

/**
 * Picks a musical note frequency in the active movement's scale for interactive
 * frame clicks (so exploring the 18 photographs plays harmonious harp notes!).
 */
export function getFrameHarmonicFreq(frameIndex: number, atmosphere: AtmosphereId): number {
  const scale = CUBBON_MOVEMENTS[atmosphere].melodyScale;
  const safeIndex = ((frameIndex % scale.length) + scale.length) % scale.length;
  return midiToFreq(scale[safeIndex]);
}
