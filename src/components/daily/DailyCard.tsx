"use client";

import Link from "next/link";
import { DAILY_PROMPT_COUNT, visibleStreak } from "@/shared/daily";
import { progressForDate, useDailySave } from "@/lib/dailySave";
import { btn, card } from "../ui";

export function DailyCardFallback() {
  return (
    <section className={`${card} flex flex-col gap-3 p-5`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold">Daily pack</h2>
          <p className="mt-0.5 text-sm text-cream/70">Seven prompts, 25 seconds each. Same seven for everyone today.</p>
        </div>
        <p className="shrink-0 rounded-full bg-sun/15 px-3 py-1 text-sm font-bold text-sun ring-1 ring-sun/40">🔥 —</p>
      </div>
      <span className={`${btn.secondary} block text-center opacity-60`}>Play today&apos;s 7</span>
    </section>
  );
}

export function DailyCard({ today }: { today: string }) {
  const save = useDailySave();
  const progress = save ? progressForDate(save, today) : null;
  const streak = save ? visibleStreak(save.streak, today) : 0;
  const done = (progress?.index ?? 0) >= DAILY_PROMPT_COUNT;
  const started = (progress?.index ?? 0) > 0;

  let cta = "Play today's 7";
  if (progress && started && !done) cta = `Continue · ${progress.index}/${DAILY_PROMPT_COUNT}`;
  else if (done) cta = "See today's run";

  return (
    <section className={`${card} flex flex-col gap-3 p-5`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold">Daily pack</h2>
          <p className="mt-0.5 text-sm text-cream/70">Seven prompts, 25 seconds each. Same seven for everyone today.</p>
        </div>
        <p className="shrink-0 rounded-full bg-sun/15 px-3 py-1 text-sm font-bold text-sun ring-1 ring-sun/40">
          🔥 {save === null ? "—" : streak}
        </p>
      </div>
      {save && save.streak.best > 0 && <p className="text-xs text-cream/55">Best streak {save.streak.best}</p>}
      <Link href="/daily" className={`${btn.secondary} block text-center`}>
        {cta}
      </Link>
    </section>
  );
}
