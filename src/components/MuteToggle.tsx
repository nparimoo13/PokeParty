"use client";

import { skipLofiTrack, setMuted, setVolume, unlockAudio, useMuted, useNowPlaying, useReducedMotion, useVolume } from "@/lib/sound";
import { btn } from "./ui";

export function MuteToggle({ inset = false }: { inset?: boolean }) {
  const muted = useMuted();
  const volume = useVolume();
  const reduced = useReducedMotion();
  const track = useNowPlaying();
  const silent = muted || volume === 0;

  const toggle = () => {
    unlockAudio();
    if (silent) {
      if (volume === 0) setVolume(0.7);
      setMuted(false);
    } else {
      setMuted(true);
    }
  };

  return (
    <div
      className={`flex max-w-full items-center gap-1 ${inset ? "rounded-xl bg-black/40 py-0.5 pl-0.5 pr-2 backdrop-blur-sm" : ""}`}
    >
      <button
        type="button"
        className={btn.ghost}
        onClick={toggle}
        aria-label={silent ? "Unmute sounds" : "Mute sounds"}
        title={silent ? "Unmute" : "Mute"}
      >
        {silent ? "🔇" : volume < 0.35 ? "🔉" : "🔊"}
      </button>
      <input
        type="range"
        min={0}
        max={100}
        step={1}
        value={Math.round(volume * 100)}
        aria-label="Volume"
        title={
          reduced
            ? "Volume for beeps. Looping music stays off while you prefer reduced motion."
            : "Volume"
        }
        onPointerDown={() => unlockAudio()}
        onChange={(e) => setVolume(Number(e.target.value) / 100)}
        className="volume-slider w-16 cursor-pointer sm:w-20"
      />
      {track.source === "youtube" ? (
        <a
          href={track.page}
          target="_blank"
          rel="noreferrer"
          className={`${btn.ghost} max-w-[9rem] truncate px-2 text-left text-xs`}
          title={`${track.title} — ${track.artist}. Opens the YouTube mix.`}
          onPointerDown={() => unlockAudio()}
        >
          ♫ {track.title}
        </a>
      ) : (
        <button
          type="button"
          className={`${btn.ghost} max-w-[9rem] truncate px-2 text-left text-xs`}
          title={`${track.title} — ${track.artist}. Click for the next lofi track.`}
          onClick={() => {
            unlockAudio();
            skipLofiTrack(1);
          }}
        >
          ♫ {track.title}
        </button>
      )}
    </div>
  );
}
