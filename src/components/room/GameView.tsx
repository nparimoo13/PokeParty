"use client";

import { useEffect, useRef, useState } from "react";
import { sfx } from "@/lib/sound";
import { useCountdown, useGameEvents, type TimedState, type useRoom } from "@/lib/useRoom";
import { CATEGORIES } from "@/shared/categories";
import type { AnswerDomain } from "@/shared/protocol";
import { MuteToggle } from "../MuteToggle";
import { Arena, type Beam } from "../arena/Arena";
import { btn, card } from "../ui";
import { AnswerInput, type Feedback } from "./AnswerInput";
import { AnswerWall } from "./AnswerWall";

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
  const [beam, setBeam] = useState<Beam | null>(null);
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
        // The Magikarp fires Hyper Beam at whoever ran out of time.
        sfx.hyperBeam();
        setBeam({ id: ++seq.current, playerId: e.playerId });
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

  useEffect(() => {
    if (!beam) return;
    const t = setTimeout(() => setBeam(null), 1000);
    return () => clearTimeout(t);
  }, [beam]);

  // Tick during the last three seconds of your own turn.
  const secondsLeft = remaining == null ? null : Math.ceil(remaining / 1000);
  useEffect(() => {
    if (myTurn && secondsLeft != null && secondsLeft > 0 && secondsLeft <= 3) sfx.tick();
  }, [myTurn, secondsLeft]);

  // How far through the active timer we are (0..1): drives the Magikarp's charge-up.
  const charge = turn && remaining != null ? Math.min(1, Math.max(0, 1 - remaining / turn.durationMs)) : 0;

  const category = CATEGORIES.find((c) => c.id === prompt?.category)?.label;

  const promptPanel = prompt ? (
    <section
      key={`round-${state.round}`}
      className="animate-pop rounded-2xl border-2 border-teal-300/30 bg-[#06202c]/90 px-4 py-2.5 text-left shadow-[0_0_24px_rgba(45,212,191,0.2)] backdrop-blur-sm md:px-5 md:py-3"
    >
      <p className="font-pixel text-xs font-semibold uppercase tracking-[0.2em] text-pink-400 md:text-sm">
        Prompt {state.round}
        {category && <span className="text-teal-200/70"> · {category}</span>}
      </p>
      <h1 className="mt-1 font-pixel text-xl font-semibold leading-snug text-white md:text-2xl">{prompt.text}</h1>
      <p className="mt-1.5 font-pixel text-xs text-teal-200/60">
        ▼ {state.wall.length} of {prompt.total} found{prompt.scope ? ` · ${prompt.scope}` : ""} ▼
      </p>
    </section>
  ) : null;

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

      {/* On phones the prompt sits above the room; from md up it is overlaid on it. */}
      {promptPanel && <div className="md:hidden">{promptPanel}</div>}

      <Arena
        prompt={promptPanel}
        players={state.players}
        me={me}
        maxLives={state.settings.lives}
        activeId={state.phase === "turn" && turn ? turn.playerId : null}
        charge={charge}
        beam={beam}
        breakingId={breakingId}
        center={
          <div
            className={`min-w-[7rem] rounded-xl md:min-w-[9rem] border bg-black/60 px-3 py-1 text-center font-pixel shadow-lg backdrop-blur-sm ${
              myTurn && state.phase === "turn" ? "border-sun/70" : "border-white/15"
            }`}
          >
            {beam ? (
              <p className="py-1 text-lg font-semibold uppercase tracking-wide text-orange-300">💥 Hyper Beam!</p>
            ) : state.phase === "intro" ? (
              <>
                <p className="text-[11px] uppercase tracking-widest text-teal-200/70">{state.round > 1 ? "New prompt" : "Get ready"}</p>
                <p className="text-2xl font-bold leading-none text-white">{phaseRemaining == null ? "…" : Math.ceil(phaseRemaining / 1000)}</p>
              </>
            ) : state.phase === "roundOver" ? (
              <>
                <p className="text-sm font-semibold text-sun">🎉 All found!</p>
                <p className="text-[11px] text-teal-200/70">new prompt in {phaseRemaining == null ? "…" : Math.ceil(phaseRemaining / 1000)}</p>
              </>
            ) : turn ? (
              <>
                <p className={`max-w-[11rem] truncate text-[11px] uppercase tracking-widest ${myTurn ? "text-sun" : "text-teal-200/70"}`}>
                  {myTurn ? "Your turn!" : `${nick(turn.playerId)}'s turn`}
                </p>
                <p className={`text-2xl font-bold leading-none ${secondsLeft != null && secondsLeft <= 3 ? "text-red-400" : "text-white"}`}>
                  {secondsLeft ?? "…"}
                </p>
              </>
            ) : (
              <p className="py-1 text-sm text-teal-200/60">…</p>
            )}
          </div>
        }
      />

      {!meEliminated ? (
        <AnswerInput
          // A new prompt wipes any half-typed answer: it was for the old question.
          key={`input-${state.round}`}
          canType={state.phase === "turn" || state.phase === "intro"}
          myTurn={myTurn && state.phase === "turn"}
          onSubmit={actions.submit}
          onTyping={actions.typing}
          shake={shake}
          feedback={feedback}
          placeholder={PLACEHOLDER[prompt?.domain ?? "pokemon"]}
          waitingPlaceholder="Get your answer ready…"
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
