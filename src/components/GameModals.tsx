import type { RunStats } from '../game/types';
import { PWAInstallButton } from './PWAInstallButton';

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function PauseModal({
  chapterRoman,
  chapterTitle,
  score,
  loopsClosed,
  onResume,
  onRestart,
  onTitle,
}: {
  chapterRoman: string;
  chapterTitle: string;
  score: number;
  loopsClosed: number;
  onResume: () => void;
  onRestart: () => void;
  onTitle: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#070D12]/72"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pause-modal-title"
    >
      <div className="animate-modal-in w-full max-w-sm bg-[#101C24] border border-[#C9A46A]/35 rounded-xl p-7 shadow-2xl">
        <div className="flex flex-col items-center text-center gap-1.5 mb-6">
          <span className="text-xs tracking-[0.14em] uppercase text-[#C9A46A]">
            Chapter {chapterRoman} · {chapterTitle}
          </span>
          <h2 id="pause-modal-title" className="font-display text-3xl text-[#EFE6D5]">
            Paused
          </h2>
        </div>

        <div className="grid grid-cols-2 gap-3 mb-7">
          <div className="bg-[#0B141A] rounded-lg px-4 py-3 text-center">
            <div className="text-[11px] uppercase tracking-[0.12em] text-[#A9B5B8]">
              Score
            </div>
            <div className="font-mono text-2xl text-[#EFE6D5] tabular-nums mt-0.5">
              {score}
            </div>
          </div>
          <div className="bg-[#0B141A] rounded-lg px-4 py-3 text-center">
            <div className="text-[11px] uppercase tracking-[0.12em] text-[#A9B5B8]">
              Loops
            </div>
            <div className="font-mono text-2xl text-[#7FA8A6] tabular-nums mt-0.5">
              {loopsClosed}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="w-full py-2.5 px-5 rounded-lg bg-[#E8985E] hover:bg-[#F2AC74] text-[#0B1318] font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
          >
            Resume
          </button>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onRestart}
              className="py-2.5 px-4 rounded-lg bg-[#172731] hover:bg-[#1E323F] text-[#EFE6D5] border border-[#C9A46A]/25 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
            >
              Restart
            </button>
            <button
              type="button"
              onClick={onTitle}
              className="py-2.5 px-4 rounded-lg bg-[#172731] hover:bg-[#1E323F] text-[#EFE6D5] border border-[#C9A46A]/25 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
            >
              Title
            </button>
          </div>
          <PWAInstallButton className="w-full" />
        </div>
      </div>
    </div>
  );
}

export function OutcomeModal({
  stats,
  onPlayAgain,
  onContinueEndless,
  onDownloadTapestry,
  onTitle,
}: {
  stats: RunStats;
  onPlayAgain: () => void;
  onContinueEndless: () => void;
  onDownloadTapestry: () => void;
  onTitle: () => void;
}) {
  const isVictory = stats.outcome === 'victory';

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#070D12]/78"
      role="dialog"
      aria-modal="true"
      aria-labelledby="outcome-modal-title"
    >
      <div className="animate-modal-in w-full max-w-md bg-[#101C24] border border-[#C9A46A]/40 rounded-xl p-7 shadow-2xl">
        <div className="flex flex-col items-center text-center gap-1.5 mb-6">
          <span className="text-xs tracking-[0.14em] uppercase text-[#C9A46A]">
            {isVictory
              ? 'All Five Chapters Complete'
              : `Chapter ${stats.chapterRoman} · ${stats.chapterTitle}`}
          </span>
          <h2 id="outcome-modal-title" className="font-display text-4xl text-[#EFE6D5]">
            {isVictory ? 'Final Chord' : 'Thread Unraveled'}
          </h2>
          {stats.isNewBest && (
            <span className="text-xs text-[#F2C97D] mt-1">New best score</span>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2.5 mb-6">
          <div className="bg-[#0B141A] rounded-lg px-3 py-3 text-center">
            <div className="text-[11px] uppercase tracking-[0.1em] text-[#A9B5B8]">
              Score
            </div>
            <div className="font-mono text-2xl text-[#F2C97D] tabular-nums mt-0.5">
              {stats.score}
            </div>
            <div className="text-[11px] text-[#A9B5B8] tabular-nums">
              Best {stats.bestScore}
            </div>
          </div>

          <div className="bg-[#0B141A] rounded-lg px-3 py-3 text-center">
            <div className="text-[11px] uppercase tracking-[0.1em] text-[#A9B5B8]">
              Loops
            </div>
            <div className="font-mono text-2xl text-[#7FA8A6] tabular-nums mt-0.5">
              {stats.loopsClosed}
            </div>
            <div className="text-[11px] text-[#A9B5B8] tabular-nums">
              {stats.totalNodes} seeds
            </div>
          </div>

          <div className="bg-[#0B141A] rounded-lg px-3 py-3 text-center">
            <div className="text-[11px] uppercase tracking-[0.1em] text-[#A9B5B8]">
              {isVictory ? 'Time' : 'Combo'}
            </div>
            <div className="font-mono text-2xl text-[#EFE6D5] tabular-nums mt-0.5">
              {isVictory ? formatTime(stats.elapsedSeconds) : `${stats.maxCombo}x`}
            </div>
            <div className="text-[11px] text-[#A9B5B8] tabular-nums">
              {stats.keyLocksMatched} pairs
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          {isVictory ? (
            <>
              <button
                type="button"
                data-start="true"
                onClick={onContinueEndless}
                className="w-full py-2.5 px-5 rounded-lg bg-[#E8985E] hover:bg-[#F2AC74] text-[#0B1318] font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                Endless Loom
              </button>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={onDownloadTapestry}
                  className="py-2.5 px-4 rounded-lg bg-[#172731] hover:bg-[#1E323F] text-[#EFE6D5] border border-[#C9A46A]/25 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
                >
                  Save Tapestry
                </button>
                <button
                  type="button"
                  onClick={onPlayAgain}
                  className="py-2.5 px-4 rounded-lg bg-[#172731] hover:bg-[#1E323F] text-[#EFE6D5] border border-[#C9A46A]/25 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
                >
                  Play Again
                </button>
              </div>
            </>
          ) : (
            <>
              <button
                type="button"
                data-start="true"
                onClick={onPlayAgain}
                className="w-full py-2.5 px-5 rounded-lg bg-[#E8985E] hover:bg-[#F2AC74] text-[#0B1318] font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                Try Again
              </button>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={onDownloadTapestry}
                  className="py-2.5 px-4 rounded-lg bg-[#172731] hover:bg-[#1E323F] text-[#EFE6D5] border border-[#C9A46A]/25 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
                >
                  Save Tapestry
                </button>
                <button
                  type="button"
                  onClick={onTitle}
                  className="py-2.5 px-4 rounded-lg bg-[#172731] hover:bg-[#1E323F] text-[#EFE6D5] border border-[#C9A46A]/25 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
                >
                  Title
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
