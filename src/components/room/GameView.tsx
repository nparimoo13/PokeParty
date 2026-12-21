"use client";

import { useEffect, useRef, useState } from "react";
import { sfx } from "@/lib/sound";
import { useBoxSize } from "@/lib/useBoxSize";
import { useCountdown, useGameEvents, type TimedState, type useRoom } from "@/lib/useRoom";
import { CATEGORIES } from "@/shared/categories";
import { ANSWERS_PER_PLAYER, BLESSING_THRESHOLD, type AnswerDomain } from "@/shared/protocol";
import { Attribution } from "../Attribution";
import { MuteToggle } from "../MuteToggle";
import { Arena, type Beam } from "../arena/Arena";
import { btn } from "../ui";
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
  const mePlayer = state.players.find((p) => p.id === me);
  const meEliminated = mePlayer?.eliminated ?? false;

  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [shake, setShake] = useState(0);
  const [preview, setPreview] = useState<{ playerId: string; text: string; miss?: boolean } | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [breakingId, setBreakingId] = useState<string | null>(null);
  const [beam, setBeam] = useState<Beam | null>(null);
  const [blessed, setBlessed] = useState<{ id: number; playerId: string } | null>(null);
  const seq = useRef(0);
  const lastBeamAt = useRef(0);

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
        lastBeamAt.current = Date.now();
        setBeam({ id: ++seq.current, playerId: e.playerId });
        setBreakingId(e.playerId);
        setPreview(null);
        say(
          e.playerId === me
            ? `💔 Out of time! ${e.retired ? "New prompt…" : "Everyone else gets a go…"}`
            : `💔 ${nick(e.playerId)} ran out of time. ${e.retired ? "New prompt…" : "Everyone else gets a go…"}`,
          e.couldHaveSaid.length ? `Could've said: ${e.couldHaveSaid.join(", ")}` : undefined,
        );
        break;
      case "blessed": {
        // If the bar was waiting for a life to be lost, let the Hyper Beam land before Jirachi arrives.
        const afterBeam = Date.now() - lastBeamAt.current < 1100;
        const show = () => {
          sfx.bless();
          setBlessed({ id: ++seq.current, playerId: e.playerId });
          if (!afterBeam) say(e.playerId === me ? "✨ Jirachi blessed you with an extra life!" : `✨ Jirachi blessed ${nick(e.playerId)}!`);
        };
        if (afterBeam) setTimeout(show, 1100);
        else show();
        break;
      }
      case "eliminated":
        say(e.playerId === me ? "😵 You fainted! Keep watching…" : `😵 ${nick(e.playerId)} fainted!`);
        break;
      case "skipped":
        say(`📵 ${nick(e.playerId)} is away, skipping`);
        break;
      case "cleared":
        sfx.win();
        break;
      case "passed":
        sfx.pass();
        say(e.playerId === me ? "⏭ You skipped. Passing it on…" : `⏭ ${nick(e.playerId)} skipped`);
        break;
      case "movedOn":
        say("➡ Everyone else has had a go. New prompt…", e.couldHaveSaid.length ? `Could've said: ${e.couldHaveSaid.join(", ")}` : undefined);
        break;
      case "promptSkipped":
        say("⏭ Everyone skipped. New prompt…");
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
    if (!blessed) return;
    const t = setTimeout(() => setBlessed(null), 2800);
    return () => clearTimeout(t);
  }, [blessed]);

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

  // Correct answers per player on this prompt (everyone needs ANSWERS_PER_PLAYER to clear it).
  const counts: Record<string, number> = {};
  for (const w of state.wall) counts[w.playerId] = (counts[w.playerId] ?? 0) + 1;
  // Skipping is open to whoever's turn it is, until someone answers the prompt.
  const canSkip = myTurn && state.phase === "turn" && state.wall.length === 0 && !state.skipped.includes(me);
  const alive = state.players.filter((p) => !p.eliminated && p.connected).length;

  const category = CATEGORIES.find((c) => c.id === prompt?.category)?.label;

  // The HUD floats over the room at the top and bottom; the arena lays itself out in the space between.
  const [topRef, top] = useBoxSize<HTMLDivElement>();
  const [dockRef, dock] = useBoxSize<HTMLDivElement>();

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
        ▼{" "}
        {state.wall.length === 0 && state.skipped.length > 0
          ? `⏭ ${state.skipped.length} of ${alive} skipped`
          : `${state.wall.length} found · everyone needs ${ANSWERS_PER_PLAYER}`}
        {prompt.scope ? ` · ${prompt.scope}` : ""} ▼
      </p>
      {state.misses > 0 && (
        <p className="mt-1 font-pixel text-xs font-semibold text-pink-300">
          💔 Missed · everyone else gets a go, then it moves on
        </p>
      )}
    </section>
  ) : null;

  const statusPill = (
    <div
      className={`min-w-[7rem] rounded-xl border bg-black/60 px-3 py-1 text-center font-pixel shadow-lg backdrop-blur-sm md:min-w-[9rem] ${
        myTurn && state.phase === "turn" ? "border-sun/70" : "border-white/15"
      }`}
    >
      {beam ? (
        <p className="py-1 text-lg font-semibold uppercase tracking-wide text-orange-300">💥 Hyper Beam!</p>
      ) : state.phase === "intro" ? (
        <>
          <p className="text-[11px] uppercase tracking-widest text-teal-200/70">{state.round > 1 ? "New prompt" : "Read the prompt"}</p>
          <p className="text-2xl font-bold leading-none text-white">{phaseRemaining == null ? "…" : Math.ceil(phaseRemaining / 1000)}</p>
        </>
      ) : state.phase === "roundOver" ? (
        <>
          <p className="text-sm font-semibold text-sun">🎉 Prompt cleared!</p>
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
  );

  // The whole screen is the room. The HUD (round info + prompt on top, answer box + wall below) floats over it.
  return (
    <div className="fixed inset-0 z-20 overflow-hidden bg-[#04141f] text-cream">
      <Arena
        players={state.players}
        me={me}
        maxLives={state.settings.lives}
        activeId={state.phase === "turn" && turn ? turn.playerId : null}
        charge={charge}
        beam={beam}
        breakingId={breakingId}
        blessed={blessed}
        skipped={state.skipped}
        counts={counts}
        insetTop={top.h}
        insetBottom={dock.h}
        center={statusPill}
      />

      <div
        ref={topRef}
        className="absolute inset-x-0 top-0 z-30 flex flex-col items-center gap-2 px-3 pb-3 pt-3"
      >
        {/* A soft shade behind the header only, so the pillars at the sides stay visible. */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-y-0 left-1/2 -z-10 w-[min(100%,60rem)] -translate-x-1/2"
          style={{ background: "radial-gradient(ellipse 50% 100% at 50% 0%, rgba(2,11,19,0.7), transparent)" }}
        />
        <div className="flex w-full max-w-5xl items-center justify-between text-sm">
          <button type="button" className={`${btn.ghost} bg-black/40 backdrop-blur-sm`} onClick={onLeave}>
            ← Leave
          </button>
          <span className="rounded-full bg-black/40 px-3 py-1 font-semibold text-cream/80 backdrop-blur-sm">
            Round {state.round} · <span className="tracking-widest">{state.code}</span>
          </span>
          <MuteToggle />
        </div>
        {promptPanel && <div className="w-[min(92vw,46rem)]">{promptPanel}</div>}
      </div>

      <div
        ref={dockRef}
        className="absolute inset-x-0 bottom-0 z-30 flex flex-col items-center gap-1 px-3 pb-2 pt-8"
      >
        <div
          aria-hidden
          className="pointer-events-none absolute inset-y-0 left-1/2 -z-10 w-[min(100%,48rem)] -translate-x-1/2"
          style={{ background: "radial-gradient(ellipse 50% 100% at 50% 100%, rgba(2,11,19,0.85), transparent)" }}
        />
        <div className="flex w-[min(94vw,38rem)] flex-col gap-1">
          {/* One fixed-height row, so the dock doesn't jump: your Skip option, or what the active player is typing. */}
          <div className="flex h-8 items-center justify-center gap-2 text-sm">
            {canSkip ? (
              <>
                <button type="button" className={`${btn.ghost} bg-black/40 backdrop-blur-sm`} onClick={actions.skip}>
                  ⏭ Skip prompt
                </button>
                <span className="text-xs text-cream/60 [text-shadow:0_1px_3px_#000]">Passes it on; it changes once everyone skips.</span>
              </>
            ) : !myTurn && preview && turn?.playerId === preview.playerId ? (
              <p className="truncate text-cream/70 [text-shadow:0_1px_3px_#000]">
                {nick(preview.playerId)}:{" "}
                <span className={`font-semibold ${preview.miss ? "text-berry line-through" : "text-cream"}`}>{preview.text || "…"}</span>
              </p>
            ) : mePlayer && !mePlayer.eliminated ? (
              <p className="truncate text-xs text-yellow-100/70 [text-shadow:0_1px_3px_#000]">
                ✦ Jirachi&apos;s blessing {Math.floor((mePlayer.blessing / BLESSING_THRESHOLD) * 100)}%
                <span className="text-cream/50"> · rarer answers fill it faster</span>
              </p>
            ) : null}
          </div>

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
            <p className="rounded-2xl bg-black/50 py-3 text-center text-sm text-cream/70 backdrop-blur-sm">You fainted. Cheer on the others!</p>
          )}

          <div className="flex h-[5.75rem] items-center">
            <AnswerWall wall={state.wall} players={state.players} />
          </div>
        </div>
        <Attribution className="max-w-3xl text-center text-[10px] leading-tight text-cream/45 [text-shadow:0_1px_2px_#000]" />
      </div>

      {toast && (
        <div
          key={`toast-${toast.id}`}
          className="fixed inset-x-0 z-50 mx-auto w-fit max-w-[90vw] animate-rise rounded-2xl bg-ink/95 px-4 py-2 text-center text-sm font-bold shadow-xl ring-1 ring-white/15"
          style={{ bottom: dock.h + 8 }}
        >
          {toast.text}
          {toast.detail && <div className="mt-0.5 text-center text-xs font-semibold text-cream/70">{toast.detail}</div>}
        </div>
      )}
    </div>
  );
}