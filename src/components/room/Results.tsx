"use client";

import { useEffect } from "react";
import { sfx } from "@/lib/sound";
import type { TimedState, useRoom } from "@/lib/useRoom";
import { MuteToggle } from "../MuteToggle";
import { Sprite } from "../Sprite";
import { Ball, TIER_STYLE, btn, card } from "../ui";

type Actions = ReturnType<typeof useRoom>["actions"];

const MEDAL = ["🥇", "🥈", "🥉"];

export function Results({ state, me, actions, onLeave }: { state: TimedState; me: string; actions: Actions; onLeave: () => void }) {
  const results = state.results!;
  const isHost = state.hostId === me;
  const winner = results.standings.find((s) => s.playerId === results.winnerId);

  useEffect(() => {
    if (results.winnerId === me) sfx.win();
  }, [results.winnerId, me]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <button type="button" className={btn.ghost} onClick={onLeave}>
          ← Leave
        </button>
        <MuteToggle />
      </div>

      <section className={`${card} flex animate-pop flex-col items-center gap-2 p-6 text-center`}>
        <span className="animate-float text-6xl">🏆</span>
        <p className="text-xs font-bold uppercase tracking-widest text-cream/60">Last trainer standing</p>
        <h1 className="font-display text-4xl font-bold text-sun">
          {winner ? (winner.playerId === me ? "You win!" : winner.nickname) : "No winner"}
        </h1>
        {winner && <p className="text-cream/70">{winner.points} rarity points</p>}
      </section>

      {results.bestAnswer && (
        <section className={`${card} flex items-center gap-4 p-4`}>
          <div className="flex h-20 w-20 shrink-0 items-center justify-center animate-wobble">
            <Sprite src={results.bestAnswer.sprite} name={results.bestAnswer.name} domain={results.bestAnswer.domain} size={80} />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-wider text-cream/60">Rarest answer</p>
            <p className="truncate font-display text-2xl font-semibold">{results.bestAnswer.name}</p>
            <p className="text-sm text-cream/70">
              <span className={`mr-1 rounded-full px-1.5 text-xs font-black ${TIER_STYLE[results.bestAnswer.tier].badge}`}>
                +{results.bestAnswer.points}
              </span>
              by {results.bestAnswer.nickname}
            </p>
          </div>
        </section>
      )}

      <section className={`${card} p-4`}>
        <h2 className="mb-2 text-sm font-bold uppercase tracking-wider text-cream/60">Standings</h2>
        <ol className="flex flex-col gap-2">
          {results.standings.map((s, i) => (
            <li
              key={s.playerId}
              className={`flex animate-rise items-center gap-3 rounded-2xl px-3 py-2.5 ${s.playerId === me ? "bg-sun/15 ring-1 ring-sun/40" : "bg-white/5"}`}
              style={{ animationDelay: `${i * 80}ms` }}
            >
              <span className="w-7 text-center font-display text-xl">{MEDAL[i] ?? s.place}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold">{s.nickname}</p>
                <p className="truncate text-xs text-cream/60">
                  {s.answers} answers{s.best ? ` · best: ${s.best.name}` : ""}
                </p>
              </div>
              <span className="font-display font-semibold tabular-nums text-sun">{s.points}</span>
            </li>
          ))}
        </ol>
      </section>

      {results.missed.length > 0 && (
        <section className={`${card} p-4`}>
          <h2 className="mb-1 text-sm font-bold uppercase tracking-wider text-cream/60">Nobody said…</h2>
          <p className="mb-3 text-xs text-cream/50">{state.prompt?.text}</p>
          <ul className="flex flex-wrap gap-2">
            {results.missed.map((m) => (
              <li key={m.name} className="flex items-center gap-1 rounded-full bg-white/5 py-0.5 pl-1 pr-3 text-sm">
                <Sprite src={m.sprite} name={m.name} domain={state.prompt?.domain ?? "pokemon"} size={32} />
                {m.name}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="sticky bottom-3">
        {isHost ? (
          <button type="button" className={`${btn.primary} w-full`} onClick={actions.playAgain}>
            Play again
          </button>
        ) : (
          <div className={`${card} flex items-center justify-center gap-2 py-4 text-cream/80`}>
            <Ball className="h-5 w-5 animate-spin" /> Waiting for the host…
          </div>
        )}
      </div>
    </div>
  );
}
