"use client";

import { useState } from "react";
import { mascotById, type MascotId } from "@/shared/mascots";

const BASE = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon";

export const BOSS_ID = 130;
/** Jirachi, who blesses players whose blessing bar fills. */
export const JIRACHI_ID = 385;

function spriteSrcs(id: number, shiny?: boolean) {
  if (shiny) {
    return [
      `${BASE}/versions/generation-v/black-white/animated/shiny/${id}.gif`,
      `${BASE}/shiny/${id}.png`,
      `${BASE}/${id}.png`,
    ];
  }
  return [`${BASE}/versions/generation-v/black-white/animated/${id}.gif`, `${BASE}/${id}.png`];
}

/**
 * An animated Gen-5 sprite, falling back to the static sprite and then an emoji.
 * Plain <img>: these are tiny pixel-art files from the PokéAPI sprites repo.
 */
export function ArenaSprite({
  id,
  alt,
  className = "",
  fallback = "❓",
  shiny = false,
}: {
  id: number;
  alt: string;
  className?: string;
  fallback?: string;
  shiny?: boolean;
}) {
  const [stage, setStage] = useState(0);
  const srcs = spriteSrcs(id, shiny);
  if (stage >= srcs.length) {
    return (
      <span className={`flex items-center justify-center text-[2.5rem] ${className}`} role="img" aria-label={alt}>
        {fallback}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={srcs[stage]}
      alt={alt}
      draggable={false}
      className={`select-none object-contain [image-rendering:pixelated] ${className}`}
      onError={() => setStage((s) => s + 1)}
    />
  );
}

/** The Pokémon this player claimed in the lobby — that’s their guy on the pedestal. */
export function MascotSprite({
  mascot,
  alt,
  className = "",
  faceRight = false,
}: {
  mascot: MascotId;
  alt: string;
  className?: string;
  faceRight?: boolean;
}) {
  const m = mascotById(mascot);
  return (
    <ArenaSprite
      key={mascot}
      id={m.dex}
      shiny={"shiny" in m && m.shiny === true}
      alt={alt}
      fallback={m.fallback}
      className={`${className} ${faceRight ? "-scale-x-100" : ""}`}
    />
  );
}
