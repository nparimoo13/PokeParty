"use client";

import { useMusicBed } from "@/lib/sound";
import { YouTubeRadio } from "./YouTubeRadio";

/** Keeps the night lofi mix going until a turn's last 3s asks for tense. */
export function SiteMusic() {
  useMusicBed("city");
  return <YouTubeRadio />;
}
