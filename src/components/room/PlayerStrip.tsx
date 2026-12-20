import type { PublicPlayer } from "@/shared/protocol";
import { Hearts } from "../Hearts";

export function PlayerStrip({
  players,
  me,
  activeId,
  maxLives,
  breakingId,
}: {
  players: PublicPlayer[];
  me: string;
  activeId: string | null;
  maxLives: number;
  breakingId: string | null;
}) {
  return (
    <ul className={`grid gap-2 ${players.length > 4 ? "grid-cols-4" : players.length > 2 ? "grid-cols-3" : "grid-cols-2"}`}>
      {players.map((p) => {
        const active = p.id === activeId;
        return (
          <li
            key={p.id}
            className={`relative flex flex-col items-center gap-1 rounded-2xl px-1.5 py-2 text-center transition-all duration-300 ${
              active ? "scale-105 bg-sun/20 ring-2 ring-sun" : "bg-white/5 ring-1 ring-white/10"
            } ${p.eliminated ? "animate-faint" : ""}`}
          >
            {active && <span className="absolute -top-2 rounded-full bg-sun px-1.5 text-[10px] font-black text-ink">▼</span>}
            <span className={`w-full truncate text-sm font-bold ${p.id === me ? "text-sun" : ""}`}>
              {p.bot && <span title={`${p.bot} bot`}>🤖 </span>}
              {p.nickname}
              {!p.connected && !p.eliminated && <span title="Disconnected"> 📵</span>}
            </span>
            {p.eliminated ? (
              <span className="text-xs font-semibold text-cream/60">fainted</span>
            ) : (
              <Hearts lives={p.lives} max={maxLives} breaking={breakingId === p.id} />
            )}
            <span className="text-[11px] font-semibold tabular-nums text-cream/60">{p.points} pts</span>
          </li>
        );
      })}
    </ul>
  );
}
