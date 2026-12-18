export default function Logo({ variant = 'hero', className = '' }: { variant?: string; className?: string }) {
  const ring = `ov-${variant}-ring`;
  const iris = `ov-${variant}-iris`;
  const glow = `ov-${variant}-glow`;
  const thick = variant === 'sidebar';
  return (
    <div className={`logo ${className}`} aria-hidden="true">
      <svg viewBox="0 0 200 200">
        <defs>
          <linearGradient id={ring} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#f5f3ff" />
            <stop offset=".45" stopColor="#a855f7" />
            <stop offset="1" stopColor="#4c1d95" />
          </linearGradient>
          <radialGradient id={iris} cx=".5" cy=".5" r="54%">
            <stop offset="0" stopColor="#f3e8ff" />
            <stop offset=".42" stopColor="#a855f7" />
            <stop offset=".82" stopColor="#4c1d95" />
            <stop offset="1" stopColor="#1e0b4b" />
          </radialGradient>
          {!thick && (
            <filter id={glow} x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="3.2" result="b" />
              <feMerge>
                <feMergeNode in="b" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          )}
        </defs>
        <circle cx="100" cy="100" r="94" fill="none" stroke="rgba(139,92,246,.16)" strokeWidth="1" />
        <circle className="ring ring-a" cx="100" cy="100" r="86" fill="none" stroke={`url(#${ring})`} strokeWidth={thick ? 6 : 2} strokeDasharray="176 52 34 52" strokeLinecap="round" filter={thick ? undefined : `url(#${glow})`} />
        <circle className="ring ring-b" cx="100" cy="100" r="72" fill="none" stroke="rgba(196,181,253,.5)" strokeWidth="1.1" strokeDasharray="3 11" />
        <circle className="ring ring-c" cx="100" cy="100" r="60" fill="none" stroke="rgba(139,92,246,.4)" strokeWidth="1" strokeDasharray="48 18" />
        <polygon points="100,20 169,60 169,140 100,180 31,140 31,60" fill="none" stroke="rgba(167,139,250,.35)" strokeWidth="1.4" />
        <g className="eye">
          <path d="M50 100 Q100 52 150 100 Q100 148 50 100 Z" fill="rgba(7,9,26,.9)" stroke={`url(#${ring})`} strokeWidth={thick ? 7 : 2.6} filter={thick ? undefined : `url(#${glow})`} />
          <circle cx="100" cy="100" r="19" fill={`url(#${iris})`} stroke="#d8b4fe" strokeWidth="1.3" />
          <circle cx="100" cy="100" r="7.5" fill="#05070f" />
          <circle cx="93.5" cy="93.5" r="3.4" fill="#f5f3ff" opacity=".92" />
          <g className="sweep">
            <line x1="100" y1="100" x2="100" y2="50" stroke="#f0e7ff" strokeWidth="2.6" strokeLinecap="round" />
          </g>
        </g>
      </svg>
    </div>
  );
}
