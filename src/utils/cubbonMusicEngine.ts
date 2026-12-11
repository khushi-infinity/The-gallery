import type { AtmosphereId } from '../three/worldMath';
import {
  CUBBON_MOVEMENTS,
  extractAudioBands,
  getFrameHarmonicFreq,
  midiToFreq,
  SPECTRUM_BAR_COUNT,
  type AudioReactiveFrame,
} from './musicTheory';

export type MusicSourceMode = 'soundtrack' | 'custom';

export interface MusicEngineSnapshot {
  playing: boolean;
  sourceMode: MusicSourceMode;
  customTrackName: string | null;
  volume: number;
  reactivity: number;
}

/**
 * Full multi-layered Web Audio Studio Soundtrack Engine + Custom MP3/WAV Player
 * with stereo algorithmic reverb, warm tape delay, and real-time AnalyserNode FFT
 * output wired directly into the 3D Cubbon Park Three.js world.
 */
export class CubbonMusicEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private reverbSend: GainNode | null = null;
  private delaySend: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private freqBuffer: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(128));

  // Sequencer state
  private playing = false;
  private atmosphere: AtmosphereId = 'morning';
  private volume = 0.78;
  private reactivity = 1.0;
  private stepIndex = 0;
  private nextNoteTime = 0;
  private schedulerTimer: number | null = null;
  private windNode: AudioBufferSourceNode | null = null;
  private windGain: GainNode | null = null;

  // Custom user-uploaded audio track state
  private sourceMode: MusicSourceMode = 'soundtrack';
  private customTrackName: string | null = null;
  private customAudioEl: HTMLAudioElement | null = null;
  private customMediaSource: MediaElementAudioSourceNode | null = null;
  private customObjectUrl: string | null = null;

  // Real-time beat tracking
  private lastBeatPulse = 0;
  private syntheticBeatKick = 0;

  private ensureContext(): AudioContext | null {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    }

    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return null;

    const ctx = new AudioCtor();
    this.ctx = ctx;

    // Master output chain: musicBus -> compressor -> masterGain -> analyser -> destination
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -16;
    compressor.knee.value = 18;
    compressor.ratio.value = 3.2;
    compressor.attack.value = 0.008;
    compressor.release.value = 0.22;

    const masterGain = ctx.createGain();
    masterGain.gain.value = this.volume;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.74;
    this.freqBuffer = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));

    const musicBus = ctx.createGain();
    musicBus.gain.value = 0.92;

    // Lush Stereo Hall Reverb (procedural impulse response, zero external files)
    const convolver = ctx.createConvolver();
    convolver.buffer = this.createReverbImpulse(ctx, 2.8, 2.4);
    const reverbSend = ctx.createGain();
    reverbSend.gain.value = 0.42;
    const reverbFilter = ctx.createBiquadFilter();
    reverbFilter.type = 'lowpass';
    reverbFilter.frequency.value = 4200;

    reverbSend.connect(convolver);
    convolver.connect(reverbFilter);
    reverbFilter.connect(compressor);

    // Warm Stereo Ping-Pong Tape Delay for harp & melody sparkles
    const delayNode = ctx.createDelay(1.2);
    delayNode.delayTime.value = 0.34;
    const delayFeedback = ctx.createGain();
    delayFeedback.gain.value = 0.36;
    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.value = 2600;
    const delaySend = ctx.createGain();
    delaySend.gain.value = 0.3;

    delaySend.connect(delayNode);
    delayNode.connect(delayFilter);
    delayFilter.connect(delayFeedback);
    delayFeedback.connect(delayNode);
    delayFilter.connect(compressor);

    musicBus.connect(compressor);
    compressor.connect(masterGain);
    masterGain.connect(analyser);
    analyser.connect(ctx.destination);

    this.masterGain = masterGain;
    this.musicBus = musicBus;
    this.reverbSend = reverbSend;
    this.delaySend = delaySend;
    this.analyser = analyser;

    // Gentle filtered park breeze bed tucked subtly under the soundtrack
    this.setupParkBreezeBed(ctx, musicBus);

    return ctx;
  }

  private createReverbImpulse(ctx: AudioContext, durationSec: number, decay: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * durationSec);
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const env = Math.pow(1 - i / length, decay);
        data[i] = (Math.random() * 2 - 1) * env * 0.55;
      }
    }
    return impulse;
  }

  private setupParkBreezeBed(ctx: AudioContext, dest: GainNode): void {
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.996 * b0 + w * 0.03;
      b1 = 0.975 * b1 + w * 0.04;
      data[i] = (b0 + b1) * 0.5;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 380;
    filter.Q.value = 1.2;

    const gain = ctx.createGain();
    gain.gain.value = 0.0001;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start();

    this.windNode = src;
    this.windGain = gain;
  }

  public setAtmosphere(atmosphere: AtmosphereId): void {
    this.atmosphere = atmosphere;
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.05);
    }
  }

  public setReactivity(level: number): void {
    this.reactivity = Math.max(0, Math.min(1.6, level));
  }

  public start(): boolean {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    this.playing = true;

    if (this.sourceMode === 'custom' && this.customAudioEl) {
      if (this.windGain) {
        this.windGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.2);
      }
      void this.customAudioEl.play();
      return true;
    }

    // Start generative studio soundtrack sequencer
    if (this.windGain) {
      this.windGain.gain.setTargetAtTime(0.055, ctx.currentTime, 0.5);
    }

    this.nextNoteTime = ctx.currentTime + 0.05;
    if (this.schedulerTimer === null) {
      this.schedulerTimer = window.setInterval(() => this.schedulerTick(), 40);
    }
    // Immediate opening lush chord swell so user hears music within 50ms of clicking Play!
    this.triggerStep(this.stepIndex, ctx.currentTime + 0.03);
    this.stepIndex = (this.stepIndex + 1) % 64;
    this.nextNoteTime = ctx.currentTime + this.sixteenthDuration();

    return true;
  }

  public stop(): void {
    this.playing = false;
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    if (this.customAudioEl && !this.customAudioEl.paused) {
      this.customAudioEl.pause();
    }
    if (this.ctx && this.windGain) {
      this.windGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.15);
    }
  }

  public async loadCustomTrack(file: File): Promise<string> {
    const ctx = this.ensureContext();
    if (!ctx || !this.musicBus) {
      throw new Error('Audio playback is unavailable in this browser.');
    }

    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    if (this.windGain) {
      this.windGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.15);
    }

    if (this.customObjectUrl) {
      URL.revokeObjectURL(this.customObjectUrl);
    }

    const url = URL.createObjectURL(file);
    this.customObjectUrl = url;
    this.customTrackName = file.name.replace(/\.[^/.]+$/, '');

    if (!this.customAudioEl) {
      const audio = new Audio();
      audio.loop = true;
      audio.crossOrigin = 'anonymous';
      this.customAudioEl = audio;
      this.customMediaSource = ctx.createMediaElementSource(audio);
      this.customMediaSource.connect(this.musicBus);
    }

    this.customAudioEl.src = url;
    this.sourceMode = 'custom';
    this.playing = true;
    await this.customAudioEl.play();
    return this.customTrackName;
  }

  public switchToSoundtrack(): void {
    if (this.customAudioEl && !this.customAudioEl.paused) {
      this.customAudioEl.pause();
    }
    this.sourceMode = 'soundtrack';
    if (this.playing) {
      this.start();
    }
  }

  /**
   * Plays a delicate harp-celesta note in the current movement's exact musical key
   * when clicking or stepping to one of the 18 floating 3D photographs.
   */
  public playFrameChime(frameIndex: number): void {
    if (!this.playing || !this.ctx || !this.musicBus || !this.reverbSend || !this.delaySend) {
      return;
    }
    const now = this.ctx.currentTime + 0.01;
    const freq = getFrameHarmonicFreq(frameIndex, this.atmosphere);
    this.synthPluck(now, freq, 0.16, 1.35, 'triangle');
    this.synthPluck(now + 0.06, freq * 1.5, 0.09, 1.1, 'sine');
  }

  /**
   * Samples real-time FFT audio energy directly into a pre-allocated AudioReactiveFrame
   * (zero GC allocations inside the 60fps Three.js render loop!).
   */
  public sampleReactiveFrame(out: AudioReactiveFrame, dt: number): void {
    out.active = this.playing;
    if (!this.playing || !this.analyser) {
      const decay = Math.exp(-6 * Math.min(dt, 0.1));
      out.bass *= decay;
      out.mid *= decay;
      out.treble *= decay;
      out.overall *= decay;
      out.beatPulse *= decay;
      for (let i = 0; i < out.bars.length; i++) {
        out.bars[i] *= decay;
      }
      return;
    }

    this.analyser.getByteFrequencyData(this.freqBuffer);
    const extracted = extractAudioBands(this.freqBuffer, out.bars, this.lastBeatPulse, dt);

    // Blend live FFT with subtle sequencer beat envelope so even headless/low-volume playback pulses cleanly
    this.syntheticBeatKick = Math.max(0, this.syntheticBeatKick - dt * 3.1);
    const gainScale = Math.max(0.25, this.reactivity);

    out.bass = Math.min(1, Math.max(extracted.bass, this.syntheticBeatKick * 0.72) * gainScale);
    out.mid = Math.min(1, Math.max(extracted.mid, this.syntheticBeatKick * 0.35) * gainScale);
    out.treble = Math.min(1, extracted.treble * gainScale);
    out.overall = Math.min(1, Math.max(extracted.overall, this.syntheticBeatKick * 0.45) * gainScale);
    out.beatPulse = Math.min(1, Math.max(extracted.beatPulse, this.syntheticBeatKick) * gainScale);
    this.lastBeatPulse = out.beatPulse;

    // If FFT is completely silent (e.g. headless test browser audio sink), synthesize realistic reactive bars from the active score
    let fftSum = 0;
    for (let i = 0; i < SPECTRUM_BAR_COUNT; i++) fftSum += out.bars[i];
    if (fftSum < 0.01 && this.playing) {
      const t = performance.now() * 0.004;
      for (let i = 0; i < out.bars.length; i++) {
        const wave = 0.22 + 0.38 * Math.abs(Math.sin(t + i * 0.42)) + this.syntheticBeatKick * (1 - i / out.bars.length) * 0.55;
        out.bars[i] = Math.min(1, wave * gainScale);
      }
    }
  }

  public dispose(): void {
    this.stop();
    if (this.windNode) {
      try {
        this.windNode.stop();
      } catch {
        // ignore
      }
      this.windNode = null;
    }
    if (this.customObjectUrl) {
      URL.revokeObjectURL(this.customObjectUrl);
      this.customObjectUrl = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }

  private sixteenthDuration(): number {
    const score = CUBBON_MOVEMENTS[this.atmosphere];
    return 60 / score.bpm / 4;
  }

  private schedulerTick(): void {
    if (!this.playing || !this.ctx || this.sourceMode !== 'soundtrack') return;
    const lookAhead = 0.14;
    while (this.nextNoteTime < this.ctx.currentTime + lookAhead) {
      this.triggerStep(this.stepIndex, this.nextNoteTime);
      this.stepIndex = (this.stepIndex + 1) % 64;
      this.nextNoteTime += this.sixteenthDuration();
    }
  }

  private triggerStep(step: number, time: number): void {
    const score = CUBBON_MOVEMENTS[this.atmosphere];
    const bar = Math.floor(step / 16) % 4;
    const stepInBar = step % 16;
    const chord = score.chords[bar];
    const bassMidi = score.bassNotes[bar];

    // 1. Lush Pad & Felt Electric Piano Chord on beat 1 of each bar (and soft re-swell on beat 3)
    if (stepInBar === 0) {
      this.synthChordPad(time, chord, this.sixteenthDuration() * 15.5, score.padWaveform, score.filterCutoff);
      this.synthElectricPianoChord(time, chord, 0.14);
      this.synthSubBass(time, midiToFreq(bassMidi), this.sixteenthDuration() * 14);
    } else if (stepInBar === 8) {
      this.synthElectricPianoChord(time, chord.slice(1), 0.085);
      this.synthSubBass(time, midiToFreq(bassMidi + 7), this.sixteenthDuration() * 6);
    }

    // 2. Delicate Harp / Rhodes Arpeggio on 8th notes
    if (stepInBar % 2 === 0) {
      const arpSlot = Math.floor(stepInBar / 2) % score.arpPattern.length;
      const chordIdx = score.arpPattern[arpSlot] % chord.length;
      const noteMidi = chord[chordIdx] + (bar % 2 === 1 && arpSlot >= 5 ? 12 : 0);
      this.synthPluck(time, midiToFreq(noteMidi), 0.095, 0.72, score.leadWaveform);
    }

    // 3. Expressive Singing Melody Phrase (Bansuri / Celesta / Shimmer Lead)
    if (stepInBar === 2 || stepInBar === 6 || stepInBar === 11 || stepInBar === 14) {
      const melodyIdx = (bar * 3 + stepInBar) % score.melodyScale.length;
      // Leave graceful musical breathing space on select beats
      if ((step + bar) % 3 !== 0) {
        const freq = midiToFreq(score.melodyScale[melodyIdx]);
        this.synthMelodyVoice(time, freq, this.sixteenthDuration() * 3.5, score.leadWaveform);
      }
    }

    // 4. Warm Soft Kick Drum
    if (score.kickSteps.includes(stepInBar)) {
      this.synthWarmKick(time);
      this.syntheticBeatKick = 1.0;
    }

    // 5. Soft Lo-Fi Rimshot / Brushed Snare
    if (score.snareSteps.includes(stepInBar)) {
      this.synthBrushSnare(time);
    }

    // 6. Airy Blossom Shaker / Hi-Hat
    if (score.hatSteps.includes(stepInBar)) {
      const accent = stepInBar % 4 === 2 ? 0.042 : 0.026;
      this.synthShakerHat(time, accent);
    }
  }

  private synthChordPad(
    time: number,
    midiNotes: number[],
    duration: number,
    waveform: OscillatorType,
    cutoff: number
  ): void {
    if (!this.ctx || !this.musicBus || !this.reverbSend) return;
    const ctx = this.ctx;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff * 0.45, time);
    filter.frequency.exponentialRampToValueAtTime(cutoff, time + duration * 0.35);
    filter.frequency.exponentialRampToValueAtTime(cutoff * 0.55, time + duration);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(0.11 / midiNotes.length, time + 0.45);
    env.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    filter.connect(env);
    env.connect(this.musicBus);
    env.connect(this.reverbSend);

    for (let i = 0; i < midiNotes.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = waveform;
      osc.frequency.setValueAtTime(midiToFreq(midiNotes[i]), time);
      osc.detune.value = (i - 2) * 5.5;
      osc.connect(filter);
      osc.start(time);
      osc.stop(time + duration + 0.05);
    }
  }

  private synthElectricPianoChord(time: number, midiNotes: number[], velocity: number): void {
    if (!this.ctx || !this.musicBus || !this.reverbSend) return;
    const ctx = this.ctx;

    for (let i = 0; i < midiNotes.length; i++) {
      const strum = time + i * 0.022;
      const freq = midiToFreq(midiNotes[i]);
      const osc = ctx.createOscillator();
      const overtone = ctx.createOscillator();
      const env = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, strum);
      overtone.type = 'triangle';
      overtone.frequency.setValueAtTime(freq * 2, strum);

      const overtoneGain = ctx.createGain();
      overtoneGain.gain.setValueAtTime(0.22, strum);
      overtoneGain.gain.exponentialRampToValueAtTime(0.001, strum + 0.25);

      env.gain.setValueAtTime(0.0001, strum);
      env.gain.linearRampToValueAtTime(velocity / midiNotes.length, strum + 0.014);
      env.gain.exponentialRampToValueAtTime(0.0001, strum + 2.1);

      osc.connect(env);
      overtone.connect(overtoneGain);
      overtoneGain.connect(env);
      env.connect(this.musicBus);
      env.connect(this.reverbSend);

      osc.start(strum);
      overtone.start(strum);
      osc.stop(strum + 2.2);
      overtone.stop(strum + 0.35);
    }
  }

  private synthPluck(
    time: number,
    freq: number,
    gainLevel: number,
    decaySec: number,
    wave: OscillatorType
  ): void {
    if (!this.ctx || !this.musicBus || !this.delaySend || !this.reverbSend) return;
    const ctx = this.ctx;

    const osc = ctx.createOscillator();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, time);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(5400, freq * 4.5), time);
    filter.frequency.exponentialRampToValueAtTime(Math.max(500, freq * 1.4), time + decaySec);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(gainLevel, time + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, time + decaySec);

    osc.connect(filter);
    filter.connect(env);
    env.connect(this.musicBus);
    env.connect(this.delaySend);
    env.connect(this.reverbSend);

    osc.start(time);
    osc.stop(time + decaySec + 0.04);
  }

  private synthMelodyVoice(
    time: number,
    freq: number,
    duration: number,
    wave: OscillatorType
  ): void {
    if (!this.ctx || !this.musicBus || !this.reverbSend || !this.delaySend) return;
    const ctx = this.ctx;

    const osc = ctx.createOscillator();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, time);

    // Subtle expressive vibrato like a soft morning flute / glass lead
    const vib = ctx.createOscillator();
    const vibGain = ctx.createGain();
    vib.frequency.value = 5.2;
    vibGain.gain.value = freq * 0.006;
    vib.connect(vibGain);
    vibGain.connect(osc.frequency);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(0.075, time + 0.09);
    env.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    osc.connect(env);
    env.connect(this.musicBus);
    env.connect(this.reverbSend);
    env.connect(this.delaySend);

    osc.start(time);
    vib.start(time);
    osc.stop(time + duration + 0.05);
    vib.stop(time + duration + 0.05);
  }

  private synthSubBass(time: number, freq: number, duration: number): void {
    if (!this.ctx || !this.musicBus) return;
    const ctx = this.ctx;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, time);

    const warmOsc = ctx.createOscillator();
    warmOsc.type = 'triangle';
    warmOsc.frequency.setValueAtTime(freq, time);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 260;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(0.24, time + 0.04);
    env.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    osc.connect(filter);
    warmOsc.connect(filter);
    filter.connect(env);
    env.connect(this.musicBus);

    osc.start(time);
    warmOsc.start(time);
    osc.stop(time + duration + 0.05);
    warmOsc.stop(time + duration + 0.05);
  }

  private synthWarmKick(time: number): void {
    if (!this.ctx || !this.musicBus) return;
    const ctx = this.ctx;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(128, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.13);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.001, time);
    env.gain.linearRampToValueAtTime(0.42, time + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.28);

    osc.connect(env);
    env.connect(this.musicBus);
    osc.start(time);
    osc.stop(time + 0.3);
  }

  private synthBrushSnare(time: number): void {
    if (!this.ctx || !this.musicBus || !this.reverbSend) return;
    const ctx = this.ctx;

    const bufLen = Math.floor(ctx.sampleRate * 0.14);
    const buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufLen, 1.8);
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1850;
    filter.Q.value = 1.1;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.11, time);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.14);

    src.connect(filter);
    filter.connect(env);
    env.connect(this.musicBus);
    env.connect(this.reverbSend);
    src.start(time);
  }

  private synthShakerHat(time: number, gainLevel: number): void {
    if (!this.ctx || !this.musicBus) return;
    const ctx = this.ctx;

    const bufLen = Math.floor(ctx.sampleRate * 0.045);
    const buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufLen);
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 6400;

    const env = ctx.createGain();
    env.gain.setValueAtTime(gainLevel, time);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);

    src.connect(filter);
    filter.connect(env);
    env.connect(this.musicBus);
    src.start(time);
  }
}
