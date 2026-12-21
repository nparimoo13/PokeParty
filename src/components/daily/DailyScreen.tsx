"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { progressForDate, recordDailySlot, startDailyFuse, useDailySave } from "@/lib/dailySave";
import { musicBedFor, sfx, useMusicBed, useReducedMotion } from "@/lib/sound";
import {
  DAILY_PROMPT_COUNT,
  DAILY_TURN_MS,
  DAILY_TURN_SECONDS,
  dailyFuseRemainingMs,
  dailyHits,
  dailyPoints,
  dailyShareText,
  isDailyHit,
  visibleStreak,
  type DailyHit,
  type DailyPackPayload,
} from "@/shared/daily";
import { CATEGORIES } from "@/shared/categories";
import { formatPoolSize, type AnswerDomain, type PublicPrompt, type WallEntry } from "@/shared/protocol";
import { MuteToggle } from "../MuteToggle";
import { Sprite } from "../Sprite";
import { Ball, TIER_STYLE, btn, card } from "../ui";
import { AnswerInput, type Feedback } from "../room/AnswerInput";
import { CLAIM_STAGE_MS, ClaimSpotlight } from "../room/AnswerWall";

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

export function DailyScreen() {
  const save = useDailySave();
  const [pack, setPack] = useState<DailyPackPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [shake, setShake] = useState(0);
  const [spotlight, setSpotlight] = useState<WallEntry | null>(null);
  const [copied, setCopied] = useState(false);
  const [now, setNow] = useState<number | null>(null);
  const seq = useRef(0);
  const timedOutFor = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/daily")
      .then(async (res) => {
        const data = (await res.json()) as DailyPackPayload & { error?: string };
        if (!res.ok) throw new Error(data.error ?? "Could not load today's pack.");
        if (!cancelled) setPack(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load today's pack.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!spotlight) return;
    const t = setTimeout(() => setSpotlight(null), CLAIM_STAGE_MS);
    return () => clearTimeout(t);
  }, [spotlight]);

  const progress = pack && save ? progressForDate(save, pack.date) : null;
  const done = (progress?.index ?? 0) >= DAILY_PROMPT_COUNT;
  const prompt: PublicPrompt | null = pack && progress && !done ? (pack.prompts[progress.index] ?? null) : null;
  const category = CATEGORIES.find((c) => c.id === prompt?.category)?.label;
  const streak = pack && save ? visibleStreak(save.streak, pack.date) : 0;
  const remainingMs = prompt && progress && now != null ? dailyFuseRemainingMs(progress.fuseStartedAt, now) : null;
  const secondsLeft = remainingMs == null ? null : Math.ceil(remainingMs / 1000);
  const reducedMotion = useReducedMotion();
  useMusicBed(musicBedFor({ phase: prompt ? "turn" : "lobby", secondsLeft, reducedMotion }));

  useEffect(() => {
    if (!pack || !progress || done) return;
    if (progress.fuseStartedAt == null) startDailyFuse(pack.date);
  }, [pack, progress, done]);

  useEffect(() => {
    if (!prompt || done) return;
    let raf = 0;
    const loop = () => {
      setNow(Date.now());
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [prompt, done, progress?.index]);

  const flash = (kind: Feedback["kind"], text: string) => setFeedback({ kind, text, id: ++seq.current });

  useEffect(() => {
    if (secondsLeft != null && secondsLeft > 0 && secondsLeft <= 3) sfx.tick();
  }, [secondsLeft]);

  useEffect(() => {
    if (!pack || !progress || done || busy || remainingMs !== 0) return;
    if (timedOutFor.current === progress.index) return;
    timedOutFor.current = progress.index;
    recordDailySlot(pack.date, "timeout", progress.index);
    sfx.wrong();
    flash("bad", "Time's up");
  }, [pack, progress, done, busy, remainingMs]);

  const submit = async (text: string) => {
    if (!pack || !progress || busy || done || remainingMs === 0) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/daily/guess", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date: pack.date, index: progress.index, text }),
      });
      const data = (await res.json()) as {
        status?: "accepted" | "wrong" | "duplicate" | "unknown";
        hit?: DailyHit;
        name?: string | null;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error ?? "Could not judge that.");
        return;
      }
      if (data.status === "accepted" && data.hit) {
        if (data.hit.tier === "ultra") sfx.ultra();
        else if (data.hit.tier === "rare") sfx.rare();
        else sfx.correct();
        flash("ok", `✓ ${data.hit.name} +${data.hit.points}`);
        setSpotlight({
          seq: progress.index,
          playerId: "daily",
          name: data.hit.name,
          sprite: data.hit.sprite,
          domain: data.hit.domain,
          points: data.hit.points,
          tier: data.hit.tier,
        });
        const next = recordDailySlot(pack.date, data.hit, progress.index);
        if (next.progress.index >= DAILY_PROMPT_COUNT) sfx.win();
      } else if (data.status === "duplicate") {
        sfx.duplicate();
        setShake((n) => n + 1);
        flash("dup", `${data.name ?? "That"} was already said!`);
      } else {
        sfx.wrong();
        setShake((n) => n + 1);
        flash("bad", data.status === "wrong" ? `${data.name} does not fit` : "Not recognized");
      }
    } catch {
      setError("Could not reach the server.");
    } finally {
      setBusy(false);
    }
  };

  const skip = () => {
    if (!pack || !progress || busy || done || remainingMs === 0) return;
    const next = recordDailySlot(pack.date, "skip", progress.index);
    sfx.pass();
    if (next.progress.index >= DAILY_PROMPT_COUNT) sfx.win();
  };

  const share = async () => {
    if (!progress) return;
    const text = dailyShareText(progress, streak);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setError("Could not copy.");
    }
  };

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex items-center justify-between">
        <Link href="/" className={btn.ghost}>
          ← Home
        </Link>
        <MuteToggle />
      </div>

      <header className="text-center">
        <p className="text-xs font-bold uppercase tracking-wider text-cream/55">Daily pack</p>
        <h1 className="font-display text-3xl font-bold">{pack?.date ?? "Today"}</h1>
        {save && <p className="mt-1 text-sm text-sun">🔥 {streak} day streak{save.streak.best > streak ? ` · best ${save.streak.best}` : ""}</p>}
      </header>

      {error && (
        <div className="flex flex-col items-center gap-2">
          <p className="rounded-xl bg-berry/20 px-3 py-2 text-center text-sm">{error}</p>
          {!pack && (
            <button
              type="button"
              className={btn.secondary}
              onClick={() => {
                setError(null);
                fetch("/api/daily")
                  .then(async (res) => {
                    const data = (await res.json()) as DailyPackPayload & { error?: string };
                    if (!res.ok) throw new Error(data.error ?? "Could not load today's pack.");
                    setPack(data);
                  })
                  .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load today's pack."));
              }}
            >
              Try again
            </button>
          )}
        </div>
      )}

      {!pack && !error && (
        <div className="flex flex-1 items-center justify-center">
          <Ball className="h-12 w-12 animate-spin" />
        </div>
      )}

      {pack && progress && !done && prompt && (
        <>
          <ol className="flex justify-center gap-1.5" aria-label="Prompt progress">
            {progress.slots.map((slot, i) => (
              <li
                key={i}
                className={`h-2.5 w-7 rounded-full ${
                  slot === "skip" || slot === "timeout"
                    ? "bg-berry/70"
                    : slot
                      ? "bg-leaf"
                      : i === progress.index
                        ? "bg-sun"
                        : "bg-white/15"
                }`}
              />
            ))}
          </ol>
          <p className="text-center text-xs font-bold uppercase tracking-wider text-cream/50">
            Prompt {progress.index + 1} / {DAILY_PROMPT_COUNT}
          </p>

          <section className={`${card} flex flex-col gap-2 p-5 text-center`}>
            {category && <p className="text-xs font-bold uppercase tracking-wider text-sun/80">{category}</p>}
            <h2 className="font-display text-2xl font-semibold leading-tight">{prompt.text}</h2>
            {prompt.scope && <p className="text-sm text-cream/60">{prompt.scope}</p>}
            <p className="text-xs text-cream/50">
              {formatPoolSize(prompt.total)} · one answer · {DAILY_TURN_SECONDS}s
            </p>
          </section>

          <AnswerInput
            key={`daily-${pack.date}-${progress.index}`}
            canType={!busy && remainingMs !== 0}
            myTurn
            onSubmit={submit}
            onTyping={() => {}}
            shake={shake}
            feedback={feedback}
            placeholder={PLACEHOLDER[prompt.domain]}
            waitingPlaceholder=""
          />
          <DailyFuse remainingMs={remainingMs ?? DAILY_TURN_MS} />
          <button type="button" className={`${btn.ghost} self-center`} onClick={skip} disabled={busy}>
            Skip this prompt
          </button>
        </>
      )}

      {pack && progress && done && (
        <Results progress={progress} streak={streak} best={save?.streak.best ?? streak} copied={copied} onShare={share} />
      )}

      {spotlight && <ClaimSpotlight entry={spotlight} mine nickname="You" />}
    </div>
  );
}

function DailyFuse({ remainingMs }: { remainingMs: number }) {
  const frac = Math.min(1, Math.max(0, remainingMs / DAILY_TURN_MS));
  const seconds = Math.ceil(remainingMs / 1000);
  const urgent = seconds > 0 && seconds <= 3;
  return (
    <div className="flex flex-col items-center gap-1" aria-live="polite" aria-label={`${seconds} seconds left`}>
      <div className="h-2 w-full overflow-hidden rounded-full bg-white/15">
        <div
          className={`h-full ${urgent ? "bg-berry" : "bg-sun"}`}
          style={{ width: `${frac * 100}%` }}
        />
      </div>
      <p className={`font-display text-lg font-bold tabular-nums ${urgent ? "text-berry" : "text-cream/80"}`}>
        {seconds}
      </p>
    </div>
  );
}

function Results({
  progress,
  streak,
  best,
  copied,
  onShare,
}: {
  progress: NonNullable<ReturnType<typeof progressForDate>>;
  streak: number;
  best: number;
  copied: boolean;
  onShare: () => void;
}) {
  const hits = dailyHits(progress);
  return (
    <section className={`${card} flex flex-col gap-4 p-5`}>
      <div className="text-center">
        <p className="text-xs font-bold uppercase tracking-wider text-cream/55">Pack complete</p>
        <p className="font-display text-4xl font-bold">
          {hits}/{DAILY_PROMPT_COUNT}
        </p>
        <p className="text-cream/70">{dailyPoints(progress)} rarity points</p>
        <p className="mt-1 text-sm text-sun">
          🔥 {streak} day streak{best > streak ? ` · best ${best}` : ""}
        </p>
      </div>
      <ol className="flex flex-col gap-2">
        {progress.slots.map((slot, i) => (
          <li key={i} className="flex items-center gap-3 rounded-2xl bg-white/5 px-3 py-2">
            <span className="w-5 text-center text-sm text-cream/50">{i + 1}</span>
            {isDailyHit(slot) ? (
              <>
                <Sprite src={slot.sprite} name={slot.name} domain={slot.domain} size={40} />
                <span className="min-w-0 flex-1 truncate font-bold">{slot.name}</span>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-black ${TIER_STYLE[slot.tier].badge}`}>
                  +{slot.points}
                </span>
              </>
            ) : (
              <span className="text-sm text-cream/50">{slot === "timeout" ? "Time's up" : "Skipped"}</span>
            )}
          </li>
        ))}
      </ol>
      <button type="button" className={btn.primary} onClick={onShare}>
        {copied ? "Copied!" : "Copy results"}
      </button>
      <Link href="/" className={`${btn.secondary} text-center`}>
        Back home
      </Link>
    </section>
  );
}
