export function TitleEmblem() {
  return (
    <div className="flex flex-col items-start gap-5">
      <svg
        viewBox="0 0 88 88"
        className="w-16 h-16 shrink-0"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id="coreGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#F7D294" stopOpacity="0.9" />
            <stop offset="65%" stopColor="#E8985E" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#E8985E" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="44" cy="44" r="40" fill="url(#coreGlow)" />
        <circle
          cx="44"
          cy="44"
          r="34"
          fill="none"
          stroke="#C9A46A"
          strokeOpacity="0.55"
          strokeWidth="1.25"
        />
        <circle
          cx="44"
          cy="44"
          r="25"
          fill="none"
          stroke="#7FA8A6"
          strokeOpacity="0.65"
          strokeWidth="1.15"
          strokeDasharray="4 4"
        />
        {/* Closed spiral loop woven through diamond compass */}
        <path
          d="M44 10 L72 44 L44 78 L16 44 Z"
          fill="none"
          stroke="#EFE6D5"
          strokeOpacity="0.4"
          strokeWidth="1.1"
        />
        <path
          d="M44 44 m-2 0 a2 2 0 1 0 4 0 a5 5 0 1 0 -10 0 a9 9 0 1 0 18 0 a14 14 0 1 0 -28 0 a20 20 0 0 0 20 20"
          fill="none"
          stroke="#F4C77B"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <circle cx="44" cy="44" r="4.2" fill="#FFF2DA" />
      </svg>

      <h1
        className="font-display text-[clamp(2.8rem,5.6vw,4.6rem)] font-semibold leading-[0.98] tracking-[-0.02em] text-[#EFE6D5] hud-text-shadow"
        style={{ textWrap: 'balance' }}
      >
        Shape of Warm
      </h1>
    </div>
  );
}
