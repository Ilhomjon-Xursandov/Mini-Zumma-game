import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Flame,
  Heart,
  Lock,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ZumaEngine } from './game/engine';
import { LEVELS } from './game/tracks';
import { HudSnapshot, VIRTUAL_HEIGHT, VIRTUAL_WIDTH } from './game/types';

const ARENA_BG_URL = '/src/assets/images/arena_stone_bg_1798086188522.jpg';

const INITIAL_HUD: HudSnapshot = {
  state: 'TITLE_MENU',
  score: 0,
  highScore: 0,
  levelIndex: 0,
  levelCount: LEVELS.length,
  levelName: LEVELS[0].name,
  lives: 3,
  maxLives: 3,
  progress: 0,
  spawningDone: false,
  chainRemaining: 0,
  dangerRatio: 0,
  comboBest: 1,
  levelScore: 0,
  levelTimeSec: 0,
  levelBonus: 0,
  unlockedLevel: 0,
  activeEffects: { reverse: 0, slow: 0, accuracy: 0 },
  muted: false,
};

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<ZumaEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [selectedLevel, setSelectedLevel] = useState(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // Match internal bitmap resolution scaled by devicePixelRatio for razor-sharp rendering
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = VIRTUAL_WIDTH * dpr;
    canvas.height = VIRTUAL_HEIGHT * dpr;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.scale(dpr, dpr);
    }

    const engine = new ZumaEngine(canvas, (snapshot) => {
      setHud(snapshot);
    }, ARENA_BG_URL);
    engineRef.current = engine;
    engine.start();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        e.preventDefault();
        engine.swapShooterColors();
      } else if (e.code === 'Escape' || e.code === 'KeyP') {
        e.preventDefault();
        engine.togglePause();
      } else if (e.code === 'KeyM') {
        engine.toggleMute();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  const handleStart = (lvl = selectedLevel) => {
    engineRef.current?.startNewGame(lvl);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    engineRef.current?.handlePointerMove(e.clientX, e.clientY);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button === 2) {
      e.preventDefault();
      engineRef.current?.swapShooterColors();
      return;
    }
    engineRef.current?.handlePointerMove(e.clientX, e.clientY);
    if (e.pointerType === 'mouse') {
      engineRef.current?.handlePointerShoot(e.clientX, e.clientY);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType !== 'mouse' && e.button !== 2) {
      engineRef.current?.handlePointerShoot(e.clientX, e.clientY);
    }
  };

  const isOverlayOpen = hud.state !== 'PLAYING';
  const activeEffectList: { key: string; label: string; secs: number; color: string }[] = [];
  if (hud.activeEffects.reverse > 0) {
    activeEffectList.push({
      key: 'reverse',
      label: 'Orqaga',
      secs: hud.activeEffects.reverse,
      color: '#7dd3fc',
    });
  }
  if (hud.activeEffects.slow > 0) {
    activeEffectList.push({
      key: 'slow',
      label: 'Sekin',
      secs: hud.activeEffects.slow,
      color: '#bef264',
    });
  }
  if (hud.activeEffects.accuracy > 0) {
    activeEffectList.push({
      key: 'accuracy',
      label: 'Aniq nishon',
      secs: hud.activeEffects.accuracy,
      color: '#fde047',
    });
  }

  return (
    <div className="h-screen w-screen bg-[#0c151c] text-[#f3efe6] flex flex-col overflow-hidden">
      {/* Compact single-row Top Bar (Clean typography, unboxed tabular metrics) */}
      <header className="h-14 shrink-0 px-4 md:px-6 flex items-center justify-between gap-4 border-b border-[#d4a34a]/15 bg-[#0f1a23]">
        <button
          type="button"
          onClick={() => engineRef.current?.returnToTitle()}
          className="font-display text-lg md:text-xl font-bold tracking-wide text-[#f1d18a] hover:text-[#ffe3a3] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a34a]"
        >
          Mini Zumma
        </button>

        {/* Live unboxed telemetry counters */}
        <div className="flex items-center gap-3 md:gap-5 text-xs md:text-sm min-w-0">
          <div className="flex items-baseline gap-1.5 whitespace-nowrap">
            <span className="text-[#99a8b2]">Ball</span>
            <span className="font-mono-num font-bold text-[#f7f4ec]">
              {hud.score.toLocaleString('en-US')}
            </span>
          </div>

          <span className="hidden sm:inline text-[#4c5f6b]" aria-hidden="true">·</span>

          <div className="hidden sm:flex items-baseline gap-1.5 whitespace-nowrap">
            <span className="text-[#99a8b2]">Rekord</span>
            <span className="font-mono-num font-semibold text-[#e6c47a]">
              {hud.highScore.toLocaleString('en-US')}
            </span>
          </div>

          <span className="hidden md:inline text-[#4c5f6b]" aria-hidden="true">·</span>

          <div className="hidden md:flex items-baseline gap-1.5 whitespace-nowrap">
            <span className="text-[#99a8b2]">Bosqich</span>
            <span className="font-mono-num font-semibold text-[#f7f4ec]">
              {hud.levelIndex + 1}/{hud.levelCount}
            </span>
          </div>

          <span className="text-[#4c5f6b]" aria-hidden="true">·</span>

          {/* Lives rendered with explicit count + heart icons */}
          <div
            className="flex items-center gap-1 whitespace-nowrap"
            aria-label={`Qolgan jon: ${hud.lives}`}
          >
            {Array.from({ length: hud.maxLives }).map((_, i) => (
              <Heart
                key={i}
                className={`w-4 h-4 transition-opacity ${
                  i < hud.lives
                    ? 'fill-[#d93843] text-[#ff7b82]'
                    : 'text-[#394b57]'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Functional right-side controls */}
        <div className="flex items-center gap-1.5 md:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => engineRef.current?.swapShooterColors()}
            disabled={hud.state !== 'PLAYING'}
            title="Rangni almashtirish (Probel)"
            className="h-9 px-2.5 md:px-3 inline-flex items-center gap-1.5 text-xs font-medium rounded-md border border-[#d4a34a]/25 text-[#e9dfc8] hover:bg-[#1a2a36] disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a34a]"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Almashtir</span>
          </button>

          <button
            type="button"
            onClick={() => engineRef.current?.toggleMute()}
            title={hud.muted ? 'Ovozni yoqish (M)' : 'Ovozni oʻchirish (M)'}
            aria-label={hud.muted ? 'Ovozni yoqish' : 'Ovozni oʻchirish'}
            className="h-9 w-9 inline-flex items-center justify-center rounded-md border border-[#d4a34a]/25 text-[#e9dfc8] hover:bg-[#1a2a36] transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a34a]"
          >
            {hud.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => engineRef.current?.togglePause()}
            disabled={hud.state !== 'PLAYING' && hud.state !== 'PAUSED'}
            title={hud.state === 'PAUSED' ? 'Davom ettirish (P)' : 'Pauza (P)'}
            aria-label={hud.state === 'PAUSED' ? 'Davom ettirish' : 'Pauza'}
            className="h-9 w-9 inline-flex items-center justify-center rounded-md border border-[#d4a34a]/25 text-[#e9dfc8] hover:bg-[#1a2a36] disabled:opacity-40 disabled:cursor-not-allowed transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a34a]"
          >
            {hud.state === 'PAUSED' ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Main Arena Stage */}
      <main className="relative flex-1 flex flex-col items-center justify-center p-2 md:p-4 overflow-hidden">
        {/* Progress bar strictly along the top rim of the arena when actively playing */}
        {hud.state === 'PLAYING' && (
          <div className="w-full max-w-[1200px] mb-1.5 flex items-center justify-between gap-4 px-1 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[#d8be84] font-medium truncate">{hud.levelName}</span>
              <span className="text-[#4c5f6b]" aria-hidden="true">·</span>
              <span className="text-[#99a8b2] whitespace-nowrap">
                {hud.spawningDone
                  ? `Qolgan shar: ${hud.chainRemaining}`
                  : `Maqsad: ${Math.round(hud.progress * 100)}%`}
              </span>
            </div>

            <div className="flex items-center gap-3 flex-1 max-w-xs justify-end">
              {activeEffectList.length > 0 && (
                <div className="hidden sm:flex items-center gap-2.5 whitespace-nowrap">
                  {activeEffectList.map((eff) => (
                    <span
                      key={eff.key}
                      className="font-mono-num font-semibold"
                      style={{ color: eff.color }}
                    >
                      {eff.label} {eff.secs.toFixed(1)}s
                    </span>
                  ))}
                </div>
              )}
              <div className="w-28 md:w-44 h-1.5 bg-[#1b2832] rounded-full overflow-hidden border border-[#d4a34a]/20 shrink-0">
                <div
                  className="h-full transition-all duration-150 ease-out"
                  style={{
                    width: `${Math.round(hud.progress * 100)}%`,
                    background: hud.spawningDone
                      ? '#2dd4bf'
                      : 'linear-gradient(90deg, #b88635, #f3c669)',
                  }}
                />
              </div>
            </div>
          </div>
        )}

        {/* Responsive 16:9 Canvas Container */}
        <div
          className="relative w-full max-w-[1200px] aspect-[16/9] max-h-[calc(100vh-110px)] rounded-lg overflow-hidden border border-[#b88b47]/35 bg-[#13202a] shadow-[0_24px_70px_rgba(0,0,0,0.65)]"
          onContextMenu={(e) => e.preventDefault()}
        >
          <canvas
            ref={canvasRef}
            onPointerMove={handlePointerMove}
            onPointerDown={handlePointerDown}
            onPointerUp={handlePointerUp}
            className={`w-full h-full block touch-none ${
              hud.state === 'PLAYING' ? 'cursor-crosshair' : 'cursor-default'
            }`}
          />

          {/* State Overlays */}
          {isOverlayOpen && (
            <div className="absolute inset-0 bg-[#081016]/72 backdrop-blur-[3px] flex items-center justify-center p-4">
              {hud.state === 'TITLE_MENU' && (
                <div className="w-full max-w-lg rounded-lg border border-[#d4a34a]/35 bg-[#111e28]/95 px-6 py-7 md:px-8 md:py-8 shadow-[0_20px_60px_rgba(0,0,0,0.6)] text-center">
                  <h1 className="font-display text-3xl md:text-5xl font-bold tracking-wide text-[#f4d48e] leading-tight">
                    Mini Zumma
                  </h1>
                  <p className="mt-2.5 text-sm md:text-base text-[#b8c4cc] leading-relaxed max-w-md mx-auto">
                    Bir xil rangdagi uchta yoki undan koʻp sharni ketma-ket birlashtirib, yoʻlakni tozalang.
                  </p>

                  {/* Selectable level strip */}
                  <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-2 text-left">
                    {LEVELS.map((lvl, idx) => {
                      const locked = idx > hud.unlockedLevel;
                      const active = selectedLevel === idx;
                      return (
                        <button
                          key={lvl.id}
                          type="button"
                          disabled={locked}
                          onClick={() => setSelectedLevel(idx)}
                          className={`p-2.5 rounded-md border text-left transition-colors cursor-pointer disabled:cursor-not-allowed ${
                            active
                              ? 'border-[#e5b864] bg-[#213340] text-[#fdf8eb]'
                              : locked
                                ? 'border-[#253542] bg-[#0e1820]/60 text-[#5c6f7c]'
                                : 'border-[#334857] bg-[#162530] text-[#c7d2d9] hover:border-[#b88b47]/60'
                          }`}
                        >
                          <div className="flex items-center justify-between text-[11px] font-mono-num">
                            <span>{lvl.id}-bosqich</span>
                            {locked && <Lock className="w-3 h-3" />}
                          </div>
                          <div className="mt-0.5 text-xs font-semibold truncate">
                            {lvl.name}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => handleStart(selectedLevel)}
                      className="w-full sm:w-auto px-8 py-3 rounded-md bg-[#d4a34a] hover:bg-[#e5b864] text-[#111920] font-semibold text-sm md:text-base transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f4d48e]"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      Oʻyinni boshlash
                    </button>
                  </div>

                  <div className="mt-5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-[#8ea0ac]">
                    <span>Sichqoncha — nishon</span>
                    <span aria-hidden="true">·</span>
                    <span>Bosish — otish</span>
                    <span aria-hidden="true">·</span>
                    <span>Probel — almashtirish</span>
                  </div>
                </div>
              )}

              {hud.state === 'PAUSED' && (
                <div className="w-full max-w-sm rounded-lg border border-[#d4a34a]/35 bg-[#111e28]/95 px-6 py-7 text-center shadow-[0_20px_60px_rgba(0,0,0,0.6)]">
                  <h2 className="font-display text-2xl font-bold text-[#f4d48e]">Pauza</h2>
                  <p className="mt-1.5 text-sm text-[#9fb0bc]">{hud.levelName}</p>
                  <div className="mt-6 flex flex-col gap-2.5">
                    <button
                      type="button"
                      onClick={() => engineRef.current?.togglePause()}
                      className="w-full py-2.5 px-5 rounded-md bg-[#d4a34a] hover:bg-[#e5b864] text-[#111920] font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Davom ettirish
                    </button>
                    <button
                      type="button"
                      onClick={() => engineRef.current?.restartCurrentLevel()}
                      className="w-full py-2.5 px-5 rounded-md border border-[#3a5060] text-[#e7eef2] hover:bg-[#1c2e3b] font-medium text-sm transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Bosqichni qaytadan boshlash
                    </button>
                    <button
                      type="button"
                      onClick={() => engineRef.current?.returnToTitle()}
                      className="w-full py-2 px-5 text-sm text-[#9fb0bc] hover:text-[#f3efe6] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Bosh menyuga qaytish
                    </button>
                  </div>
                </div>
              )}

              {hud.state === 'ROUND_SUMMARY' && (
                <div className="w-full max-w-md rounded-lg border border-[#d4a34a]/45 bg-[#111e28]/95 px-6 py-7 text-center shadow-[0_20px_60px_rgba(0,0,0,0.6)]">
                  <h2 className="font-display text-2xl md:text-3xl font-bold text-[#f4d48e]">
                    Bosqich tugadi!
                  </h2>
                  <p className="mt-1 text-sm text-[#9fb0bc]">{hud.levelName}</p>

                  <div className="mt-5 grid grid-cols-3 gap-3 border-y border-[#2a3d4b] py-4 text-center">
                    <div>
                      <div className="text-[11px] text-[#8ea0ac]">Vaqt</div>
                      <div className="mt-0.5 font-mono-num text-base font-bold text-[#f3efe6]">
                        {formatTime(hud.levelTimeSec)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#8ea0ac]">Bonus</div>
                      <div className="mt-0.5 font-mono-num text-base font-bold text-[#e6c47a]">
                        +{hud.levelBonus}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#8ea0ac]">Eng katta zanjir</div>
                      <div className="mt-0.5 font-mono-num text-base font-bold text-[#2dd4bf]">
                        x{hud.comboBest}
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 text-sm text-[#b8c4cc]">
                    Umumiy ball:{' '}
                    <span className="font-mono-num font-bold text-[#f7f4ec]">
                      {hud.score.toLocaleString('en-US')}
                    </span>
                  </div>

                  <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => engineRef.current?.nextLevel()}
                      className="w-full sm:w-auto px-7 py-2.5 rounded-md bg-[#d4a34a] hover:bg-[#e5b864] text-[#111920] font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Keyingi bosqich
                    </button>
                    <button
                      type="button"
                      onClick={() => engineRef.current?.restartCurrentLevel()}
                      className="w-full sm:w-auto px-5 py-2.5 rounded-md border border-[#3a5060] text-[#dce5eb] hover:bg-[#1c2e3b] text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Qayta oʻynash
                    </button>
                  </div>
                </div>
              )}

              {hud.state === 'GAME_OVER' && (
                <div className="w-full max-w-md rounded-lg border border-[#d93843]/45 bg-[#111e28]/95 px-6 py-7 text-center shadow-[0_20px_60px_rgba(0,0,0,0.6)]">
                  <h2 className="font-display text-2xl md:text-3xl font-bold text-[#ff8a8f]">
                    Oʻyin tugadi
                  </h2>
                  <p className="mt-1.5 text-sm text-[#9fb0bc]">
                    Sharlar qopqonga yetib bordi. Yana bir bor urinib koʻring!
                  </p>

                  <div className="mt-5 grid grid-cols-2 gap-3 border-y border-[#2a3d4b] py-4">
                    <div>
                      <div className="text-[11px] text-[#8ea0ac]">Ball</div>
                      <div className="mt-0.5 font-mono-num text-xl font-bold text-[#f7f4ec]">
                        {hud.score.toLocaleString('en-US')}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#8ea0ac]">Eng yaxshi rekord</div>
                      <div className="mt-0.5 font-mono-num text-xl font-bold text-[#e6c47a]">
                        {hud.highScore.toLocaleString('en-US')}
                      </div>
                    </div>
                  </div>

                  <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => engineRef.current?.restartCurrentLevel()}
                      className="w-full sm:w-auto px-7 py-2.5 rounded-md bg-[#d4a34a] hover:bg-[#e5b864] text-[#111920] font-semibold text-sm transition-colors inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                    >
                      <RotateCcw className="w-4 h-4" />
                      Qayta oʻynash
                    </button>
                    <button
                      type="button"
                      onClick={() => engineRef.current?.returnToTitle()}
                      className="w-full sm:w-auto px-5 py-2.5 rounded-md border border-[#3a5060] text-[#dce5eb] hover:bg-[#1c2e3b] text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Bosh menyu
                    </button>
                  </div>
                </div>
              )}

              {hud.state === 'VICTORY' && (
                <div className="w-full max-w-md rounded-lg border border-[#e5b864]/55 bg-[#111e28]/95 px-6 py-7 text-center shadow-[0_20px_60px_rgba(0,0,0,0.6)]">
                  <div className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-[#d4a34a]/15 text-[#f4d48e] mb-2">
                    <Flame className="w-6 h-6" />
                  </div>
                  <h2 className="font-display text-2xl md:text-3xl font-bold text-[#f4d48e]">
                    Gʻalaba!
                  </h2>
                  <p className="mt-1.5 text-sm text-[#b8c4cc]">
                    Barcha {hud.levelCount} bosqichni muvaffaqiyatli yakunladingiz.
                  </p>

                  <div className="mt-5 grid grid-cols-2 gap-3 border-y border-[#2a3d4b] py-4">
                    <div>
                      <div className="text-[11px] text-[#8ea0ac]">Yakuniy ball</div>
                      <div className="mt-0.5 font-mono-num text-xl font-bold text-[#f7f4ec]">
                        {hud.score.toLocaleString('en-US')}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#8ea0ac]">Rekord</div>
                      <div className="mt-0.5 font-mono-num text-xl font-bold text-[#e6c47a]">
                        {hud.highScore.toLocaleString('en-US')}
                      </div>
                    </div>
                  </div>

                  <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => handleStart(0)}
                      className="w-full sm:w-auto px-7 py-2.5 rounded-md bg-[#d4a34a] hover:bg-[#e5b864] text-[#111920] font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Qaytadan boshlash
                    </button>
                    <button
                      type="button"
                      onClick={() => engineRef.current?.returnToTitle()}
                      className="w-full sm:w-auto px-5 py-2.5 rounded-md border border-[#3a5060] text-[#dce5eb] hover:bg-[#1c2e3b] text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Bosh menyu
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
