export function CoherenceSocket({
  state,
}: {
  state: 'full' | 'cracked' | 'empty';
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="w-6 h-6 shrink-0"
      aria-hidden="true"
    >
      {/* Dark outer silhouette */}
      <path
        d="M12 2.5 L20.5 12 L12 21.5 L3.5 12 Z"
        fill="#0B1318"
        stroke="#080D11"
        strokeWidth="2"
      />
      {/* Rim */}
      <path
        d="M12 3.4 L19.6 12 L12 20.6 L4.4 12 Z"
        fill={state === 'empty' ? 'rgba(20, 32, 41, 0.7)' : 'rgba(232, 152, 94, 0.16)'}
        stroke={
          state === 'full'
            ? '#F2C97D'
            : state === 'cracked'
            ? '#C46875'
            : 'rgba(169, 181, 184, 0.42)'
        }
        strokeWidth="1.35"
      />
      {state === 'full' && (
        <>
          <circle cx="12" cy="12" r="4.4" fill="#F4B878" />
          <circle cx="11.2" cy="10.8" r="1.4" fill="#FFF4DE" />
        </>
      )}
      {state === 'cracked' && (
        <path
          d="M12 6.5 L10 11 L13.8 12.5 L11.5 17.5"
          fill="none"
          stroke="#E07C8B"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      )}
      {state === 'empty' && (
        <circle cx="12" cy="12" r="2.2" fill="rgba(169, 181, 184, 0.28)" />
      )}
    </svg>
  );
}

export function MuteIcon({ muted }: { muted: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M11 5L6 9H3v6h3l5 4V5z" />
      {muted ? (
        <>
          <path d="M16 9l5 6" />
          <path d="M21 9l-5 6" />
        </>
      ) : (
        <>
          <path d="M15.5 8.5a5 5 0 0 1 0 7" />
          <path d="M18.5 5.5a9 9 0 0 1 0 13" />
        </>
      )}
    </svg>
  );
}

export function PauseIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <line x1="8" y1="6" x2="8" y2="18" />
      <line x1="16" y1="6" x2="16" y2="18" />
    </svg>
  );
}

export function RestartIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5" />
    </svg>
  );
}

export function SanctuaryIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
      <circle cx="12" cy="12" r="8" strokeDasharray="3 3" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}
