"use client";

import { memo, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import type { PublicPlayer } from "@/shared/protocol";
import { Hearts } from "../Hearts";
import { ArenaSprite, BOSS_ID, PLAYER_ID } from "./ArenaSprite";

export type Beam = { id: number; playerId: string };

/**
 * The room is 4:3 on wider screens (matching /arena-bg.jpg) and squarer on phones, where a 4:3 room would be
 * tiny. All positions below are % of its width / height. The SVG viewBox is AR*100 x 100 so one unit is the
 * same length on both axes.
 */
const LAYOUTS = {
  wide: { ar: 4 / 3, ring: { cx: 50, cy: 56.5, rx: 35, ry: 26.5 }, boss: { x: 50, y: 52 }, bossW: 28, pill: 68 },
  tall: { ar: 1, ring: { cx: 50, cy: 56, rx: 33, ry: 30 }, boss: { x: 50, y: 50 }, bossW: 34, pill: 69 },
};
type Layout = (typeof LAYOUTS)[keyof typeof LAYOUTS];

function useWide() {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia("(min-width: 768px)");
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia("(min-width: 768px)").matches,
    () => true,
  );
}
const AVATAR_LIFT = 5; // aim at the Magikarp, not the pedestal's middle

type Seat = { x: number; y: number };

/** Seats players round an ellipse with the local player at the bottom. */
function seatsFor(players: PublicPlayer[], me: string, RING: Layout["ring"]): Seat[] {
  const n = Math.max(players.length, 1);
  const myIdx = Math.max(0, players.findIndex((p) => p.id === me));
  return players.map((_, i) => {
    const a = Math.PI / 2 + ((i - myIdx) * 2 * Math.PI) / n;
    return { x: RING.cx + RING.rx * Math.cos(a), y: RING.cy + RING.ry * Math.sin(a) };
  });
}

const BUBBLES = [
  { left: 12, size: 6, delay: 0, dur: 11 },
  { left: 27, size: 9, delay: 4, dur: 13 },
  { left: 41, size: 5, delay: 7, dur: 10 },
  { left: 58, size: 7, delay: 2, dur: 12 },
  { left: 73, size: 10, delay: 5, dur: 14 },
  { left: 88, size: 6, delay: 8, dur: 11 },
];

function chargeColor(charge: number) {
  if (charge < 0.5) return "#4ade80";
  if (charge < 0.8) return "#facc15";
  return "#f87171";
}

// Hexagonal stone pedestal: a mossy top face over a brick-lined front.
const TOP_FACE = "[clip-path:polygon(15%_0,85%_0,100%_50%,85%_100%,15%_100%,0_50%)]";
const FRONT_FACE = "[clip-path:polygon(0_0,100%_0,100%_66%,85%_100%,15%_100%,0_66%)]";
const BRICKS: CSSProperties = {
  backgroundImage: [
    "linear-gradient(rgba(0,0,0,0.28) 1px, transparent 1px)",
    "linear-gradient(90deg, rgba(0,0,0,0.22) 1px, transparent 1px)",
    "linear-gradient(90deg, #1b3a4f 0 15%, #27506a 15% 85%, #1b3a4f 85% 100%)",
  ].join(", "),
  backgroundSize: "100% 34%, 22% 100%, 100% 100%",
};

type PedestalProps = {
  player: PublicPlayer;
  seat: Seat;
  width: number;
  isMe: boolean;
  active: boolean;
  charge: number;
  hit: boolean;
  breaking: boolean;
  maxLives: number;
  index: number;
};

const Pedestal = memo(function Pedestal({ player: p, seat, width, isMe, active, charge, hit, breaking, maxLives, index }: PedestalProps) {
  const color = chargeColor(charge);
  return (
    <div
      className="absolute -translate-x-1/2 -translate-y-1/2"
      style={{ left: `${seat.x}%`, top: `${seat.y}%`, width: `${width}%`, zIndex: 10 + Math.round(seat.y / 12) }}
    >
      <div className={`flex flex-col items-center ${hit ? "animate-hit" : ""}`}>
        {/* The Magikarp */}
        <div className={`relative z-10 -mb-[27%] aspect-square w-[62%] transition-transform duration-300 ${active ? "scale-110" : ""}`}>
          {active && (
            <svg viewBox="0 0 100 100" className="pointer-events-none absolute -inset-[10%] z-10 h-[120%] w-[120%] -rotate-90 animate-target">
              <circle cx="50" cy="50" r="46" fill="none" stroke="rgba(0,0,0,0.5)" strokeWidth="6" />
              <circle
                cx="50"
                cy="50"
                r="46"
                fill="none"
                stroke={color}
                strokeWidth="5"
                strokeLinecap="round"
                pathLength={100}
                strokeDasharray="100"
                strokeDashoffset={Math.min(100, charge * 100)}
              />
            </svg>
          )}
          <div className={p.eliminated ? "h-full w-full animate-ko" : "h-full w-full animate-bob"} style={{ animationDelay: `${index * -0.7}s` }}>
            <ArenaSprite id={PLAYER_ID} alt={p.nickname} fallback="🐟" className={`h-full w-full ${seat.x < 47 ? "-scale-x-100" : ""}`} />
          </div>
          {p.bot && (
            <span className="absolute -right-2 top-0 z-10 text-[11px] md:text-sm" title={`${p.bot} bot`}>
              🤖
            </span>
          )}
        </div>

        {/* The pedestal */}
        <div className={`w-full ${active ? "drop-shadow-[0_0_8px_rgba(248,113,113,0.9)]" : "drop-shadow-[0_4px_4px_rgba(0,0,0,0.5)]"} ${p.eliminated ? "brightness-50" : ""}`}>
          <div
            className={`aspect-[3.3/1] w-full ${TOP_FACE} ${
              active
                ? "bg-gradient-to-b from-red-300 via-red-500 to-red-800"
                : "bg-gradient-to-b from-[#7fb5a0] via-[#468a80] to-[#2f6a6e]"
            }`}
          />
          <div className={`-mt-px aspect-[5.2/1] w-full ${FRONT_FACE}`} style={BRICKS} />
        </div>

        <p
          className={`mt-0.5 w-[140%] truncate text-center font-pixel text-[10px] font-semibold leading-tight [text-shadow:0_1px_2px_#000,0_0_6px_#000] md:text-[13px] ${
            isMe ? "text-sun" : "text-white"
          }`}
        >
          {p.nickname}
          {!p.connected && !p.eliminated && " 📵"}
        </p>
        <div className="flex h-4 items-center justify-center gap-1 whitespace-nowrap font-pixel text-[9px] text-slate-100/90 [text-shadow:0_1px_2px_#000] md:text-[11px]">
          {p.eliminated ? (
            <span className="text-slate-300/70">fainted</span>
          ) : (
            <>
              <Hearts lives={p.lives} max={maxLives} breaking={breaking} compact />
              <span className="tabular-nums">{p.points}</span>
            </>
          )}
        </div>
      </div>
    </div>
  );
});

/**
 * The room: Magikarp on stone pedestals round a Gyarados. The Gyarados locks onto whoever's turn it is,
 * charging up as their timer drains and, when time runs out, fires Hyper Beam at them.
 */
export function Arena({
  players,
  me,
  maxLives,
  activeId,
  charge,
  beam,
  breakingId,
  center,
  prompt,
}: {
  players: PublicPlayer[];
  me: string;
  maxLives: number;
  activeId: string | null;
  /** 0..1, how far through the active player's timer we are. */
  charge: number;
  beam: Beam | null;
  breakingId: string | null;
  /** Status readout under the Gyarados (whose turn, seconds left, ...). */
  center: ReactNode;
  /** The prompt panel, overlaid on the top of the room on wider screens. */
  prompt?: ReactNode;
}) {
  const wide = useWide();
  const { ar: AR, ring, boss: BOSS, bossW, pill } = wide ? LAYOUTS.wide : LAYOUTS.tall;
  const VIEW_W = 100 * AR;
  const seats = seatsFor(players, me, ring);
  const idxOf = (id: string | null) => (id == null ? -1 : players.findIndex((p) => p.id === id));
  const aim = idxOf(beam?.playerId ?? activeId);
  const target = aim >= 0 ? { x: seats[aim].x, y: seats[aim].y - AVATAR_LIFT } : null;
  const pedestalWidth = wide ? (players.length > 6 ? 12.5 : 14.5) : players.length > 6 ? 14 : 17.5;

  // The Gyarados leans toward its target as the charge builds, and faces it.
  let lean = "translate(0%, 0%)";
  let facing = 1; // the sprite faces left by default
  if (target) {
    const dx = (target.x - BOSS.x) * AR;
    const dy = target.y - BOSS.y;
    const len = Math.hypot(dx, dy) || 1;
    const k = (activeId ? charge : 0.6) * 9;
    lean = `translate(${(dx / len) * k}%, ${(dy / len) * k}%)`;
    facing = dx > 4 ? -1 : 1;
  }
  const firing = beam != null;
  const bulge = firing ? 1.08 : 1 + charge * 0.06;
  const glow = activeId && !firing ? charge : 0;
  // The beam leaves from the mouth, which is on the side the Gyarados is facing.
  const mouth = { x: BOSS.x - facing * 7, y: BOSS.y + 4 };
  const u = (pct: number) => pct * AR; // % of width -> SVG units

  return (
    <div className="relative left-1/2 w-[min(96vw,60rem)] -translate-x-1/2">
      <div
        className={`relative w-full select-none overflow-hidden rounded-3xl border-2 border-teal-300/30 bg-[#04141f] bg-cover bg-center shadow-[0_0_40px_rgba(20,184,166,0.2)] ${
          firing ? "animate-arena-shake" : ""
        }`}
        style={{ backgroundImage: "url(/arena-bg.jpg)", aspectRatio: AR }}
      >
        {/* Soft vignette keeps the edges moody and the foreground readable. */}
        <div className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(ellipse at 50% 55%, transparent 55%, rgba(0,8,16,0.55) 100%)" }} />
        {BUBBLES.map((b, i) => (
          <span
            key={i}
            className="pointer-events-none absolute -bottom-4 animate-bubble rounded-full border border-cyan-100/40 bg-cyan-100/10"
            style={{ left: `${b.left}%`, width: b.size, height: b.size, animationDelay: `${-b.delay}s`, animationDuration: `${b.dur}s` }}
          />
        ))}

        {/* The rune circle on the floor heats up as the Gyarados charges. */}
        <div
          className="pointer-events-none absolute z-[4] aspect-[1.75/1] w-[44%] -translate-x-1/2 -translate-y-1/2 rounded-full mix-blend-screen transition-opacity duration-200"
          style={{
            left: "50%",
            top: "67%",
            opacity: glow === 0 ? 0.25 : 0.3 + glow * 0.7,
            background: glow === 0 ? "radial-gradient(ellipse, rgba(45,212,191,0.25), transparent 70%)" : "radial-gradient(ellipse, rgba(251,146,60,0.75), rgba(239,68,68,0.35) 50%, transparent 72%)",
          }}
        />
        <div className="pointer-events-none absolute z-[5] aspect-[4/1] w-[22%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-black/40 blur-md" style={{ left: "50%", top: "66%" }} />

        {/* Players */}
        {players.map((p, i) => (
          <Pedestal
            key={p.id}
            player={p}
            seat={seats[i]}
            width={pedestalWidth}
            isMe={p.id === me}
            active={p.id === activeId && !firing}
            charge={p.id === activeId ? charge : 0}
            hit={beam?.playerId === p.id}
            breaking={breakingId === p.id}
            maxLives={maxLives}
            index={i}
          />
        ))}

        {/* Charge glow behind the Gyarados */}
        <div
          className="pointer-events-none absolute z-[21] aspect-square -translate-x-1/2 -translate-y-1/2 rounded-full transition-[width,opacity] duration-200"
          style={{
            left: `${BOSS.x}%`,
            top: `${BOSS.y}%`,
            width: `${14 + glow * 26}%`,
            opacity: glow === 0 ? 0 : 0.15 + glow * 0.6,
            background: "radial-gradient(circle, rgba(255,255,255,0.9) 0%, rgba(253,224,71,0.7) 22%, rgba(249,115,22,0.45) 50%, transparent 72%)",
          }}
        />

        {/* The Gyarados */}
        <div
          className="absolute z-[22] aspect-square transition-transform duration-300 ease-out"
          style={{ left: `${BOSS.x}%`, top: `${BOSS.y}%`, width: `${bossW}%`, transform: `translate(-50%, -50%) ${lean} scale(${facing * bulge}, ${bulge})` }}
        >
          <div className={charge > 0.75 && activeId && !firing ? "animate-jitter" : ""}>
            <div className="animate-bob" style={{ filter: `drop-shadow(0 0 ${3 + glow * 14}px rgba(251,146,60,${0.15 + glow * 0.7}))` }}>
              <ArenaSprite id={BOSS_ID} alt="Gyarados" fallback="🐉" className="aspect-square w-full" />
            </div>
          </div>
        </div>

        {/* Targeting line + Hyper Beam */}
        <svg viewBox={`0 0 ${VIEW_W} 100`} className="pointer-events-none absolute inset-0 z-30 h-full w-full">
          <defs>
            <filter id="beam-glow" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="1.6" />
            </filter>
          </defs>
          {target && activeId && !firing && (
            <line
              x1={u(mouth.x)}
              y1={mouth.y}
              x2={u(target.x)}
              y2={target.y}
              stroke={chargeColor(charge)}
              strokeWidth={0.5 + charge * 0.7}
              strokeDasharray="2 3"
              strokeLinecap="round"
              opacity={0.3 + charge * 0.65}
              className="animate-dash"
            />
          )}
          {beam && target && (
            <g key={beam.id}>
              {[
                { w: 8, c: "#fb923c", f: "url(#beam-glow)" },
                { w: 4, c: "#fde047" },
                { w: 1.6, c: "#ffffff" },
              ].map((l, i) => (
                <line
                  key={i}
                  x1={u(mouth.x)}
                  y1={mouth.y}
                  x2={u(target.x)}
                  y2={target.y}
                  stroke={l.c}
                  strokeWidth={l.w}
                  strokeLinecap="round"
                  pathLength={1}
                  strokeDasharray="1"
                  filter={l.f}
                  className="animate-beam"
                />
              ))}
              <circle
                cx={u(mouth.x)}
                cy={mouth.y}
                r="6"
                fill="#fde047"
                className="animate-muzzle"
                style={{ transformBox: "fill-box", transformOrigin: "center" }}
              />
              <circle
                cx={u(target.x)}
                cy={target.y}
                r="9"
                fill="#ffffff"
                className="animate-muzzle opacity-0"
                style={{ transformBox: "fill-box", transformOrigin: "center", animationDelay: "0.15s", animationFillMode: "forwards" }}
              />
            </g>
          )}
        </svg>

        {beam && target && (
          <div
            key={`flash-${beam.id}`}
            className="pointer-events-none absolute inset-0 z-40 animate-flash"
            style={{ background: `radial-gradient(circle at ${target.x}% ${target.y}%, rgba(255,255,255,0.95), rgba(251,146,60,0.5) 30%, transparent 62%)` }}
          />
        )}

        {/* Status readout */}
        <div className="absolute left-1/2 z-[35] -translate-x-1/2 -translate-y-1/2" style={{ top: `${pill}%` }}>
          {center}
        </div>

        {/* Prompt, overlaid like a game HUD on wider screens (stacked above the room on phones). */}
        {prompt && <div className="absolute left-[17%] right-[17%] top-[2.5%] z-50 hidden md:block">{prompt}</div>}
      </div>
    </div>
  );
}
