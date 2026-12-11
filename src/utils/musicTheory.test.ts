import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CUBBON_MOVEMENTS,
  extractAudioBands,
  getFrameHarmonicFreq,
  midiToFreq,
  SPECTRUM_BAR_COUNT,
} from './musicTheory';

test('midiToFreq computes accurate standard concert pitch frequencies', () => {
  assert.ok(Math.abs(midiToFreq(69) - 440) < 0.001, 'A4 should be 440Hz');
  assert.ok(Math.abs(midiToFreq(57) - 220) < 0.001, 'A3 should be 220Hz');
  assert.ok(Math.abs(midiToFreq(81) - 880) < 0.001, 'A5 should be 880Hz');
});

test('all four Cubbon Park movements have valid chords, scales, and rhythmic patterns', () => {
  const keys = Object.keys(CUBBON_MOVEMENTS) as Array<keyof typeof CUBBON_MOVEMENTS>;
  assert.equal(keys.length, 4);
  for (const key of keys) {
    const m = CUBBON_MOVEMENTS[key];
    assert.ok(m.bpm >= 70 && m.bpm <= 130);
    assert.equal(m.chords.length, 4);
    assert.equal(m.bassNotes.length, 4);
    assert.ok(m.melodyScale.length >= 6);
    assert.ok(m.kickSteps.length >= 2);
  }
});

test('extractAudioBands separates bass, mid, treble, and drives beatPulse envelope', () => {
  const bytes = new Uint8Array(128);
  const bars = new Float32Array(SPECTRUM_BAR_COUNT);

  // Strong bass energy in low bins only
  for (let i = 0; i < 10; i++) bytes[i] = 220;
  const lowOnly = extractAudioBands(bytes, bars, 0, 0.016);
  assert.ok(lowOnly.bass > 0.7, `expected strong bass, got ${lowOnly.bass}`);
  assert.ok(lowOnly.treble < 0.05, `expected quiet treble, got ${lowOnly.treble}`);
  assert.ok(lowOnly.beatPulse >= lowOnly.bass);
  assert.ok(bars[0] > bars[SPECTRUM_BAR_COUNT - 1]);

  // Silence should decay beatPulse cleanly
  bytes.fill(0);
  const decayed = extractAudioBands(bytes, bars, lowOnly.beatPulse, 0.1);
  assert.ok(decayed.beatPulse < lowOnly.beatPulse);
});

test('getFrameHarmonicFreq maps all 18 frames to harmonious audible frequencies', () => {
  for (let i = 0; i < 18; i++) {
    const freq = getFrameHarmonicFreq(i, 'morning');
    assert.ok(freq > 250 && freq < 1400, `frame ${i} freq ${freq} out of range`);
  }
});
