import {useState} from 'react';
import {usePWAInstall} from '../hooks/usePWAInstall';

export function PWAInstallButton({
  className = '',
}: {
  className?: string;
}) {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  // Hide once already running as an installed home-screen app
  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#101C24]/80 hover:bg-[#172731] text-[#EFE6D5] border border-[#C9A46A]/35 hover:border-[#C9A46A]/65 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${className}`}
      >
        <svg
          viewBox="0 0 24 24"
          className="w-4 h-4 shrink-0"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 3v12" />
          <path d="M7 10l5 5 5-5" />
          <path d="M5 19h14" />
        </svg>
        <span>Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#101C24]/80 hover:bg-[#172731] text-[#EFE6D5] border border-[#C9A46A]/35 hover:border-[#C9A46A]/65 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${className}`}
        >
          <svg
            viewBox="0 0 24 24"
            className="w-4 h-4 shrink-0"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 3v12" />
            <path d="M7 10l5 5 5-5" />
            <path d="M5 19h14" />
          </svg>
          <span>Add to Home</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#070D12]/80"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
          >
            <div className="animate-modal-in w-full max-w-sm bg-[#101C24] border border-[#C9A46A]/40 rounded-xl p-6 shadow-2xl">
              <h2
                id="ios-install-title"
                className="font-display text-2xl text-[#EFE6D5]"
              >
                Add to Home Screen
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[#A9B5B8]">
                1. Tap the <strong className="text-[#EFE6D5]">Share</strong> button in Safari&apos;s toolbar.
                <br />
                2. Scroll down and tap{' '}
                <strong className="text-[#EFE6D5]">Add to Home Screen</strong>.
                <br />
                3. Tap <strong className="text-[#EFE6D5]">Add</strong> to launch Shape of Warm offline.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full py-2.5 px-4 rounded-lg bg-[#E8985E] hover:bg-[#F2AC74] text-[#0B1318] font-semibold text-sm transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
