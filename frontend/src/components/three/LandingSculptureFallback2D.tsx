export function LandingSculptureFallback2D() {
  return (
    <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-ed-obsidian">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute h-64 w-64 rounded-full bg-ed-burgundy/25 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute translate-x-10 -translate-y-6 h-40 w-40 rounded-full bg-ed-orange/15 blur-2xl"
      />

      <svg
        viewBox="0 0 420 320"
        role="img"
        aria-label="Abstract kinetic chrome and burgundy glass sculpture illustration"
        className="h-full max-h-[300px] w-full max-w-[400px]"
      >
        <defs>
          <radialGradient id="sculptCore" cx="46%" cy="42%" r="55%">
            <stop offset="0%" stopColor="#F6F3EC" stopOpacity="0.95" />
            <stop offset="32%" stopColor="#CBD0D8" stopOpacity="0.72" />
            <stop offset="68%" stopColor="#6B1D2F" stopOpacity="0.88" />
            <stop offset="100%" stopColor="#17171D" stopOpacity="0.96" />
          </radialGradient>
          <linearGradient id="ribbonSilver" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#F6F3EC" stopOpacity="0.85" />
            <stop offset="48%" stopColor="#8E94A0" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#CBD0D8" stopOpacity="0.9" />
          </linearGradient>
          <linearGradient id="ribbonBurgundy" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#EA9465" stopOpacity="0.9" />
            <stop offset="50%" stopColor="#912A42" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#4B1120" stopOpacity="0.7" />
          </linearGradient>
        </defs>

        {/* Precision Outer Hairline Orbits */}
        <ellipse
          cx="210"
          cy="160"
          rx="156"
          ry="58"
          transform="rotate(-24 210 160)"
          fill="none"
          stroke="url(#ribbonSilver)"
          strokeWidth="1.25"
          strokeOpacity="0.6"
        />
        <ellipse
          cx="210"
          cy="160"
          rx="142"
          ry="48"
          transform="rotate(32 210 160)"
          fill="none"
          stroke="url(#ribbonBurgundy)"
          strokeWidth="1.4"
          strokeOpacity="0.75"
        />

        {/* Interlocking Sculptural Ribbon Curves */}
        <path
          d="M 88,164 C 88,82 210,56 266,118 C 322,180 326,246 232,250 C 146,254 96,214 148,144 C 192,84 294,90 326,162"
          fill="none"
          stroke="url(#ribbonSilver)"
          strokeWidth="10"
          strokeLinecap="round"
          strokeOpacity="0.42"
        />
        <path
          d="M 326,154 C 314,82 218,62 162,126 C 106,190 124,252 210,248 C 288,244 316,194 256,128 C 204,70 110,96 90,162"
          fill="none"
          stroke="url(#ribbonBurgundy)"
          strokeWidth="5.5"
          strokeLinecap="round"
          strokeOpacity="0.82"
        />

        {/* Liquid Mirror Core */}
        <circle cx="210" cy="160" r="34" fill="url(#sculptCore)" />
        <ellipse cx="199" cy="147" rx="11" ry="6" fill="#FCFBF8" fillOpacity="0.48" />
      </svg>
    </div>
  )
}
