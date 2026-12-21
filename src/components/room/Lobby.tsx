"use client";

import { useState } from "react";
import type { TimedState, useRoom } from "@/lib/useRoom";
import { CATEGORIES, DIFFICULTIES, DIFFICULTY_CATEGORIES, MAX_GEN, MIN_GEN, type CategoryId } from "@/shared/categories";
import { BOT_KIND_IDS, BOT_KINDS, MAX_PLAYERS, MIN_PLAYERS, SETTING_LIMITS } from "@/shared/protocol";
import { MuteToggle } from "../MuteToggle";
import { Ball, btn, card } from "../ui";

type Actions = ReturnType<typeof useRoom>["actions"];

const REGIONS = ["", "Kanto", "Johto", "Hoenn", "Sinnoh", "Unova", "Kalos", "Alola", "Galar", "Paldea"];

export function Lobby({ state, me, actions, onLeave }: { state: TimedState; me: string; actions: Actions; onLeave: () => void }) {
  const isHost = state.hostId === me;
  const s = state.settings;
  const connected = state.players.filter((p) => p.connected).length;
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const invite = async () => {
    const url = `${window.location.origin}/room/${state.code}`;
    try {
      if (navigator.share) await navigator.share({ title: "PokéParty", text: `Join my PokéParty room ${state.code}!`, url });
      else {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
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
        <p className="text-xs font-bold uppercase tracking-widest text-cream/60">Room code</p>
        <p className="font-display text-6xl font-bold tracking-[0.25em] text-sun">{state.code}</p>
        <button type="button" className={`${btn.ghost} text-cream`} onClick={invite}>
          {copied ? "Link copied ✓" : "📨 Invite friends"}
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
              <span className={`h-2 w-2 shrink-0 rounded-full ${p.connected ? "bg-leaf" : "bg-cream/30"}`} />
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
              {p.bot && isHost && (
                <button
                  type="button"
                  aria-label={`Remove ${p.nickname}`}
                  onClick={() => actions.removeBot(p.id)}
                  className="ml-auto shrink-0 rounded-full px-1.5 text-cream/50 hover:bg-white/10 hover:text-cream"
                >
                  ✕
                </button>
              )}
            </li>
          ))}
        </ul>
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

        <Row label="Generations" value={s.gens.min === MIN_GEN && s.gens.max === MAX_GEN ? "All" : `Gen ${s.gens.min}–${s.gens.max}`}>
          <div className="flex items-center gap-2">
            <GenSelect value={s.gens.min} disabled={!isHost} onChange={(min) => actions.updateSettings({ gens: { min, max: Math.max(min, s.gens.max) } })} />
            <span className="text-cream/50">to</span>
            <GenSelect value={s.gens.max} disabled={!isHost} onChange={(max) => actions.updateSettings({ gens: { min: Math.min(max, s.gens.min), max } })} />
          </div>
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
      </section>

      {error && <p className="rounded-xl bg-berry/20 px-3 py-2 text-center text-sm">{error}</p>}
      </div>

      <div className="sticky bottom-0 z-20 -mx-4 flex flex-col gap-2 border-t border-white/10 bg-night/95 px-4 py-3 shadow-[0_-16px_28px_rgba(21,19,46,0.95)] backdrop-blur-md">
        {isHost ? (
          <>
            <button type="button" className={`${btn.primary} w-full`} onClick={start} disabled={connected < MIN_PLAYERS}>
              Start game
            </button>
            <p className="text-center text-xs text-cream/55">
              {connected < MIN_PLAYERS
                ? `Need ${MIN_PLAYERS} trainers to start — invite a friend or add a test bot.`
                : `${connected} trainers ready. Everyone gets 10 seconds to read the first prompt.`}
            </p>
          </>
        ) : (
          <div className={`${card} flex items-center justify-center gap-2 py-4 text-cream/80`}>
            <Ball className="h-5 w-5 animate-spin" /> Waiting for the host to start…
          </div>
        )}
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

function GenSelect({ value, disabled, onChange }: { value: number; disabled: boolean; onChange: (gen: number) => void }) {
  return (
    <select
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(Number(e.target.value))}
      className="flex-1 rounded-xl bg-white/10 px-3 py-2 font-semibold text-cream outline-none ring-1 ring-white/10 disabled:opacity-70 [&>option]:text-ink"
    >
      {Array.from({ length: MAX_GEN - MIN_GEN + 1 }, (_, i) => i + MIN_GEN).map((g) => (
        <option key={g} value={g}>
          Gen {g} · {REGIONS[g]}
        </option>
      ))}
    </select>
  );
}
