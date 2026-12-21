import type { PublicPlayer, WallEntry } from "@/shared/protocol";
import { Sprite } from "../Sprite";
import { TIER_STYLE } from "../ui";

/** How long the newest claim holds center-stage before it lands on the wall. */
export const CLAIM_STAGE_MS = 800;

/** Claimed answers as a horizontal strip, newest first. Sits above the input so you can read it mid-turn. */
export function AnswerWall({
  wall,
  players,
  me,
  stagingSeq = null,
}: {
  wall: WallEntry[];
  players: PublicPlayer[];
  me: string;
  /** Hide this claim while it is still popping center-stage. */
  stagingSeq?: number | null;
}) {
  const visible = wall.filter((e) => e.seq !== stagingSeq);
  if (!visible.length) {
    return <p className="text-center text-xs text-cream/55 [text-shadow:0_1px_3px_#000]">Claimed answers show up here.</p>;
  }
  const nick = (id: string) => players.find((p) => p.id === id)?.nickname ?? "?";
  return (
    <ul className="flex w-full gap-2 overflow-x-auto pb-1 [scrollbar-width:thin]">
      {[...visible].reverse().map((e) => {
        const mine = e.playerId === me;
        const tier = TIER_STYLE[e.tier];
        return (
          <li
            key={e.seq}
            className={`flex w-[5.25rem] shrink-0 animate-pop flex-col items-center gap-px rounded-xl px-1 pb-1 pt-0.5 text-center ring-2 backdrop-blur-sm ${
              mine ? "bg-sun/25 ring-sun shadow-[0_0_14px_rgba(255,203,61,0.4)]" : `bg-black/50 ${tier.ring}`
            }`}
          >
            <div className="flex h-12 items-center justify-center">
              <Sprite src={e.sprite} name={e.name} domain={e.domain} size={48} />
            </div>
            <span className={`w-full truncate text-[11px] font-bold leading-tight ${mine ? "text-sun" : "text-cream"}`}>{e.name}</span>
            <span className={`rounded-full px-1.5 text-[10px] font-black leading-snug ${tier.badge}`}>+{e.points}</span>
            <span className={`w-full truncate text-[9px] leading-tight ${mine ? "text-sun/80" : "text-cream/55"}`}>
              {mine ? "You" : nick(e.playerId)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** Big claim card in the middle of the arena: sprite, points, name — then it settles on the wall. */
export function ClaimSpotlight({
  entry,
  mine,
  nickname,
}: {
  entry: WallEntry;
  mine: boolean;
  nickname: string;
}) {
  const tier = TIER_STYLE[entry.tier];
  return (
    <div
      className={`pointer-events-none fixed left-1/2 top-[46%] z-40 flex w-44 -translate-x-1/2 -translate-y-1/2 animate-claim-stage flex-col items-center gap-1 rounded-2xl px-3 py-3 text-center shadow-[0_16px_48px_rgba(0,0,0,0.55)] ring-2 backdrop-blur-md ${
        mine ? "bg-sun/30 ring-sun" : `bg-night/90 ${tier.ring}`
      }`}
    >
      <Sprite src={entry.sprite} name={entry.name} domain={entry.domain} size={96} />
      <p className={`font-display text-xl font-semibold leading-tight ${mine ? "text-sun" : "text-cream"}`}>{entry.name}</p>
      <p className={`rounded-full px-2 py-0.5 text-sm font-black ${tier.badge}`}>+{entry.points}</p>
      <p className={`text-xs font-semibold ${mine ? "text-sun/80" : "text-cream/60"}`}>{mine ? "You" : nickname}</p>
    </div>
  );
}
