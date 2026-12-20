"use client";

import { setMuted, useMuted } from "@/lib/sound";
import { btn } from "./ui";

export function MuteToggle() {
  const muted = useMuted();
  return (
    <button
      type="button"
      className={btn.ghost}
      onClick={() => setMuted(!muted)}
      aria-label={muted ? "Unmute sounds" : "Mute sounds"}
      title={muted ? "Unmute" : "Mute"}
    >
      {muted ? "🔇" : "🔊"}
    </button>
  );
}
