import { useCallback, useEffect, useMemo, useState } from 'react';
import { CUBBON_FRAMES } from './data/cubbonFrames';
import { CubbonWorldCanvas } from './three/CubbonWorldCanvas';
import { WorldHud } from './components/WorldHud';
import { CubbonMusicEngine } from './utils/cubbonMusicEngine';
import { WORLD_ATMOSPHERES, type WorldFormation } from './three/worldMath';

export default function App() {
  const [formation, setFormation] = useState<WorldFormation>('avenue');
  const [focusedIndex, setFocusedIndex] = useState<number | null>(null);
  const [autoGlide, setAutoGlide] = useState(false);
  const [musicPlaying, setMusicPlaying] = useState(false);
  const [controlsOpen, setControlsOpen] = useState(true);
  const [progress, setProgress] = useState(0);
  const [progressSeekNonce, setProgressSeekNonce] = useState(0);

  const musicEngine = useMemo(() => {
    const engine = new CubbonMusicEngine();
    engine.setAtmosphere('morning');
    engine.setVolume(0.8);
    engine.setReactivity(1.35);
    return engine;
  }, []);

  useEffect(() => {
    const atmo = WORLD_ATMOSPHERES.morning;
    const root = document.documentElement;
    root.style.setProperty('--canvas', atmo.fogColor);
    root.style.setProperty('--surface', atmo.hudSurface);
    root.style.setProperty('--surface-elevated', atmo.hudSurface);
    root.style.setProperty('--ink', atmo.hudText);
    root.style.setProperty('--ink-muted', atmo.hudMuted);
    root.style.setProperty('--border', atmo.hudBorder);
    root.style.setProperty('--accent', atmo.hudAccent);
    root.style.setProperty('--accent-ink', atmo.hudAccentInk);
    root.classList.remove('dark');

    return () => {
      musicEngine.dispose();
    };
  }, [musicEngine]);

  const handleSelectFrame = useCallback(
    (index: number | null) => {
      setFocusedIndex(index);
      if (index !== null) {
        setAutoGlide(false);
        musicEngine.playFrameChime(index);
      }
    },
    [musicEngine]
  );

  const handleStepFrame = useCallback(
    (delta: -1 | 1) => {
      setAutoGlide(false);
      setFocusedIndex((prev) => {
        const total = CUBBON_FRAMES.length;
        const next = prev === null ? (delta > 0 ? 0 : total - 1) : (prev + delta + total) % total;
        musicEngine.playFrameChime(next);
        return next;
      });
    },
    [musicEngine]
  );

  const handleSeekProgress = useCallback((nextProgress: number) => {
    setFocusedIndex(null);
    setAutoGlide(false);
    setProgress(nextProgress);
    setProgressSeekNonce((n) => n + 1);
  }, []);

  const handleToggleAutoGlide = useCallback(() => {
    setFocusedIndex(null);
    setAutoGlide((prev) => !prev);
  }, []);

  const handleToggleMusic = useCallback(() => {
    setMusicPlaying((prev) => {
      if (prev) {
        musicEngine.stop();
        return false;
      }
      return musicEngine.start();
    });
  }, [musicEngine]);

  const handleChangeFormation = useCallback((next: WorldFormation) => {
    setFocusedIndex(null);
    setFormation(next);
  }, []);

  // Keyboard shortcuts: Space toggles music, H toggles HUD, Escape exits focused photo
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'BUTTON')
      ) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        handleToggleMusic();
      } else if (e.key === 'h' || e.key === 'H') {
        setControlsOpen((prev) => !prev);
      } else if (e.key === 'Escape' && focusedIndex !== null) {
        setFocusedIndex(null);
      } else if (focusedIndex !== null && e.key === 'ArrowRight') {
        handleStepFrame(1);
      } else if (focusedIndex !== null && e.key === 'ArrowLeft') {
        handleStepFrame(-1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [focusedIndex, handleStepFrame, handleToggleMusic]);

  return (
    <main className="relative h-screen w-screen overflow-hidden">
      <CubbonWorldCanvas
        plates={CUBBON_FRAMES}
        formation={formation}
        atmosphere="morning"
        focusedIndex={focusedIndex}
        autoGlide={autoGlide}
        petalsEnabled={true}
        musicPlaying={musicPlaying}
        musicEngine={musicEngine}
        progress={progress}
        progressSeekNonce={progressSeekNonce}
        onSelectFrame={handleSelectFrame}
        onProgressSync={setProgress}
        onStopAutoGlide={() => setAutoGlide(false)}
      />

      <WorldHud
        plates={CUBBON_FRAMES}
        formation={formation}
        focusedIndex={focusedIndex}
        autoGlide={autoGlide}
        musicPlaying={musicPlaying}
        musicEngine={musicEngine}
        controlsOpen={controlsOpen}
        progress={progress}
        onChangeFormation={handleChangeFormation}
        onSelectFrame={handleSelectFrame}
        onStepFrame={handleStepFrame}
        onToggleAutoGlide={handleToggleAutoGlide}
        onToggleMusic={handleToggleMusic}
        onToggleControls={() => setControlsOpen((o) => !o)}
        onSeekProgress={handleSeekProgress}
      />
    </main>
  );
}
