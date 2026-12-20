export function Hearts({
  lives,
  max,
  breaking,
  compact,
}: {
  lives: number;
  max: number;
  breaking?: boolean;
  compact?: boolean;
}) {
  return (
    <span
      className={`inline-flex leading-none ${compact ? "gap-px text-[10px]" : "gap-0.5 text-sm"}`}
      aria-label={`${lives} of ${max} lives`}
    >
      {Array.from({ length: max }, (_, i) => {
        const full = i < lives;
        const justLost = breaking && i === lives;
        return (
          <span key={i} className={`relative inline-block text-center ${compact ? "w-3" : "w-4"}`}>
            <span className={full ? "" : "opacity-25 grayscale"}>{full ? "❤️" : "🖤"}</span>
            {justLost && <span className="absolute inset-0 animate-heartbreak">💔</span>}
          </span>
        );
      })}
    </span>
  );
}
