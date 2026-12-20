export function Hearts({ lives, max, breaking }: { lives: number; max: number; breaking?: boolean }) {
  return (
    <span className="inline-flex gap-0.5 text-sm leading-none" aria-label={`${lives} of ${max} lives`}>
      {Array.from({ length: max }, (_, i) => {
        const full = i < lives;
        const justLost = breaking && i === lives;
        return (
          <span key={i} className="relative inline-block w-4 text-center">
            <span className={full ? "" : "opacity-25 grayscale"}>{full ? "❤️" : "🖤"}</span>
            {justLost && <span className="absolute inset-0 animate-heartbreak">💔</span>}
          </span>
        );
      })}
    </span>
  );
}
