"use client";

import { useEffect, useRef, useState } from "react";
import { sfx } from "@/lib/sound";
import { useCountdown, useGameEvents, type TimedState, type useRoom } from "@/lib/useRoom";
import { CATEGORIES } from "@/shared/categories";
import type { AnswerDomain } from "@/shared/protocol";
import { CountdownRing } from "../CountdownRing";
import { MuteToggle } from "../MuteToggle";
import { Ball, btn, card } from "../ui";
import { AnswerInput, type Feedback } from "./AnswerInput";
import { AnswerWall } from "./AnswerWall";
import { PlayerStrip } from "./PlayerStrip";

type Actions = ReturnType<typeof useRoom>["actions"];

const PLACEHOLDER: Record<AnswerDomain, string> = {
  pokemon: "Type a Pokémon…",
  move: "Type a move…",
  ability: "Type an Ability…",
  item: "Type an item…",
  character: "Type a name…",
  team: "Type a team…",
  place: "Type a place…",
  region: "Type a region…",
};

type Toast = { id: number; text: string; detail?: string; ms: number };

export function GameView({ state, me, actions, onLeave }: { state: TimedState; me: string; actions: Actions; onLeave: () => void }) {
  const { turn, prompt } = state;
  const myTurn = turn?.playerId === me;
  const remaining = useCountdown(turn?.endsInMs, state.receivedAt);
  const phaseRemaining = useCountdown(state.phaseEndsInMs, state.receivedAt);
  const nick = (id: string) => state.players.find((p) => p.id === id)?.nickname ?? "Someone";
  const meEliminated = state.players.find((p) => p.id === me)?.eliminated ?? false;

  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [shake, setShake] = useState(0);
  const [preview, setPreview] = useState<{ playerId: string; text: string; miss?: boolean } | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [breakingId, setBreakingId] = useState<string | null>(null);
  const seq = useRef(0);

  const flash = (kind: Feedback["kind"], text: string) => setFeedback({ kind, text, id: ++seq.current });
  const say = (text: string, detail?: string) => setToast({ id: ++seq.current, text, detail, ms: detail ? 3400 : 2200 });

  useGameEvents((e) => {
    switch (e.type) {
      case "accepted":
        if (e.entry.tier === "rare" || e.entry.tier === "ultra") sfx.rare();
        else sfx.correct();
        if (e.entry.playerId === me) flash("ok", `✓ ${e.entry.name} +${e.entry.points}`);
        setPreview(null);
        break;
      case "attempt":
        if (e.playerId === me) {
          setShake((n) => n + 1);
          if (e.status === "duplicate") {
            sfx.duplicate();
            flash("dup", `${e.name ?? "That"} was already said!`);
          } else {
            sfx.wrong();
            flash("bad", e.status === "wrong" ? `${e.name} doesn't fit` : "Not recognized");
          }
        } else {
          setPreview({ playerId: e.playerId, text: e.input, miss: true });
        }
        break;
      case "typing":
        if (e.playerId !== me) setPreview({ playerId: e.playerId, text: e.text });
        break;
      case "timeout":
        sfx.lifeLost();
        setBreakingId(e.playerId);
        setPreview(null);
        say(
          e.playerId === me ? "💔 Out of time! New prompt…" : `💔 ${nick(e.playerId)} ran out of time. New prompt…`,
          e.couldHaveSaid.length ? `Could've said: ${e.couldHaveSaid.join(", ")}` : undefined,
        );
        break;
      case "eliminated":
        say(e.playerId === me ? "😵 You fainted! Keep watching…" : `😵 ${nick(e.playerId)} fainted!`);
        break;
      case "skipped":
        say(`📵 ${nick(e.playerId)} is away, skipping`);
        break;
      case "exhausted":
        sfx.win();
        break;
    }
  });

  // Clear transient UI when the turn changes hands.
  const turnOwner = turn?.playerId ?? null;
  const [prevOwner, setPrevOwner] = useState(turnOwner);
  if (prevOwner !== turnOwner) {
    setPrevOwner(turnOwner);
    setPreview(null);
  }
  useEffect(() => {
    if (turnOwner === me) sfx.yourTurn();
  }, [turnOwner, me]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.ms);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (!feedback) return;
    const t = setTimeout(() => setFeedback(null), 1800);
    return () => clearTimeout(t);
  }, [feedback]);

  useEffect(() => {
    if (!breakingId) return;
    const t = setTimeout(() => setBreakingId(null), 900);
    return () => clearTimeout(t);
  }, [breakingId]);

  // Tick during the last three seconds of your own turn.
  const secondsLeft = remaining == null ? null : Math.ceil(remaining / 1000);
  useEffect(() => {
    if (myTurn && secondsLeft != null && secondsLeft > 0 && secondsLeft <= 3) sfx.tick();
  }, [myTurn, secondsLeft]);

  const category = CATEGORIES.find((c) => c.id === prompt?.category)?.label;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between text-sm">
        <button type="button" className={btn.ghost} onClick={onLeave}>
          ← Leave
        </button>
        <span className="font-semibold text-cream/60">
          Round {state.round} · <span className="tracking-widest">{state.code}</span>
        </span>
        <MuteToggle />
      </div>

      {prompt && (
        <section key={`round-${state.round}`} className={`${card} animate-pop px-5 py-5 text-center`}>
          <div className="mb-2 flex flex-wrap items-center justify-center gap-2 text-[11px] font-bold uppercase tracking-wider">
            {category && <span className="rounded-full bg-sky/20 px-2 py-0.5 text-sky">{category}</span>}
            {prompt.scope && <span className="rounded-full bg-sun/20 px-2 py-0.5 text-sun">{prompt.scope}</span>}
          </div>
          <h1 className="font-display text-2xl font-semibold leading-snug sm:text-3xl">{prompt.text}</h1>
          <p className="mt-2 text-xs font-semibold text-cream/50">
            {state.wall.length} of {prompt.total} answers found
          </p>
        </section>
      )}

      <PlayerStrip
        players={state.players}
        me={me}
        activeId={turn?.playerId ?? null}
        maxLives={state.settings.lives}
        breakingId={breakingId}
      />

      <section className="flex flex-col items-center gap-3">
        {state.phase === "intro" ? (
          <CountdownRing remainingMs={phaseRemaining} durationMs={state.phaseDurationMs ?? 3000}>
            <span className="text-xs font-bold uppercase tracking-wider text-cream/60">
              {state.round > 1 ? "New prompt" : "Get ready"}
            </span>
            <span className="font-display text-4xl font-bold">{phaseRemaining == null ? "" : Math.ceil(phaseRemaining / 1000)}</span>
          </CountdownRing>
        ) : state.phase === "roundOver" ? (
          <div className="flex h-[132px] flex-col items-center justify-center gap-1 text-center">
            <span className="text-4xl">🎉</span>
            <span className="font-display text-xl font-semibold">Every answer found!</span>
            <span className="text-sm text-cream/60">
              New prompt in {phaseRemaining == null ? "" : Math.ceil(phaseRemaining / 1000)}…
            </span>
          </div>
        ) : turn ? (
          <CountdownRing remainingMs={remaining} durationMs={turn.durationMs} />
        ) : (
          <div className="flex h-[132px] items-center justify-center">
            <Ball className="h-14 w-14 animate-wobble" />
          </div>
        )}

        <p className="h-6 text-center font-display text-lg font-semibold">
          {state.phase === "turn" && turn
            ? myTurn
              ? <span className="text-sun">Your turn!</span>
              : <>{nick(turn.playerId)}&apos;s turn</>
            : null}
        </p>
      </section>

      {!meEliminated ? (
        <AnswerInput
          enabled={myTurn && state.phase === "turn"}
          onSubmit={actions.submit}
          onTyping={actions.typing}
          shake={shake}
          feedback={feedback}
          placeholder={myTurn ? PLACEHOLDER[prompt?.domain ?? "pokemon"] : "Wait for your turn…"}
        />
      ) : (
        <p className="rounded-2xl bg-white/5 py-3 text-center text-sm text-cream/60">You fainted. Cheer on the others!</p>
      )}

      {!myTurn && preview && turn?.playerId === preview.playerId && (
        <p className="-mt-2 text-center text-sm text-cream/60">
          {nick(preview.playerId)}:{" "}
          <span className={`font-semibold ${preview.miss ? "text-berry line-through" : "text-cream"}`}>
            {preview.text || "…"}
          </span>
        </p>
      )}

      <section className={`${card} p-3`}>
        <AnswerWall wall={state.wall} players={state.players} />
      </section>

      {toast && (
        <div
          key={`toast-${toast.id}`}
          className="fixed inset-x-0 top-14 z-40 mx-auto w-fit max-w-[90vw] animate-rise rounded-2xl bg-ink/95 px-4 py-2 text-center text-sm font-bold shadow-xl ring-1 ring-white/15"
        >
          {toast.text}
          {toast.detail && <div className="mt-0.5 text-center text-xs font-semibold text-cream/70">{toast.detail}</div>}
        </div>
      )}
    </div>
  );
}
