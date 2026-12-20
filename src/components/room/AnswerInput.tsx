"use client";

import { useEffect, useRef, useState } from "react";

export type Feedback = { kind: "ok" | "dup" | "bad"; text: string; id: number };

const FEEDBACK_STYLE: Record<Feedback["kind"], string> = {
  ok: "bg-leaf text-ink",
  dup: "bg-sun text-ink",
  bad: "bg-berry text-white",
};

export function AnswerInput({
  enabled,
  onSubmit,
  onTyping,
  shake,
  feedback,
  placeholder,
}: {
  enabled: boolean;
  onSubmit: (text: string) => void;
  onTyping: (text: string) => void;
  /** Bump to shake the field (wrong answer). */
  shake: number;
  feedback: Feedback | null;
  placeholder: string;
}) {
  const [value, setValue] = useState("");
  const [wasEnabled, setWasEnabled] = useState(enabled);
  const ref = useRef<HTMLInputElement>(null);
  const wrapRef = useRef<HTMLFormElement>(null);
  const lastTyping = useRef(0);

  // Clear the field whenever the turn starts or ends.
  if (wasEnabled !== enabled) {
    setWasEnabled(enabled);
    setValue("");
  }

  useEffect(() => {
    if (enabled) ref.current?.focus({ preventScroll: true });
  }, [enabled]);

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

  return (
    <form
      ref={wrapRef}
      className="relative"
      onSubmit={(e) => {
        e.preventDefault();
        if (enabled && value.trim()) onSubmit(value);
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
          disabled={!enabled}
          onChange={(e) => {
            setValue(e.target.value);
            const now = performance.now();
            if (now - lastTyping.current > 120) {
              lastTyping.current = now;
              onTyping(e.target.value);
            }
          }}
          placeholder={placeholder}
          maxLength={40}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="send"
          className="min-w-0 flex-1 rounded-2xl bg-white px-4 py-4 text-lg font-semibold text-ink outline-none ring-4 ring-sun/0 transition placeholder:text-ink/35 focus:ring-sun/70 disabled:bg-white/10 disabled:text-cream/50 disabled:placeholder:text-cream/40"
        />
        <button
          type="submit"
          disabled={!enabled || !value.trim()}
          className="rounded-2xl bg-berry px-5 font-display text-lg font-semibold text-white shadow-[0_4px_0_var(--color-berry-dark)] transition active:translate-y-[3px] active:shadow-none disabled:opacity-30"
        >
          Go
        </button>
      </div>
    </form>
  );
}
