import { useEffect, useRef } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CircleDot,
  Compass,
  Music,
  Pause,
  Play,
  X,
} from 'lucide-react';
import type { GalleryPlate } from '../utils/themeEngine';
import type { CubbonMusicEngine } from '../utils/cubbonMusicEngine';
import { createEmptyAudioFrame } from '../utils/musicTheory';
import { WORLD_ATMOSPHERES, type WorldFormation } from '../three/worldMath';

export interface WorldHudProps {
  plates: GalleryPlate[];
  formation: WorldFormation;
  focusedIndex: number | null;
  autoGlide: boolean;
  musicPlaying: boolean;
  musicEngine: CubbonMusicEngine;
  controlsOpen: boolean;
  progress: number;
  onChangeFormation: (formation: WorldFormation) => void;
  onSelectFrame: (index: number | null) => void;
  onStepFrame: (delta: -1 | 1) => void;
  onToggleAutoGlide: () => void;
  onToggleMusic: () => void;
  onToggleControls: () => void;
  onSeekProgress: (progress: number) => void;
}

/**
 * Delicate 14-bar live audio equalizer drawn only while music is playing.
 */
function MiniSpectrumCanvas({
  playing,
  accentColor,
  mutedColor,
  musicEngine,
}: {
  playing: boolean;
  accentColor: string;
  mutedColor: string;
  musicEngine: CubbonMusicEngine;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const sample = createEmptyAudioFrame();
    const barCount = 14;

    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      if (playing) {
        musicEngine.sampleReactiveFrame(sample, 0.085);
      }

      const gap = 2;
      const barW = Math.floor((w - gap * (barCount - 1)) / barCount);

      for (let i = 0; i < barCount; i++) {
        const energy = playing ? sample.bars[i] || 0 : 0.1;
        const barH = Math.max(3, Math.round(energy * (h - 2)));
        const x = i * (barW + gap);
        const y = h - barH;
        ctx.fillStyle = playing ? accentColor : mutedColor;
        ctx.globalAlpha = playing ? 0.92 : 0.3;
        ctx.fillRect(x, y, barW, barH);
      }
      ctx.globalAlpha = 1;
    };

    draw();
    if (!playing) return;

    const timer = window.setInterval(draw, 85);
    return () => window.clearInterval(timer);
  }, [playing, accentColor, mutedColor, musicEngine]);

  return (
    <canvas
      ref={canvasRef}
      width={66}
      height={18}
      aria-hidden="true"
      className="hidden h-[18px] w-[66px] shrink-0 sm:block"
    />
  );
}

export function WorldHud({
  plates,
  formation,
  focusedIndex,
  autoGlide,
  musicPlaying,
  musicEngine,
  controlsOpen,
  progress,
  onChangeFormation,
  onSelectFrame,
  onStepFrame,
  onToggleAutoGlide,
  onToggleMusic,
  onToggleControls,
  onSeekProgress,
}: WorldHudProps) {
  const atmo = WORLD_ATMOSPHERES.morning;
  const focusedPlate = focusedIndex !== null ? plates[focusedIndex] : null;
  const activeStep =
    focusedIndex !== null
      ? focusedIndex + 1
      : Math.min(plates.length, Math.max(1, Math.round(progress * (plates.length - 1)) + 1));

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between">
      {/* Minimal Public-Ready Top-Left Title */}
      <header className="flex items-start justify-between px-5 pt-5 sm:px-7 sm:pt-6">
        <div
          className="pointer-events-auto rounded-xl border px-4 py-2.5 shadow-sm"
          style={{
            backgroundColor: atmo.hudSurface,
            borderColor: atmo.hudBorder,
            color: atmo.hudText,
          }}
        >
          <h1 className="font-serif text-xl leading-none font-semibold tracking-tight sm:text-2xl">
            Cubbon Park
          </h1>
          <p
            className="mt-1 font-mono text-[11px] tracking-[0.14em] uppercase"
            style={{ color: atmo.hudMuted }}
          >
            Bengaluru · Spring Bloom
          </p>
        </div>
      </header>

      {/* Bottom Dock Region: optional Focused Photo Caption + Clean Minimal Public Bar */}
      <div className="flex flex-col items-center px-3 pb-4 sm:px-5 sm:pb-5">
        {focusedPlate && (
          <section
            aria-label="Focused photograph details"
            className="pointer-events-auto mb-3 w-full max-w-[660px] rounded-2xl border px-4 py-3 shadow-md sm:px-5"
            style={{
              backgroundColor: atmo.hudSurface,
              borderColor: atmo.hudBorder,
              color: atmo.hudText,
            }}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span
                    className="font-mono text-[11px] font-medium tracking-[0.14em] uppercase"
                    style={{ color: atmo.hudAccent }}
                  >
                    {focusedPlate.plateNumber} / {plates.length}
                  </span>
                  <span className="text-xs opacity-40">·</span>
                  <span className="truncate text-xs" style={{ color: atmo.hudMuted }}>
                    {focusedPlate.location}
                  </span>
                </div>
                <h2 className="mt-0.5 font-serif text-lg leading-snug font-semibold sm:text-xl">
                  {focusedPlate.title}
                </h2>
                <p
                  className="mt-0.5 line-clamp-2 font-serif text-sm italic"
                  style={{ color: atmo.hudMuted }}
                >
                  “{focusedPlate.poem}”
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onStepFrame(-1)}
                  aria-label="Previous photograph"
                  className="flex h-8 w-8 items-center justify-center rounded-lg border transition-opacity hover:opacity-80"
                  style={{ borderColor: atmo.hudBorder, color: atmo.hudText }}
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onStepFrame(1)}
                  aria-label="Next photograph"
                  className="flex h-8 w-8 items-center justify-center rounded-lg border transition-opacity hover:opacity-80"
                  style={{ borderColor: atmo.hudBorder, color: atmo.hudText }}
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onSelectFrame(null)}
                  aria-label="Return to walk"
                  className="flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-medium transition-opacity hover:opacity-90"
                  style={{ backgroundColor: atmo.hudAccent, color: atmo.hudAccentInk }}
                >
                  <X className="h-3.5 w-3.5" />
                  <span>Walk</span>
                </button>
              </div>
            </div>
          </section>
        )}

        {/* Single Sleek Collapsible Control Bar */}
        <div className="pointer-events-auto flex w-full max-w-[760px] flex-col items-center">
          <button
            type="button"
            onClick={onToggleControls}
            aria-expanded={controlsOpen}
            aria-label={controlsOpen ? 'Hide Controls' : 'Show Controls'}
            className="mb-1.5 inline-flex items-center gap-1.5 rounded-lg border px-3 py-1 text-[11px] font-medium tracking-[0.06em] uppercase shadow-sm transition-opacity hover:opacity-90"
            style={{
              backgroundColor: atmo.hudSurface,
              borderColor: atmo.hudBorder,
              color: atmo.hudText,
            }}
          >
            {controlsOpen ? (
              <>
                <ChevronDown className="h-3.5 w-3.5" />
                <span>Hide</span>
              </>
            ) : (
              <>
                <ChevronUp className="h-3.5 w-3.5" />
                <span>Controls</span>
              </>
            )}
          </button>

          {controlsOpen && (
            <nav
              aria-label="Park walk and music controls"
              className="w-full rounded-2xl border px-3 py-2.5 shadow-lg sm:px-4"
              style={{
                backgroundColor: atmo.hudSurface,
                borderColor: atmo.hudBorder,
                color: atmo.hudText,
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                {/* 1. Music Play / Pause + Live Equalizer */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onToggleMusic}
                    aria-pressed={musicPlaying}
                    aria-label={musicPlaying ? 'Pause music' : 'Play music'}
                    className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-opacity hover:opacity-90"
                    style={{
                      backgroundColor: atmo.hudAccent,
                      color: atmo.hudAccentInk,
                    }}
                  >
                    {musicPlaying ? (
                      <Pause className="h-3.5 w-3.5" />
                    ) : (
                      <Music className="h-3.5 w-3.5" />
                    )}
                    <span>{musicPlaying ? 'Pause' : 'Music'}</span>
                  </button>

                  <MiniSpectrumCanvas
                    playing={musicPlaying}
                    accentColor={atmo.hudAccent}
                    mutedColor={atmo.hudMuted}
                    musicEngine={musicEngine}
                  />
                </div>

                <div
                  className="hidden h-5 w-px sm:block"
                  style={{ backgroundColor: atmo.hudBorder }}
                />

                {/* 2. Glide & Walk Scrubber */}
                <div className="flex min-w-[200px] flex-1 items-center gap-2">
                  <button
                    type="button"
                    onClick={onToggleAutoGlide}
                    aria-label={autoGlide ? 'Pause glide' : 'Start auto-glide'}
                    aria-pressed={autoGlide}
                    className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-opacity hover:opacity-90"
                    style={{
                      backgroundColor: autoGlide ? atmo.hudAccent : 'transparent',
                      borderColor: autoGlide ? atmo.hudAccent : atmo.hudBorder,
                      color: autoGlide ? atmo.hudAccentInk : atmo.hudText,
                    }}
                  >
                    {autoGlide ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                    <span>{autoGlide ? 'Gliding' : 'Glide'}</span>
                  </button>

                  <label className="flex min-w-[80px] flex-1 items-center" aria-label="Walk along avenue">
                    <input
                      type="range"
                      min={0}
                      max={1000}
                      value={Math.round(progress * 1000)}
                      onChange={(e) => onSeekProgress(Number(e.target.value) / 1000)}
                      aria-label="Walk progress"
                      className="h-1.5 w-full min-w-[80px] cursor-pointer accent-current"
                      style={{ color: atmo.hudAccent }}
                    />
                  </label>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onStepFrame(-1)}
                      aria-label="Previous photograph"
                      className="flex h-7 w-7 items-center justify-center rounded-md border transition-opacity hover:opacity-80"
                      style={{ borderColor: atmo.hudBorder, color: atmo.hudText }}
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </button>
                    <span
                      className="min-w-[40px] text-center font-mono text-[11px]"
                      style={{ color: atmo.hudMuted }}
                    >
                      {String(activeStep).padStart(2, '0')}/{plates.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => onStepFrame(1)}
                      aria-label="Next photograph"
                      className="flex h-7 w-7 items-center justify-center rounded-md border transition-opacity hover:opacity-80"
                      style={{ borderColor: atmo.hudBorder, color: atmo.hudText }}
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* 3. Avenue / Blossom Ring View Switcher */}
                <div
                  role="group"
                  aria-label="View formation"
                  className="flex items-center rounded-lg border p-0.5"
                  style={{ borderColor: atmo.hudBorder }}
                >
                  <button
                    type="button"
                    onClick={() => onChangeFormation('avenue')}
                    aria-pressed={formation === 'avenue'}
                    className="flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors"
                    style={{
                      backgroundColor: formation === 'avenue' ? atmo.hudAccent : 'transparent',
                      color: formation === 'avenue' ? atmo.hudAccentInk : atmo.hudText,
                    }}
                  >
                    <Compass className="h-3.5 w-3.5" />
                    <span>Avenue</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeFormation('ring')}
                    aria-pressed={formation === 'ring'}
                    className="flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors"
                    style={{
                      backgroundColor: formation === 'ring' ? atmo.hudAccent : 'transparent',
                      color: formation === 'ring' ? atmo.hudAccentInk : atmo.hudText,
                    }}
                  >
                    <CircleDot className="h-3.5 w-3.5" />
                    <span>Blossom Ring</span>
                  </button>
                </div>
              </div>
            </nav>
          )}
        </div>
      </div>
    </div>
  );
}
