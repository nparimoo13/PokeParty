import type { PublicPlayer, WallEntry } from "@/shared/protocol";
import { Sprite } from "../Sprite";
import { TIER_STYLE } from "../ui";

/** Claimed answers as a horizontal strip, newest first. Sized to sit in the game's bottom dock. */
export function AnswerWall({ wall, players }: { wall: WallEntry[]; players: PublicPlayer[] }) {
  if (!wall.length) {
    return <p className="text-center text-xs text-cream/55 [text-shadow:0_1px_3px_#000]">Claimed answers show up here.</p>;
  }
  const nick = (id: string) => players.find((p) => p.id === id)?.nickname ?? "?";
  return (
    <ul className="flex w-full gap-2 overflow-x-auto pb-1 [scrollbar-width:thin]">
      {[...wall].reverse().map((e) => {
        const tier = TIER_STYLE[e.tier];
        return (
          <li
            key={e.seq}
            className={`flex w-[4.75rem] shrink-0 animate-pop flex-col items-center gap-px rounded-xl bg-black/50 px-1 pb-1 pt-0.5 text-center ring-2 backdrop-blur-sm ${tier.ring}`}
          >
            <div className="flex h-11 items-center justify-center">
              <Sprite src={e.sprite} name={e.name} domain={e.domain} size={44} />
            </div>
            <span className="w-full truncate text-[11px] font-bold leading-tight">{e.name}</span>
            <span className={`rounded-full px-1.5 text-[10px] font-black leading-snug ${tier.badge}`}>+{e.points}</span>
            <span className="w-full truncate text-[9px] leading-tight text-cream/55">{nick(e.playerId)}</span>
          </li>
        );
      })}
    </ul>
  );
}