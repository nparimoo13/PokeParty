export function Hearts({
  lives,
  max,
  breaking,
  compact,
}: {
  lives: number;
  /** The starting number of lives. Hearts above it come from Jirachi's blessings. */
  max: number;
  breaking?: boolean;
  compact?: boolean;
}) {
  return (
    <span
      className={`inline-flex leading-none ${compact ? "gap-px" : "gap-0.5 text-sm"}`}
      aria-label={lives > max ? `${lives} lives (${lives - max} from Jirachi)` : `${lives} of ${max} lives`}
    >
      {Array.from({ length: Math.max(max, lives) }, (_, i) => {
        const full = i < lives;
        const bonus = i >= max;
        const justLost = breaking && i === lives;
        return (
          <span key={i} className={`relative inline-block text-center ${compact ? "w-[1.2em]" : "w-4"}`}>
            <span className={`${full ? "" : "opacity-25 grayscale"} ${bonus ? "drop-shadow-[0_0_4px_#fde047]" : ""}`}>
              {full ? "❤️" : "🖤"}
            </span>
            {justLost && <span className="absolute inset-0 animate-heartbreak">💔</span>}
          </span>
        );
      })}
    </span>
  );
}
