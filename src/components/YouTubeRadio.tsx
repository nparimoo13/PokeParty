"use client";

import { useEffect, useRef } from "react";
import { NIGHT_LOFI } from "@/lib/nightLofi";
import { attachYouTubePlayer, failYouTubeBed, unlockAudio, useYouTubeBedFailed } from "@/lib/sound";

type YtPlayer = {
  playVideo: () => void;
  pauseVideo: () => void;
  mute: () => void;
  unMute: () => void;
  setVolume: (n: number) => void;
  destroy: () => void;
};

type YtNamespace = {
  Player: new (
    el: string | HTMLElement,
    opts: {
      videoId: string;
      width?: number | string;
      height?: number | string;
      host?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (e: { target: YtPlayer }) => void;
        onStateChange?: (e: { data: number; target: YtPlayer }) => void;
        onError?: (e: { data: number }) => void;
      };
    },
  ) => YtPlayer;
};

declare global {
  interface Window {
    YT?: YtNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

function loadYouTubeApi(): Promise<YtNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  return new Promise((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      if (window.YT?.Player) resolve(window.YT);
      else reject(new Error("YouTube IFrame API missing Player"));
    };
    if (!document.querySelector("script[src='https://www.youtube.com/iframe_api']")) {
      const s = document.createElement("script");
      s.src = "https://www.youtube.com/iframe_api";
      s.async = true;
      s.onerror = () => reject(new Error("YouTube IFrame API failed to load"));
      document.head.appendChild(s);
    }
  });
}

/** Official, visible YouTube embed for the night lofi mix. Required to play that video in-app. */
export function YouTubeRadio() {
  const boxRef = useRef<HTMLDivElement>(null);
  const failed = useYouTubeBedFailed();

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const mount = document.createElement("div");
    mount.className = "h-full w-full";
    box.appendChild(mount);
    let player: YtPlayer | null = null;
    let cancelled = false;
    let ready = false;
    const readyTimer = window.setTimeout(() => {
      if (!cancelled && !ready) failYouTubeBed();
    }, 12000);

    const start = async () => {
      try {
        const YT = await loadYouTubeApi();
        if (cancelled || !mount.isConnected) return;
        player = new YT.Player(mount, {
          videoId: NIGHT_LOFI.id,
          width: 200,
          height: 113,
          host: "https://www.youtube-nocookie.com",
          playerVars: {
            autoplay: 1,
            mute: 1,
            controls: 1,
            disablekb: 0,
            fs: 0,
            modestbranding: 1,
            rel: 0,
            playsinline: 1,
            loop: 1,
            playlist: NIGHT_LOFI.id,
            origin: window.location.origin,
          },
          events: {
            onReady: (e) => {
              if (cancelled) return;
              ready = true;
              window.clearTimeout(readyTimer);
              attachYouTubePlayer(e.target);
            },
            onStateChange: (e) => {
              // 0 = ended. playlist=id should loop; restart if YouTube skips it.
              if (e.data === 0) e.target.playVideo();
            },
            onError: () => {
              if (cancelled) return;
              window.clearTimeout(readyTimer);
              failYouTubeBed();
            },
          },
        });
      } catch {
        if (!cancelled) failYouTubeBed();
      }
    };
    void start();

    return () => {
      cancelled = true;
      window.clearTimeout(readyTimer);
      attachYouTubePlayer(null);
      try {
        player?.destroy();
      } catch {
        // Player may already be gone.
      }
      mount.remove();
    };
  }, []);

  return (
    <aside
      className={`pointer-events-auto fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-[max(0.75rem,env(safe-area-inset-left))] z-40 w-[min(38vw,168px)] overflow-hidden rounded-xl bg-ink/90 shadow-lg ring-1 ring-white/15 ${failed ? "hidden" : ""}`}
      aria-hidden={failed}
      aria-label={`${NIGHT_LOFI.artist} — ${NIGHT_LOFI.title}`}
    >
      <div ref={boxRef} className="aspect-video w-full bg-black [&_iframe]:h-full [&_iframe]:w-full" />
      <a
        href={NIGHT_LOFI.page}
        target="_blank"
        rel="noreferrer"
        className="block truncate px-2 py-1 text-[10px] font-semibold text-cream/80 hover:text-cream"
        onPointerDown={() => unlockAudio()}
      >
        {NIGHT_LOFI.artist} · {NIGHT_LOFI.title}
      </a>
    </aside>
  );
}
