import { useEffect, useRef, useState } from 'react';
import titleBgUrl from './assets/images/title_bg_1798050091337.jpg';
import { OutcomeModal, PauseModal } from './components/GameModals';
import {
  CoherenceSocket,
  MuteIcon,
  PauseIcon,
  RestartIcon,
  SanctuaryIcon,
} from './components/HudIcons';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { TitleEmblem } from './components/TitleEmblem';
import { ShapeOfWarmEngine } from './game/engine';
import { CHAPTERS, MAX_COHERENCE } from './game/rules';
import type { HudSnapshot, RunStats } from './game/types';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  score: 0,
  bestScore: 0,
  coherence: MAX_COHERENCE,
  maxCoherence: MAX_COHERENCE,
  crackedFlash: false,
  chapterIndex: 0,
  chapterRoman: 'I',
  chapterTitle: 'Ordinary Light',
  chapterSubtitle: 'Sweep a circle around drifting seeds to close the loop',
  chapterNodes: 0,
  chapterGoal: 6,
  totalNodes: 0,
  loopsClosed: 0,
  keyLocksMatched: 0,
  maxCombo: 0,
  currentCombo: 0,
  elapsedSeconds: 0,
  endlessMode: false,
  highestChapter: 0,
  isPausedByHold: false,
  friendActive: false,
  muted: false,
  bannerTick: 0,
};

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<ShapeOfWarmEngine | null>(null);
  const breathFillRef = useRef<HTMLDivElement | null>(null);
  const breathLabelRef = useRef<HTMLSpanElement | null>(null);
  const comboBadgeRef = useRef<HTMLDivElement | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [runStats, setRunStats] = useState<RunStats | null>(null);
  const [selectedStartChapter, setSelectedStartChapter] = useState(0);
  const [titleImgBroken, setTitleImgBroken] = useState(false);

  // Mirror state machine to document.body.dataset.state
  useEffect(() => {
    const mapped =
      hud.phase === 'victory' || hud.phase === 'gameover'
        ? 'gameover'
        : hud.phase;
    document.body.dataset.state = mapped;
  }, [hud.phase]);

  // Mount isolated simulation engine once
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new ShapeOfWarmEngine(canvas, {
      onHudChange: (snapshot) => {
        setHud(snapshot);
      },
      onRunEnd: (stats) => {
        setRunStats(stats);
      },
      onBreathUpdate: (breath, isPausing) => {
        if (breathFillRef.current) {
          breathFillRef.current.style.transform = `scaleX(${Math.max(0, Math.min(1, breath))})`;
          breathFillRef.current.style.backgroundColor = isPausing
            ? '#96CCC9'
            : '#E8985E';
        }
        if (breathLabelRef.current) {
          breathLabelRef.current.textContent = isPausing ? 'Sanctuary' : 'Pause';
        }
      },
      onComboUpdate: (combo) => {
        if (!comboBadgeRef.current) return;
        if (combo >= 2) {
          comboBadgeRef.current.style.opacity = '1';
          comboBadgeRef.current.textContent = `${combo}x`;
        } else {
          comboBadgeRef.current.style.opacity = '0';
        }
      },
    });
    engineRef.current = engine;
    engine.start();

    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      engine.startNewGame(0, false, false);
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleStart = (chapterIdx = selectedStartChapter) => {
    setRunStats(null);
    engineRef.current?.startNewGame(chapterIdx, false);
  };

  const chapterProgressPct = Math.min(
    100,
    Math.round((hud.chapterNodes / Math.max(1, hud.chapterGoal)) * 100)
  );

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#0D151B]">
      {/* Isolated live 60fps Canvas */}
      <canvas
        ref={canvasRef}
        data-testid="game-canvas"
        tabIndex={0}
        className="block w-full h-full touch-none outline-none cursor-crosshair"
        aria-label="Shape of Warm game canvas"
      />

      {/* TITLE SCREEN OVERLAY */}
      {hud.phase === 'title' && (
        <div className="fixed inset-0 z-20 flex flex-col justify-between">
          {/* Bespoke 16:9 tapestry key-art backdrop */}
          {!titleImgBroken && (
            <img
              src={titleBgUrl}
              alt="Woven celestial gold spiral tapestry drifting in deep twilight indigo mist"
              referrerPolicy="no-referrer"
              onError={() => {
                setTitleImgBroken(true);
                engineRef.current?.setTitleImageActive(false);
              }}
              className="absolute inset-0 w-full h-full object-cover object-right pointer-events-none select-none"
            />
          )}
          {/* Measured left-side calm scrim for high-contrast typography */}
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'linear-gradient(90deg, rgba(9, 16, 21, 0.92) 0%, rgba(11, 19, 25, 0.72) 40%, rgba(11, 19, 25, 0.14) 72%, rgba(9, 16, 21, 0.35) 100%)',
            }}
          />

          {/* Main Asymmetric Title Lockup */}
          <div className="relative z-10 flex-1 flex items-center px-8 sm:px-14 lg:px-20">
            <div className="max-w-md flex flex-col items-start gap-7">
              <TitleEmblem />

              <div className="flex flex-col items-start gap-4 w-full">
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    data-start="true"
                    onClick={() => handleStart(selectedStartChapter)}
                    className="px-9 py-3 rounded-lg bg-[#E8985E] hover:bg-[#F2AC74] text-[#0B1318] font-semibold text-base tracking-[0.01em] transition-colors shadow-lg cursor-pointer whitespace-nowrap"
                  >
                    Play
                  </button>
                  <PWAInstallButton />
                </div>

                {/* Chapter selector strip (locked beyond highest reached) */}
                {hud.highestChapter > 0 && (
                  <div
                    className="flex items-center gap-1.5 pt-1"
                    role="group"
                    aria-label="Choose starting chapter"
                  >
                    {CHAPTERS.map((ch) => {
                      const locked = ch.index > hud.highestChapter;
                      const active = selectedStartChapter === ch.index;
                      return (
                        <button
                          key={ch.index}
                          type="button"
                          disabled={locked}
                          onClick={() => setSelectedStartChapter(ch.index)}
                          aria-label={`Chapter ${ch.roman}: ${ch.title}`}
                          className={`min-w-10 h-9 px-2.5 rounded-md text-xs font-mono transition-colors whitespace-nowrap ${
                            locked
                              ? 'bg-[#101A21]/40 text-[#A9B5B8]/35 cursor-not-allowed'
                              : active
                              ? 'bg-[#C9A46A]/25 text-[#F7D294] border border-[#C9A46A]/60 cursor-pointer'
                              : 'bg-[#101A21]/65 text-[#EFE6D5]/80 border border-[#C9A46A]/20 hover:border-[#C9A46A]/45 cursor-pointer'
                          }`}
                        >
                          {ch.roman}
                        </button>
                      );
                    })}
                  </div>
                )}

                {hud.bestScore > 0 && (
                  <div className="text-xs text-[#A9B5B8] tabular-nums">
                    Best score {hud.bestScore}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Single flat borderless control hint line in bottom safe margin */}
          <div className="relative z-10 px-8 sm:px-14 lg:px-20 pb-6 flex items-center justify-between gap-4">
            <p className="text-xs sm:text-sm text-[#EFE6D5]/75 tracking-[0.02em] hud-text-shadow">
              WASD / Drag Move · Loop to Weave · Hold Space Pause · Esc Menu
            </p>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                engineRef.current?.toggleMute();
              }}
              aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
              className="w-9 h-9 rounded-lg flex items-center justify-center bg-[#101C24]/80 border border-[#C9A46A]/30 text-[#EFE6D5] hover:border-[#C9A46A]/65 transition-colors cursor-pointer shrink-0"
            >
              <MuteIcon muted={hud.muted} />
            </button>
          </div>
        </div>
      )}

      {/* ACTIVE PLAYING HUD (low-occlusion perimeter clusters, pointer-events: none wrapper) */}
      {(hud.phase === 'playing' || hud.phase === 'paused') && (
        <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-4 sm:p-5">
          {/* Top Perimeter Row */}
          <div className="flex items-start justify-between gap-4">
            {/* Top-Left Cluster: Coherence Sockets + Score + Chapter */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-4">
                <div
                  className="flex items-center gap-1"
                  aria-label={`Coherence ${hud.coherence} of ${hud.maxCoherence}`}
                >
                  {Array.from({ length: hud.maxCoherence }).map((_, i) => {
                    const state =
                      i < hud.coherence
                        ? 'full'
                        : i === hud.coherence && hud.crackedFlash
                        ? 'cracked'
                        : 'empty';
                    return <CoherenceSocket key={i} state={state} />;
                  })}
                </div>

                <div className="flex items-baseline gap-2">
                  <span
                    data-testid="hud-score"
                    className="font-mono text-2xl sm:text-3xl font-medium leading-none text-[#EFE6D5] tabular-nums hud-text-shadow"
                  >
                    {hud.score}
                  </span>
                  <span className="text-[11px] uppercase tracking-[0.14em] text-[#A9B5B8] hud-text-shadow">
                    Score
                  </span>
                  <div
                    ref={comboBadgeRef}
                    style={{ opacity: 0 }}
                    className="font-mono text-sm text-[#F2C97D] tabular-nums transition-opacity duration-150 hud-text-shadow"
                  />
                </div>
              </div>

              {/* Compact chapter progress line */}
              <div className="flex items-center gap-3 text-xs text-[#EFE6D5]/82 hud-text-shadow">
                <span className="font-mono text-[#C9A46A] whitespace-nowrap">
                  Ch {hud.chapterRoman}
                </span>
                <div className="w-24 sm:w-28 h-1 rounded-full bg-[#EFE6D5]/15 overflow-hidden">
                  <div
                    className="h-full bg-[#7FA8A6] transition-transform duration-200 origin-left"
                    style={{ transform: `scaleX(${chapterProgressPct / 100})` }}
                  />
                </div>
                <span className="font-mono tabular-nums text-[#A9B5B8] whitespace-nowrap">
                  {hud.chapterNodes}/{hud.chapterGoal}
                </span>
              </div>
            </div>

            {/* Top-Right Utility Square Icon Buttons */}
            <div className="flex items-center gap-2 pointer-events-auto">
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  engineRef.current?.toggleMute();
                }}
                aria-label={hud.muted ? 'Unmute audio (M)' : 'Mute audio (M)'}
                title="Mute (M)"
                className="w-9 h-9 rounded-lg flex items-center justify-center bg-[#0F1B23]/88 border border-[#C9A46A]/30 text-[#EFE6D5] hover:border-[#C9A46A]/65 transition-colors cursor-pointer"
              >
                <MuteIcon muted={hud.muted} />
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  engineRef.current?.startNewGame(hud.chapterIndex, hud.endlessMode);
                }}
                aria-label="Restart chapter (R)"
                title="Restart (R)"
                className="w-9 h-9 rounded-lg flex items-center justify-center bg-[#0F1B23]/88 border border-[#C9A46A]/30 text-[#EFE6D5] hover:border-[#C9A46A]/65 transition-colors cursor-pointer"
              >
                <RestartIcon />
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  engineRef.current?.togglePause();
                }}
                aria-label="Pause game (P)"
                title="Pause (P / Esc)"
                className="w-9 h-9 rounded-lg flex items-center justify-center bg-[#0F1B23]/88 border border-[#C9A46A]/30 text-[#EFE6D5] hover:border-[#C9A46A]/65 transition-colors cursor-pointer"
              >
                <PauseIcon />
              </button>
            </div>
          </div>

          {/* Ephemeral chapter banner near top center (auto fades, zero center occlusion) */}
          {hud.phase === 'playing' && (
            <div
              key={hud.bannerTick}
              className="animate-chapter-banner fixed top-16 left-1/2 pointer-events-none flex flex-col items-center text-center max-w-md px-4"
            >
              <span className="font-display text-xl sm:text-2xl text-[#EFE6D5] hud-text-shadow">
                {hud.chapterRoman}. {hud.chapterTitle}
              </span>
              <span className="text-xs text-[#A9B5B8] mt-0.5 hud-text-shadow">
                {hud.chapterSubtitle}
              </span>
            </div>
          )}

          {/* Bottom Perimeter Row: Breath / Pause gauge & touch hold affordance */}
          <div className="flex items-end justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-28 sm:w-36 h-1.5 rounded-full bg-[#EFE6D5]/15 overflow-hidden">
                <div
                  ref={breathFillRef}
                  className="h-full origin-left bg-[#E8985E]"
                  style={{ transform: 'scaleX(1)' }}
                />
              </div>
              <span
                ref={breathLabelRef}
                className="text-[11px] uppercase tracking-[0.14em] text-[#EFE6D5]/80 hud-text-shadow whitespace-nowrap"
              >
                Pause
              </span>
              {hud.friendActive && (
                <span className="text-[11px] text-[#EFE6D5]/65 hud-text-shadow whitespace-nowrap">
                  · Friend nearby
                </span>
              )}
            </div>

            {/* Interactive touch/mouse Hold Pause Sanctuary trigger */}
            <button
              type="button"
              tabIndex={-1}
              onPointerDown={(e) => {
                e.currentTarget.blur();
                engineRef.current?.setSanctuaryButtonHeld(true);
              }}
              onPointerUp={() => engineRef.current?.setSanctuaryButtonHeld(false)}
              onPointerLeave={() => engineRef.current?.setSanctuaryButtonHeld(false)}
              onPointerCancel={() => engineRef.current?.setSanctuaryButtonHeld(false)}
              aria-label="Hold to pause time inside sanctuary"
              className={`pointer-events-auto h-10 px-3.5 rounded-lg flex items-center gap-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap border ${
                hud.isPausedByHold
                  ? 'bg-[#7FA8A6]/28 border-[#96CCC9] text-[#E3F0EF]'
                  : 'bg-[#0F1B23]/86 border-[#C9A46A]/30 text-[#EFE6D5] hover:border-[#C9A46A]/65'
              }`}
            >
              <SanctuaryIcon />
              <span>Hold Space</span>
            </button>
          </div>
        </div>
      )}

      {/* PAUSE MODAL */}
      {hud.phase === 'paused' && (
        <PauseModal
          chapterRoman={hud.chapterRoman}
          chapterTitle={hud.chapterTitle}
          score={hud.score}
          loopsClosed={hud.loopsClosed}
          onResume={() => engineRef.current?.togglePause()}
          onRestart={() => engineRef.current?.startNewGame(hud.chapterIndex, hud.endlessMode)}
          onTitle={() => engineRef.current?.returnToTitle()}
        />
      )}

      {/* VICTORY / GAME OVER MODAL */}
      {(hud.phase === 'victory' || hud.phase === 'gameover') && runStats && (
        <OutcomeModal
          stats={runStats}
          onPlayAgain={() => {
            setRunStats(null);
            engineRef.current?.startNewGame(0, false);
          }}
          onContinueEndless={() => {
            setRunStats(null);
            engineRef.current?.continueEndless();
          }}
          onDownloadTapestry={() => engineRef.current?.exportTapestryPng()}
          onTitle={() => {
            setRunStats(null);
            engineRef.current?.returnToTitle();
          }}
        />
      )}
      {/* Subtle offline connectivity notice */}
      <OfflineIndicator />
    </main>
  );
}
