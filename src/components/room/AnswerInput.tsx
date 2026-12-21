"use client";

import { useEffect, useRef, useState } from "react";

export type Feedback = { kind: "ok" | "dup" | "bad"; text: string; id: number };

const FEEDBACK_STYLE: Record<Feedback["kind"], string> = {
  ok: "bg-leaf text-ink",
  dup: "bg-sun text-ink",
  bad: "bg-berry text-white",
};

/**
 * The answer box. You can type at any time while you're still in the game, so your answer is
 * ready when the turn reaches you. Nothing leaves your device until it's your turn: pressing
 * Enter early just *queues* the answer, and it's sent the moment your turn starts.
 * Parent remounts this (via `key`) on each new prompt, which clears any half-typed answer.
 */
export function AnswerInput({
  canType,
  myTurn,
  onSubmit,
  onTyping,
  shake,
  feedback,
  placeholder,
  waitingPlaceholder,
}: {
  /** Still in the game and a prompt is up: the box accepts typing. */
  canType: boolean;
  /** It's this player's turn: answers actually count. */
  myTurn: boolean;
  onSubmit: (text: string) => void;
  onTyping: (text: string) => void;
  /** Bump to shake the field (wrong answer). */
  shake: number;
  feedback: Feedback | null;
  placeholder: string;
  waitingPlaceholder: string;
}) {
  const [value, setValue] = useState("");
  const [queued, setQueued] = useState(false);
  const [wasMyTurn, setWasMyTurn] = useState(myTurn);
  const ref = useRef<HTMLInputElement>(null);
  const wrapRef = useRef<HTMLFormElement>(null);
  const lastTyping = useRef(0);
  // Latest values for the turn-start effect, which must not re-run as you type.
  const valueRef = useRef("");
  const queuedRef = useRef(false);

  // Your turn ended (answered or timed out): start the next wait with a clean box.
  // Your turn starting leaves the text alone, so a pre-typed answer is ready to send.
  if (wasMyTurn !== myTurn) {
    setWasMyTurn(myTurn);
    // The queued answer is sent by the effect below as the turn starts, so the flag is spent
    // either way. If the turn ended, the box also starts empty for the next wait.
    setQueued(false);
    if (!myTurn) setValue("");
  }

  const update = (next: string) => {
    valueRef.current = next;
    setValue(next);
    // Editing a queued answer cancels the queue so it never sends something you've changed.
    if (queuedRef.current) {
      queuedRef.current = false;
      setQueued(false);
    }
  };

  useEffect(() => {
    if (!myTurn) {
      valueRef.current = "";
      queuedRef.current = false;
      return;
    }
    ref.current?.focus({ preventScroll: true });
    const text = valueRef.current;
    if (!text.trim()) return;
    if (queuedRef.current) {
      queuedRef.current = false;
      onSubmit(text);
    } else {
      // Pre-typed but not queued: let everyone watch it appear, like live typing.
      onTyping(text);
    }
    // Only react to the turn starting or ending, not to every keystroke or new callback.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myTurn]);

  useEffect(() => {
    if (!shake) return;
    wrapRef.current?.animate(
      [
        { transform: "translateX(0)" },
        { transform: "translateX(-10px)" },
        { transform: "translateX(9px)" },
        { transform: "translateX(-6px)" },
        { transform: "translateX(4px)" },
        { transform: "translateX(0)" },
      ],
      { duration: 380, easing: "ease-out" },
    );
    ref.current?.select();
  }, [shake]);

  const hint = queued
    ? "✓ Queued: sends the moment your turn starts"
    : !myTurn && value.trim()
      ? "Press Enter to queue it for your turn"
      : "";

  return (
    <form
      ref={wrapRef}
      className="relative"
      onSubmit={(e) => {
        e.preventDefault();
        if (!canType || !value.trim()) return;
        if (myTurn) {
          onSubmit(value);
        } else {
          queuedRef.current = true;
          setQueued(true);
        }
      }}
    >
      {feedback && (
        <div
          key={feedback.id}
          className={`absolute -top-9 left-1/2 z-10 -translate-x-1/2 animate-rise whitespace-nowrap rounded-full px-3 py-1 text-sm font-bold shadow-lg ${FEEDBACK_STYLE[feedback.kind]}`}
        >
          {feedback.text}
        </div>
      )}
      <div className="flex gap-2">
        <input
          ref={ref}
          value={value}
          disabled={!canType}
          onChange={(e) => {
            update(e.target.value);
            // Only the player whose turn it is broadcasts a typing preview.
            if (!myTurn) return;
            const now = performance.now();
            if (now - lastTyping.current > 120) {
              lastTyping.current = now;
              onTyping(e.target.value);
            }
          }}
          placeholder={myTurn ? placeholder : waitingPlaceholder}
          maxLength={40}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint={myTurn ? "send" : "done"}
          className={`min-w-0 flex-1 rounded-2xl px-4 py-4 text-lg font-semibold outline-none ring-4 placeholder:text-ink/35 disabled:bg-white/10 disabled:text-cream/50 disabled:placeholder:text-cream/40 ${
            myTurn
              ? "animate-turn-ring bg-white text-ink ring-sun/80"
              : queued
                ? "bg-white text-ink ring-leaf/70"
                : "bg-white/90 text-ink ring-sky/0 transition focus:ring-sky/50"
          }`}
        />
        <button
          type="submit"
          disabled={!canType || !value.trim() || (!myTurn && queued)}
          className={`min-w-[4.5rem] rounded-2xl px-4 font-display text-lg font-semibold text-white transition active:translate-y-[3px] active:shadow-none disabled:opacity-30 ${
            myTurn
              ? "bg-berry shadow-[0_4px_0_var(--color-berry-dark)]"
              : "bg-sky/80 shadow-[0_4px_0_rgba(0,0,0,0.25)]"
          }`}
        >
          {myTurn ? "Go" : queued ? "Queued" : "Queue"}
        </button>
      </div>
      <p className="h-5 pt-1 text-center text-xs font-semibold text-cream/60">{hint}</p>
    </form>
  );
}
