"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { session, useStoredNickname } from "@/lib/session";
import { unlockAudio } from "@/lib/sound";
import { getSocket } from "@/lib/socket";
import { normalizeRoomCode, sanitizeNickname } from "@/shared/protocol";
import { MuteToggle } from "./MuteToggle";
import { Ball, btn, card, input } from "./ui";

const EXAMPLES = [
  "Name a Fire-type Pokémon",
  "Name a Gym Leader from Kanto",
  "Name a first partner (starter) Pokémon",
  "Name a Pokémon that evolves by trade",
  "Name a Legendary Pokémon",
];

const HOW_TO = [
  {
    title: "Make a room, or join one",
    body: "Pick a nickname and create a room, then send friends the 4-letter code. In the lobby, claim a Pokémon so friends can spot you. You need at least two trainers (a test bot counts). Click the link late and you watch this round, then sit automatically next lobby. Solo today? The Daily pack is seven prompts, 25 seconds each.",
  },
  {
    title: "The host starts the game",
    body: "Guests tap I'm ready so the host sees checkmarks. The host chips a night (Kanto Night, Kids, Competitive, Lore only, or Everything), or opens Customize, then hits Start game (or Start anyway). Everyone gets 10 seconds to read the first prompt before turns begin.",
  },
  {
    title: "Name something that fits",
    body: "On your turn, type an answer that matches the prompt. No repeats. Wrong guesses let you keep trying until the clock runs out. You can type ahead on other people's turns and queue an answer with Enter.",
  },
  {
    title: "Don't run out of time",
    body: "A miss costs a heart. Everyone else then gets one more go at that prompt — the person who missed doesn't see it again. A second miss, or everyone else taking their turn, moves on to a new prompt.",
  },
  {
    title: "Clear the prompt, score the rare ones",
    body: "A prompt clears once everyone has given enough answers — fewer on a tiny pool, up to four each on a big one — or once about 60% of the answers are found. Rarer answers score more and fill Jirachi's blessing bar; a full bar grants an extra life.",
  },
  {
    title: "Last trainer standing wins",
    body: "Lose all your hearts and you're out. The last trainer still standing wins the party.",
  },
];

export function HomeScreen({ children }: { children?: ReactNode }) {
  const router = useRouter();
  const stored = useStoredNickname();
  const [typed, setTyped] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nickname = typed ?? stored ?? "";
  const cleanName = sanitizeNickname(nickname);

  const create = () => {
    unlockAudio();
    if (!cleanName) return setError("Pick a nickname first.");
    setBusy(true);
    setError(null);
    session.setNickname(cleanName);
    getSocket()
      .timeout(6000)
      .emit("createRoom", { nickname: cleanName, mascot: session.mascot() }, (err, res) => {
        setBusy(false);
        if (err) return setError("Can't reach the game server. Is it running? (npm run dev starts it on port 3001)");
        if (!res.ok) return setError(res.error);
        session.setToken(res.code, res.token);
        router.push(`/room/${res.code}`);
      });
  };

  const join = (e: React.FormEvent) => {
    e.preventDefault();
    unlockAudio();
    const c = normalizeRoomCode(code);
    if (!cleanName) return setError("Pick a nickname first.");
    if (c.length !== 4) return setError("Room codes are 4 letters.");
    session.setNickname(cleanName);
    router.push(`/room/${c}`);
  };

  return (
    <div className="flex flex-1 flex-col gap-6">
      <div className="flex justify-end">
        <MuteToggle />
      </div>
      <header className="flex flex-col items-center gap-3 text-center">
        <Ball className="h-16 w-16 animate-float drop-shadow-[0_6px_0_rgba(0,0,0,0.25)]" />
        <h1 className="font-display text-5xl font-bold tracking-tight">
          Poké<span className="text-sun">Party</span>
        </h1>
        <p className="max-w-sm text-cream/75">
          Take turns naming answers that fit the prompt. No repeats, beat the clock, and save your hearts. Rare answers
          score big.
        </p>
      </header>

      {children}

      <section className={`${card} flex flex-col gap-4 p-5`}>
        <label className="flex flex-col gap-2">
          <span className="text-sm font-bold uppercase tracking-wider text-cream/60">Your nickname</span>
          <input
            className={input}
            value={nickname}
            onChange={(e) => setTyped(e.target.value)}
            maxLength={16}
            placeholder="e.g. Red"
            autoComplete="nickname"
            enterKeyHint="done"
          />
        </label>

        <button type="button" className={btn.primary} onClick={create} disabled={busy}>
          {busy ? "Creating…" : "Create a room"}
        </button>

        <div className="flex items-center gap-3 text-xs font-bold uppercase tracking-wider text-cream/40">
          <span className="h-px flex-1 bg-white/10" /> or join friends <span className="h-px flex-1 bg-white/10" />
        </div>

        <form onSubmit={join} className="flex gap-2">
          <input
            className={`${input} flex-1 text-center font-display text-2xl uppercase tracking-[0.35em]`}
            value={code}
            onChange={(e) => setCode(normalizeRoomCode(e.target.value))}
            placeholder="CODE"
            inputMode="text"
            autoCapitalize="characters"
            autoComplete="off"
            aria-label="Room code"
          />
          <button type="submit" className={`${btn.secondary} shrink-0`} disabled={code.length !== 4}>
            Join
          </button>
        </form>

        {error && <p className="animate-rise rounded-xl bg-berry/20 px-3 py-2 text-sm text-cream">{error}</p>}
      </section>

      <section className="flex flex-col gap-2 px-1">
        <h2 className="text-xs font-bold uppercase tracking-wider text-cream/50">Prompts like…</h2>
        <ul className="flex flex-wrap gap-2">
          {EXAMPLES.map((e) => (
            <li key={e} className="rounded-full bg-white/[0.06] px-3 py-1.5 text-sm text-cream/80 ring-1 ring-white/10">
              {e}
            </li>
          ))}
        </ul>
      </section>

      <section className={`${card} flex flex-col gap-4 p-5`}>
        <h2 className="text-sm font-bold uppercase tracking-wider text-cream/60">How to play</h2>
        <ol className="flex flex-col gap-3.5">
          {HOW_TO.map((step, i) => (
            <li key={step.title} className="flex gap-3">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-sun/20 font-display text-sm font-bold text-sun ring-1 ring-sun/40">
                {i + 1}
              </span>
              <div>
                <p className="font-display font-semibold leading-tight text-cream">{step.title}</p>
                <p className="mt-0.5 text-sm leading-snug text-cream/70">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
