const R = 52;
const C = 2 * Math.PI * R;

export function CountdownRing({
  remainingMs,
  durationMs,
  size = 132,
  children,
}: {
  remainingMs: number | null;
  durationMs: number;
  size?: number;
  children?: React.ReactNode;
}) {
  const frac = remainingMs == null || !durationMs ? 0 : Math.min(1, remainingMs / durationMs);
  const color = frac > 0.5 ? "var(--color-leaf)" : frac > 0.25 ? "var(--color-sun)" : "var(--color-berry)";
  const urgent = remainingMs != null && remainingMs > 0 && remainingMs < 3000;
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
        <circle cx="60" cy="60" r={R} fill="rgba(0,0,0,0.25)" stroke="rgba(255,255,255,0.1)" strokeWidth="10" />
        <circle
          cx="60"
          cy="60"
          r={R}
          fill="none"
          stroke={color}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={C}
          strokeDashoffset={C * (1 - frac)}
          style={{ transition: "stroke 0.3s" }}
        />
      </svg>
      <div className={`absolute inset-0 flex flex-col items-center justify-center ${urgent ? "animate-pulse" : ""}`}>
        {children ?? (
          <span className="font-display text-4xl font-bold tabular-nums">
            {remainingMs == null ? "–" : Math.ceil(remainingMs / 1000)}
          </span>
        )}
      </div>
    </div>
  );
}
