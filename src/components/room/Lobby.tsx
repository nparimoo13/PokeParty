"use client";

import { useState } from "react";
import type { TimedState, useRoom } from "@/lib/useRoom";
import { MascotSprite } from "../arena/ArenaSprite";
import {
  CATEGORIES,
  DIFFICULTIES,
  DIFFICULTY_CATEGORIES,
  ALL_GENS,
  HOST_PRESETS,
  KANTO_GENS,
  MAX_GEN,
  MIN_GEN,
  gensChipLabel,
  isFullGenRange,
  isKantoGens,
  matchingHostPreset,
  toggleGenChip,
  type CategoryId,
} from "@/shared/categories";
import { MASCOTS, mascotById, type MascotId } from "@/shared/mascots";
import { BOT_KIND_IDS, BOT_KINDS, MAX_PLAYERS, MIN_PLAYERS, SETTING_LIMITS } from "@/shared/protocol";
import { useMusicBed } from "@/lib/sound";
import { MuteToggle } from "../MuteToggle";
import { btn, card } from "../ui";

type Actions = ReturnType<typeof useRoom>["actions"];

const REGIONS = ["", "Kanto", "Johto", "Hoenn", "Sinnoh", "Unova", "Kalos", "Alola", "Galar", "Paldea"];

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const el = document.createElement("textarea");
      el.value = text;
      el.setAttribute("readonly", "");
      el.style.position = "fixed";
      el.style.left = "-9999px";
      document.body.appendChild(el);
      el.select();
      const ok = document.execCommand("copy");
      el.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

export function Lobby({ state, me, actions, onLeave }: { state: TimedState; me: string; actions: Actions; onLeave: () => void }) {
  const isHost = state.hostId === me;
  const s = state.settings;
  const seated = state.players.filter((p) => p.connected);
  const connected = seated.length;
  const readyCount = seated.filter((p) => p.ready).length;
  const allReady = connected >= MIN_PLAYERS && readyCount === connected;
  const mePlayer = state.players.find((p) => p.id === me);
  const watching = state.spectators.some((s) => s.id === me);
  const iAmReady = Boolean(mePlayer?.ready);
  const [error, setError] = useState<string | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);
  const [codeCopied, setCodeCopied] = useState(false);
  const [customizing, setCustomizing] = useState(false);
  useMusicBed("lobby");
  const presetId = matchingHostPreset(s);
  const activePreset = HOST_PRESETS.find((p) => p.id === presetId);

  const copyCode = () => {
    void copyText(state.code);
    setCodeCopied(true);
    window.setTimeout(() => setCodeCopied(false), 1500);
  };

  const invite = async () => {
    const url = `${window.location.origin}/room/${state.code}`;
    try {
      if (navigator.share) await navigator.share({ title: "PokéParty", text: `Join my PokéParty room ${state.code}!`, url });
      else {
        if (!(await copyText(url))) return;
        setLinkCopied(true);
        window.setTimeout(() => setLinkCopied(false), 1500);
      }
    } catch {
      // Share sheet dismissed.
    }
  };

  const toggleCategory = (id: CategoryId) => {
    const next = s.categories.includes(id) ? s.categories.filter((c) => c !== id) : [...s.categories, id];
    if (next.length) actions.updateSettings({ categories: next });
  };

  const start = async () => {
    setError(await actions.start());
  };

  return (
    <div className="flex flex-col">
      <div className="flex flex-col gap-4 pb-24">
      <div className="flex items-center justify-between">
        <button type="button" className={btn.ghost} onClick={onLeave}>
          ← Leave
        </button>
        <MuteToggle />
      </div>

      <section className={`${card} flex flex-col items-center gap-2 p-5 text-center`}>
        <p
          aria-live="polite"
          className={`text-xs font-bold uppercase tracking-widest ${codeCopied ? "animate-pop text-leaf" : "text-cream/60"}`}
        >
          {codeCopied ? "Copied!" : "Room code"}
        </p>
        <button
          type="button"
          onClick={copyCode}
          aria-label={`Copy room code ${state.code}`}
          title="Copy code"
          className="cursor-pointer rounded-xl bg-transparent px-2 font-display text-6xl font-bold tracking-[0.25em] text-sun outline-none ring-sun/0 transition hover:bg-white/5 focus-visible:ring-2 focus-visible:ring-sun/50 active:scale-[0.98]"
        >
          {state.code}
        </button>
        <button type="button" className={`${btn.ghost} text-cream`} onClick={invite}>
          {linkCopied ? "Link copied ✓" : "📨 Invite friends"}
        </button>
      </section>

      <section className={`${card} p-4`}>
        <h2 className="mb-3 flex items-center justify-between text-sm font-bold uppercase tracking-wider text-cream/60">
          Trainers <span>{state.players.length}/{MAX_PLAYERS}</span>
        </h2>
        <ul className="grid grid-cols-2 gap-2">
          {state.players.map((p) => (
            <li
              key={p.id}
              className={`flex animate-pop items-center gap-2 rounded-2xl px-3 py-2.5 ${p.id === me ? "bg-sun/15 ring-1 ring-sun/40" : "bg-white/5"}`}
            >
              <span className="relative h-10 w-10 shrink-0">
                <MascotSprite mascot={p.mascot} alt={mascotById(p.mascot).name} className="h-full w-full" />
                <span className={`absolute -left-0.5 -top-0.5 h-2 w-2 rounded-full ring-2 ring-night ${p.connected ? "bg-leaf" : "bg-cream/30"}`} />
              </span>
              <span className="truncate font-semibold">{p.nickname}</span>
              {p.id === state.hostId && <span title="Host">👑</span>}
              {p.bot && (
                <span
                  title={`${BOT_KINDS[p.bot].label} bot: ${BOT_KINDS[p.bot].blurb}`}
                  className="shrink-0 rounded-full bg-sky/20 px-1.5 text-[10px] font-black uppercase tracking-wide text-sky"
                >
                  {BOT_KINDS[p.bot].emoji} bot
                </span>
              )}
              <span className="ml-auto flex shrink-0 items-center gap-1">
                <span
                  title={p.ready ? "Ready" : "Not ready"}
                  aria-label={p.ready ? "Ready" : "Not ready"}
                  className={`flex h-6 w-6 items-center justify-center rounded-full text-sm font-black ${
                    p.ready ? "bg-leaf text-ink" : "bg-white/10 text-cream/30 ring-1 ring-white/15"
                  }`}
                >
                  {p.ready ? "✓" : ""}
                </span>
                {p.bot && isHost && (
                  <button
                    type="button"
                    aria-label={`Remove ${p.nickname}`}
                    onClick={() => actions.removeBot(p.id)}
                    className="rounded-full px-1.5 text-cream/50 hover:bg-white/10 hover:text-cream"
                  >
                    ✕
                  </button>
                )}
              </span>
            </li>
          ))}
          {state.spectators.map((s) => (
            <li
              key={s.id}
              className={`flex animate-pop items-center gap-2 rounded-2xl bg-white/5 px-3 py-2.5 ${s.id === me ? "ring-1 ring-sky/40" : ""}`}
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-lg">👁</span>
              <span className="truncate font-semibold">{s.nickname}</span>
              <span className="ml-auto shrink-0 rounded-full bg-sky/20 px-1.5 text-[10px] font-black uppercase tracking-wide text-sky">
                watching
              </span>
            </li>
          ))}
        </ul>
        {!watching && (
          <MascotPicker
            mine={state.players.find((p) => p.id === me)?.mascot ?? "magikarp"}
            taken={Object.fromEntries(state.players.filter((p) => p.id !== me).map((p) => [p.mascot, p.nickname]))}
            onPick={async (id) => setError(await actions.setMascot(id))}
          />
        )}

        {isHost && (
          <div className="mt-4 flex flex-col gap-2 border-t border-white/10 pt-3">
            <p className="text-xs font-bold uppercase tracking-wider text-cream/60">
              🤖 Add a test bot <span className="normal-case tracking-normal text-cream/40">(bots play on the server)</span>
            </p>
            <div className="grid grid-cols-2 gap-2">
              {BOT_KIND_IDS.map((kind) => (
                <button
                  key={kind}
                  type="button"
                  disabled={state.players.length >= MAX_PLAYERS}
                  onClick={async () => setError(await actions.addBot(kind))}
                  className="flex flex-col items-start rounded-xl bg-white/[0.06] px-3 py-2 text-left ring-1 [&:nth-child(odd):last-child]:col-span-2 ring-white/10 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <span className="text-sm font-bold">
                    {BOT_KINDS[kind].emoji} {BOT_KINDS[kind].label}
                  </span>
                  <span className="text-[11px] leading-tight text-cream/55">{BOT_KINDS[kind].blurb}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      <section className={`${card} flex flex-col gap-4 p-4`}>
        <h2 className="text-sm font-bold uppercase tracking-wider text-cream/60">
          Settings {!isHost && <span className="normal-case tracking-normal text-cream/40">(host picks)</span>}
        </h2>

        <div className="flex flex-col gap-2">
          <span className="font-semibold">Night</span>
          <div className="flex flex-wrap gap-2">
            {HOST_PRESETS.map((p) => {
              const on = p.id === presetId;
              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={!isHost}
                  title={p.blurb}
                  onClick={() => {
                    actions.updateSettings({ difficulty: p.difficulty, categories: [...p.categories], gens: { ...p.gens } });
                    setCustomizing(false);
                  }}
                  className={`rounded-full px-3 py-1.5 text-sm font-semibold ring-1 transition disabled:cursor-default ${
                    on ? "bg-sun text-ink ring-sun" : "bg-white/5 text-cream/80 ring-white/10"
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
            <button
              type="button"
              aria-expanded={customizing}
              onClick={() => setCustomizing((v) => !v)}
              className={`rounded-full px-3 py-1.5 text-sm font-semibold ring-1 transition ${
                customizing ? "bg-sky/90 text-ink ring-sky" : "bg-white/5 text-cream/80 ring-white/10"
              }`}
            >
              Customize
            </button>
          </div>
          <p className="text-xs text-cream/50">
            {customizing
              ? "Difficulty, generations, and categories. Preset chips still one-tap a whole night."
              : (activePreset?.blurb ?? "Pick a night, or Customize for gens and categories.")}
          </p>
        </div>

        {customizing && (
          <>
            <div className="flex flex-col gap-2">
              <span className="font-semibold">Difficulty</span>
              <div className="grid grid-cols-3 gap-1.5">
                {DIFFICULTIES.map((d) => {
                  const on = s.difficulty === d.id;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      disabled={!isHost}
                      onClick={() => actions.updateSettings({ difficulty: d.id, categories: DIFFICULTY_CATEGORIES[d.id] })}
                      className={`rounded-xl px-2 py-2.5 text-center font-display font-semibold leading-tight transition disabled:cursor-default ${
                        on ? "bg-sun text-ink" : "bg-white/10 text-cream"
                      }`}
                    >
                      {d.label}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-cream/50">{DIFFICULTIES.find((d) => d.id === s.difficulty)?.blurb}</p>
            </div>

            <Row label="Generations" value={gensChipLabel(s.gens)}>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!isHost}
                  aria-pressed={isKantoGens(s.gens)}
                  onClick={() => actions.updateSettings({ gens: { ...KANTO_GENS } })}
                  className={`rounded-full px-3 py-1.5 text-sm font-semibold ring-1 transition disabled:cursor-default ${
                    isKantoGens(s.gens) ? "bg-sun text-ink ring-sun" : "bg-white/5 text-cream/80 ring-white/10"
                  }`}
                >
                  Kanto only
                </button>
                <button
                  type="button"
                  disabled={!isHost}
                  aria-pressed={isFullGenRange(s.gens)}
                  onClick={() => actions.updateSettings({ gens: { ...ALL_GENS } })}
                  className={`rounded-full px-3 py-1.5 text-sm font-semibold ring-1 transition disabled:cursor-default ${
                    isFullGenRange(s.gens) ? "bg-sun text-ink ring-sun" : "bg-white/5 text-cream/80 ring-white/10"
                  }`}
                >
                  All gens
                </button>
              </div>
              <div className="grid grid-cols-9 gap-1">
                {Array.from({ length: MAX_GEN - MIN_GEN + 1 }, (_, i) => i + MIN_GEN).map((g) => {
                  const on = g >= s.gens.min && g <= s.gens.max;
                  return (
                    <button
                      key={g}
                      type="button"
                      disabled={!isHost}
                      title={REGIONS[g]}
                      aria-pressed={on}
                      onClick={() => actions.updateSettings({ gens: toggleGenChip(s.gens, g) })}
                      className={`rounded-xl py-2 font-display text-sm font-semibold transition disabled:cursor-default ${
                        on ? "bg-sun text-ink" : "bg-white/10 text-cream/70"
                      }`}
                    >
                      {g}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-cream/50">Kanto only is Gen 1 in one tap. Numbers grow or shrink the night.</p>
            </Row>

            <div className="flex flex-col gap-2">
              <span className="font-semibold">Categories</span>
              <div className="flex flex-wrap gap-2">
                {CATEGORIES.map((c) => {
                  const on = s.categories.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      disabled={!isHost}
                      title={c.example}
                      onClick={() => toggleCategory(c.id)}
                      className={`rounded-full px-3 py-1.5 text-sm font-semibold ring-1 transition ${on ? "bg-sky/90 text-ink ring-sky" : "bg-white/5 text-cream/60 ring-white/10"} disabled:cursor-default`}
                    >
                      {on ? "✓ " : ""}
                      {c.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}

        <Row label="Turn timer" value={`${s.turnSeconds}s`}>
          <input
            type="range"
            min={SETTING_LIMITS.turnSeconds.min}
            max={SETTING_LIMITS.turnSeconds.max}
            value={s.turnSeconds}
            disabled={!isHost}
            onChange={(e) => actions.updateSettings({ turnSeconds: Number(e.target.value) })}
            className="w-full accent-sun disabled:opacity-60"
          />
          <p className="text-xs text-cream/50">The same for every turn, all game long.</p>
        </Row>

        <Row label="Lives" value={"❤️".repeat(s.lives)}>
          <div className="flex gap-1.5">
            {Array.from({ length: SETTING_LIMITS.lives.max }, (_, i) => i + 1).map((n) => (
              <button
                key={n}
                type="button"
                disabled={!isHost}
                onClick={() => actions.updateSettings({ lives: n })}
                className={`flex-1 rounded-xl py-2 font-display font-semibold transition ${n === s.lives ? "bg-sun text-ink" : "bg-white/10"} disabled:cursor-default`}
              >
                {n}
              </button>
            ))}
          </div>
        </Row>
      </section>

      {error && <p className="rounded-xl bg-berry/20 px-3 py-2 text-center text-sm">{error}</p>}
      </div>

      <div className="sticky bottom-0 z-20 -mx-4 flex flex-col gap-2 border-t border-white/10 bg-night/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-16px_28px_rgba(21,19,46,0.95)] backdrop-blur-md">
        {isHost ? (
          <>
            <button
              type="button"
              className={`${allReady || connected < MIN_PLAYERS ? btn.primary : btn.secondary} w-full`}
              onClick={start}
              disabled={connected < MIN_PLAYERS}
            >
              {connected < MIN_PLAYERS || allReady ? "Start game" : "Start anyway"}
            </button>
            <p className="text-center text-xs text-cream/55">
              {connected < MIN_PLAYERS
                ? `Need ${MIN_PLAYERS} trainers to start — invite a friend or add a test bot.`
                : allReady
                  ? "Everyone's ready. Everyone gets 10 seconds to read the first prompt."
                  : `${readyCount}/${connected} ready — start without waiting, or wait for checkmarks.`}
            </p>
          </>
        ) : watching ? (
          <p className={`${card} py-4 text-center text-sm text-cream/80`}>Waiting for a seat — you sit when someone leaves.</p>
        ) : (
          <>
            <button
              type="button"
              aria-pressed={iAmReady}
              className={`${iAmReady ? btn.secondary : btn.primary} w-full`}
              onClick={async () => setError(await actions.setReady(!iAmReady))}
            >
              {iAmReady ? "Not ready" : "I'm ready"}
            </button>
            <p className="text-center text-xs text-cream/55">
              {iAmReady ? "You're ready — waiting for the host to start." : "Tap Ready so the host knows you're here."}
            </p>
          </>
        )}
      </div>
    </div>
  );
}

function MascotPicker({
  mine,
  taken,
  onPick,
}: {
  mine: MascotId;
  taken: Partial<Record<MascotId, string>>;
  onPick: (id: MascotId) => void;
}) {
  return (
    <div className="mt-4 flex flex-col gap-2 border-t border-white/10 pt-3">
      <p className="text-xs font-bold uppercase tracking-wider text-cream/60">{"That's your guy"}</p>
      <p className="text-xs text-cream/50">Pick a Pokémon so friends can spot you on the pedestals. Taken ones stay with whoever claimed them.</p>
      <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6">
        {MASCOTS.map((m) => {
          const owner = taken[m.id];
          const mineNow = m.id === mine;
          const locked = Boolean(owner);
          return (
            <button
              key={m.id}
              type="button"
              disabled={locked}
              title={locked ? `${m.name} · ${owner}` : m.name}
              onClick={() => onPick(m.id)}
              className={`flex flex-col items-center rounded-xl px-1 py-1.5 transition disabled:cursor-default ${
                mineNow
                  ? "bg-sun/20 ring-2 ring-sun"
                  : locked
                    ? "bg-white/[0.03] opacity-45"
                    : "bg-white/[0.06] ring-1 ring-white/10 hover:bg-white/10"
              }`}
            >
              <span className="h-12 w-12">
                <MascotSprite mascot={m.id} alt={m.name} className="h-full w-full" />
              </span>
              <span className="mt-0.5 w-full truncate text-center text-[10px] font-semibold leading-tight text-cream/80">
                {mineNow ? "You" : owner ?? m.name}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Row({ label, value, children }: { label: string; value: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="font-semibold">{label}</span>
        <span className="font-display font-semibold text-sun">{value}</span>
      </div>
      {children}
    </div>
  );
}

