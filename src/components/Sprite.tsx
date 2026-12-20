"use client";

import { useState } from "react";
import type { AnswerDomain } from "@/shared/protocol";
import { DOMAIN_EMOJI } from "./ui";

export function Sprite({
  src,
  name,
  domain,
  size = 64,
}: {
  src: string | null;
  name: string;
  domain: AnswerDomain;
  size?: number;
}) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <div
        className="flex items-center justify-center rounded-full bg-white/10"
        style={{ width: size * 0.8, height: size * 0.8, fontSize: size * 0.4 }}
        aria-label={name}
      >
        {DOMAIN_EMOJI[domain]}
      </div>
    );
  }
  return (
    // Plain <img>: sprites are tiny pixel-art PNGs from the PokéAPI sprites repo; no optimization needed.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={name}
      width={size}
      height={size}
      loading="lazy"
      draggable={false}
      className="select-none [image-rendering:pixelated]"
      onError={() => setFailed(true)}
    />
  );
}
