import type { PublicPlayer, WallEntry } from "@/shared/protocol";
import { Sprite } from "../Sprite";
import { TIER_STYLE } from "../ui";

export function AnswerWall({ wall, players }: { wall: WallEntry[]; players: PublicPlayer[] }) {
  if (!wall.length) {
    return <p className="py-6 text-center text-sm text-cream/40">Claimed answers show up here.</p>;
  }
  const nick = (id: string) => players.find((p) => p.id === id)?.nickname ?? "?";
  return (
    <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
      {[...wall].reverse().map((e) => {
        const tier = TIER_STYLE[e.tier];
        return (
          <li
            key={e.seq}
            className={`flex animate-pop flex-col items-center gap-0.5 rounded-2xl bg-white/[0.06] px-1 pb-2 pt-1 text-center ring-2 ${tier.ring}`}
          >
            <div className="flex h-16 items-center justify-center animate-wobble">
              <Sprite src={e.sprite} name={e.name} domain={e.domain} size={64} />
            </div>
            <span className="line-clamp-2 text-xs font-bold leading-tight">{e.name}</span>
            <span className={`rounded-full px-1.5 text-[10px] font-black ${tier.badge}`}>+{e.points}</span>
            <span className="w-full truncate text-[10px] text-cream/50">{nick(e.playerId)}</span>
          </li>
        );
      })}
    </ul>
  );
}
