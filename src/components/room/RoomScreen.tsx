"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useState } from "react";
import { session, useStoredNickname } from "@/lib/session";
import { unlockAudio } from "@/lib/sound";
import { useRoom } from "@/lib/useRoom";
import { normalizeRoomCode, sanitizeNickname } from "@/shared/protocol";
import { Ball, btn, card, input } from "../ui";
import { GameView } from "./GameView";
import { Lobby } from "./Lobby";
import { Results } from "./Results";

export function RoomScreen({ params }: { params: Promise<{ code: string }> }) {
  const code = normalizeRoomCode(use(params).code);
  const stored = useStoredNickname();
  const router = useRouter();
  const { connection, connected, actions } = useRoom(code, stored ?? "");

  const leave = () => {
    actions.leave();
    router.push("/");
  };

  if (stored === null) return <Centered><Ball className="h-12 w-12 animate-spin" /></Centered>;
  if (connection.status === "needsName") return <NameForm code={code} />;
  if (connection.status === "error") {
    return (
      <Centered>
        <div className={`${card} flex max-w-sm flex-col items-center gap-4 p-6 text-center`}>
          <span className="text-4xl">😵</span>
          <p className="text-lg">{connection.error}</p>
          <div className="flex gap-2">
            {/nickname/i.test(connection.error) && (
              <button type="button" className={btn.secondary} onClick={() => session.setNickname("")}>
                Change name
              </button>
            )}
            <Link href="/" className={btn.primary}>
              Home
            </Link>
          </div>
        </div>
      </Centered>
    );
  }
  if (connection.status === "joining") {
    return (
      <Centered>
        <Ball className="h-12 w-12 animate-spin" />
        <p className="text-cream/70">Joining room {code}…</p>
      </Centered>
    );
  }

  const { state, me } = connection;
  return (
    <>
      {!connected && (
        <div className="fixed inset-x-0 top-0 z-50 bg-berry py-1.5 text-center text-sm font-bold">
          Reconnecting…
        </div>
      )}
      {state.phase === "lobby" && <Lobby state={state} me={me} actions={actions} onLeave={leave} />}
      {(state.phase === "intro" || state.phase === "turn" || state.phase === "roundOver") && (
        <GameView state={state} me={me} actions={actions} onLeave={leave} />
      )}
      {state.phase === "gameOver" && <Results state={state} me={me} actions={actions} onLeave={leave} />}
    </>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-1 flex-col items-center justify-center gap-3">{children}</div>;
}

function NameForm({ code }: { code: string }) {
  const [name, setName] = useState("");
  const clean = sanitizeNickname(name);
  return (
    <Centered>
      <form
        className={`${card} flex w-full max-w-sm flex-col gap-4 p-6`}
        onSubmit={(e) => {
          e.preventDefault();
          unlockAudio();
          if (clean) session.setNickname(clean);
        }}
      >
        <div className="text-center">
          <p className="text-sm font-bold uppercase tracking-wider text-cream/60">Joining room</p>
          <p className="font-display text-4xl font-bold tracking-[0.3em] text-sun">{code}</p>
        </div>
        <input
          className={input}
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={16}
          placeholder="Your nickname"
          autoFocus
          autoComplete="nickname"
        />
        <button type="submit" className={btn.primary} disabled={!clean}>
          Join
        </button>
      </form>
    </Centered>
  );
}
