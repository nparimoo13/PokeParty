"use client";

import { useState } from "react";

const BASE = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon";

/** Player avatars, assigned by seat so every device agrees on who is who. */
export const AVATAR_IDS = [25, 133, 1, 4, 7, 54, 175, 39, 94, 52];
export const MAGIKARP_ID = 129;

/**
 * An animated Gen-5 sprite, falling back to the static sprite and then an emoji.
 * Plain <img>: these are tiny pixel-art files from the PokéAPI sprites repo.
 */
export function ArenaSprite({
  id,
  alt,
  className = "",
  fallback = "❓",
}: {
  id: number;
  alt: string;
  className?: string;
  fallback?: string;
}) {
  const [stage, setStage] = useState(0);
  if (stage >= 2) {
    return (
      <span className={`flex items-center justify-center text-[2.5rem] ${className}`} role="img" aria-label={alt}>
        {fallback}
      </span>
    );
  }
  const src = stage === 0 ? `${BASE}/versions/generation-v/black-white/animated/${id}.gif` : `${BASE}/${id}.png`;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      draggable={false}
      className={`select-none object-contain [image-rendering:pixelated] ${className}`}
      onError={() => setStage((s) => s + 1)}
    />
  );
}
