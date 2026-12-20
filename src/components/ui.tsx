import type { AnswerDomain, RarityTier } from "@/shared/protocol";

export const card = "rounded-3xl bg-white/[0.07] ring-1 ring-white/10 backdrop-blur-sm";

export const btn = {
  primary:
    "rounded-2xl bg-berry px-5 py-3.5 font-display text-lg font-semibold text-white shadow-[0_4px_0_var(--color-berry-dark)] transition active:translate-y-[3px] active:shadow-[0_1px_0_var(--color-berry-dark)] disabled:cursor-not-allowed disabled:opacity-40 disabled:active:translate-y-0",
  secondary:
    "rounded-2xl bg-white/10 px-5 py-3.5 font-display text-lg font-semibold text-cream ring-1 ring-white/15 transition hover:bg-white/15 active:scale-[0.98] disabled:opacity-40",
  ghost: "rounded-xl px-3 py-2 text-sm font-semibold text-cream/70 transition hover:bg-white/10 hover:text-cream",
};

export const input =
  "w-full rounded-2xl bg-white px-4 py-3.5 text-lg font-semibold text-ink placeholder:text-ink/35 outline-none ring-4 ring-transparent transition focus:ring-sun/70";

export const TIER_STYLE: Record<RarityTier, { label: string; ring: string; badge: string }> = {
  common: { label: "Common", ring: "ring-white/15", badge: "bg-white/15 text-cream" },
  uncommon: { label: "Uncommon", ring: "ring-leaf/60", badge: "bg-leaf text-ink" },
  rare: { label: "Rare", ring: "ring-sky/70", badge: "bg-sky text-ink" },
  ultra: { label: "Ultra rare", ring: "ring-sun", badge: "bg-sun text-ink" },
};

export const DOMAIN_EMOJI: Record<AnswerDomain, string> = {
  pokemon: "❓",
  move: "💥",
  ability: "✨",
  item: "🎒",
  character: "🧑",
  team: "🏴",
  place: "🏘️",
  region: "🗺️",
};

/** Generic red-and-white capture ball. Original art, not an official logo. */
export function Ball({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden>
      <circle cx="50" cy="50" r="46" fill="#fff8ec" stroke="#1d1b3a" strokeWidth="7" />
      <path d="M4 50a46 46 0 0 1 92 0z" fill="#e8414d" stroke="#1d1b3a" strokeWidth="7" strokeLinejoin="round" />
      <circle cx="50" cy="50" r="14" fill="#fff8ec" stroke="#1d1b3a" strokeWidth="7" />
      <circle cx="50" cy="50" r="5" fill="#1d1b3a" opacity="0.15" />
    </svg>
  );
}
