"use client";

import { memo, type ReactNode } from "react";
import type { PublicPlayer } from "@/shared/protocol";
import { Hearts } from "../Hearts";
import { ArenaSprite, AVATAR_IDS, MAGIKARP_ID } from "./ArenaSprite";

export type Beam = { id: number; playerId: string };

// Layout constants, in % of the (square) arena.
const RING_X = 36;
const RING_Y = 33;
const MAGIKARP = { x: 50, y: 41 };
const AVATAR_LIFT = 4; // the sprite sits a bit above the pedestal's centre

type Seat = { x: number; y: number };

/** Seats players round an ellipse with the local player at the bottom. */
function seatsFor(players: PublicPlayer[], me: string): Seat[] {
  const n = Math.max(players.length, 1);
  const myIdx = Math.max(0, players.findIndex((p) => p.id === me));
  return players.map((_, i) => {
    const a = Math.PI / 2 + ((i - myIdx) * 2 * Math.PI) / n;
    return { x: 50 + RING_X * Math.cos(a), y: 50 + RING_Y * Math.sin(a) };
  });
}

const BUBBLES = [
  { left: 8, size: 6, delay: 0, dur: 9 },
  { left: 19, size: 10, delay: 3, dur: 11 },
  { left: 31, size: 5, delay: 6, dur: 8 },
  { left: 46, size: 8, delay: 1.5, dur: 10 },
  { left: 58, size: 5, delay: 5, dur: 9 },
  { left: 70, size: 11, delay: 2.5, dur: 12 },
  { left: 82, size: 6, delay: 7, dur: 8.5 },
  { left: 92, size: 8, delay: 4, dur: 10 },
];

function chargeColor(charge: number) {
  if (charge < 0.5) return "#4ade80";
  if (charge < 0.8) return "#facc15";
  return "#f87171";
}

type PedestalProps = {
  player: PublicPlayer;
  seat: Seat;
  avatar: number;
  isMe: boolean;
  active: boolean;
  charge: number;
  hit: boolean;
  breaking: boolean;
  maxLives: number;
  index: number;
};

const Pedestal = memo(function Pedestal({ player: p, seat, avatar, isMe, active, charge, hit, breaking, maxLives, index }: PedestalProps) {
  const color = chargeColor(charge);
  return (
    <div className="absolute z-10 w-[21%] -translate-x-1/2 -translate-y-1/2" style={{ left: `${seat.x}%`, top: `${seat.y}%` }}>
      <div className={`flex flex-col items-center ${hit ? "animate-hit" : ""}`}>
        <div className={`relative aspect-square w-[80%] transition-transform duration-300 ${active ? "scale-110" : ""}`}>
          {active && (
            <svg viewBox="0 0 100 100" className="pointer-events-none absolute -inset-[8%] z-10 h-[116%] w-[116%] -rotate-90 animate-target">
              <circle cx="50" cy="50" r="46" fill="none" stroke="rgba(0,0,0,0.45)" strokeWidth="7" />
              <circle
                cx="50"
                cy="50"
                r="46"
                fill="none"
                stroke={color}
                strokeWidth="6"
                strokeLinecap="round"
                pathLength={100}
                strokeDasharray="100"
                strokeDashoffset={Math.min(100, charge * 100)}
              />
            </svg>
          )}
          <div className={p.eliminated ? "h-full w-full animate-ko" : "h-full w-full animate-bob"} style={{ animationDelay: `${index * -0.7}s` }}>
            <ArenaSprite id={avatar} alt={p.nickname} fallback="🐾" className="h-full w-full" />
          </div>
          {p.bot && (
            <span className="absolute -right-1 top-0 z-10 text-xs" title={`${p.bot} bot`}>
              🤖
            </span>
          )}
        </div>

        <div className="relative -mt-[16%] w-full">
          <div className="mx-auto h-3 w-[96%] rounded-[50%] border border-teal-100/40 bg-gradient-to-b from-teal-100/80 to-teal-400/60" />
          <div
            className={`-mt-1.5 rounded-b-lg border border-t-0 px-1 pb-0.5 pt-1.5 text-center shadow-[0_6px_10px_rgba(0,0,0,0.45)] transition-colors ${
              active ? "border-red-300/60 bg-gradient-to-b from-red-800 to-red-950" : "border-slate-900 bg-gradient-to-b from-slate-600 to-slate-800"
            }`}
          >
            <p className={`truncate font-pixel text-[11px] font-semibold leading-tight ${isMe ? "text-sun" : "text-white"}`}>
              {p.nickname}
              {!p.connected && !p.eliminated && " 📵"}
            </p>
          </div>
        </div>

        <div className="mt-1 flex h-4 items-center justify-center gap-1 whitespace-nowrap font-pixel text-[10px] text-slate-200/90">
          {p.eliminated ? (
            <span className="text-slate-300/70">fainted</span>
          ) : (
            <>
              <Hearts lives={p.lives} max={maxLives} breaking={breaking} compact />
              <span className="tabular-nums text-teal-200/80">{p.points}</span>
            </>
          )}
        </div>
      </div>
    </div>
  );
});

/**
 * The game arena: a ring of pedestals with a Magikarp in the middle. It locks onto the player whose
 * turn it is, charges up as their timer drains and, when time runs out, fires Hyper Beam at them.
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
}: {
  players: PublicPlayer[];
  me: string;
  maxLives: number;
  activeId: string | null;
  /** 0..1, how far through the active player's timer we are. */
  charge: number;
  beam: Beam | null;
  breakingId: string | null;
  /** Status readout under the Magikarp (whose turn, seconds left, ...). */
  center: ReactNode;
}) {
  const seats = seatsFor(players, me);
  const idxOf = (id: string | null) => (id == null ? -1 : players.findIndex((p) => p.id === id));
  const aim = idxOf(beam?.playerId ?? activeId);
  const target = aim >= 0 ? { x: seats[aim].x, y: seats[aim].y - AVATAR_LIFT } : null;

  // Magikarp leans toward its target as the charge builds, and faces it.
  let lean = "translate(0%, 0%)";
  let facing = 1;
  if (target) {
    const dx = target.x - MAGIKARP.x;
    const dy = target.y - MAGIKARP.y;
    const len = Math.hypot(dx, dy) || 1;
    const k = (activeId ? charge : 0.6) * 14;
    lean = `translate(${(dx / len) * k}%, ${(dy / len) * k}%)`;
    facing = dx > 4 ? -1 : 1; // the sprite faces left by default
  }
  const firing = beam != null;
  const bulge = firing ? 1.15 : 1 + charge * 0.1;
  const glow = activeId && !firing ? charge : 0;

  return (
    <div
      className={`relative mx-auto aspect-square w-full max-w-[34rem] select-none overflow-hidden rounded-3xl border-2 border-teal-300/30 shadow-[0_0_40px_rgba(20,184,166,0.18),inset_0_0_60px_rgba(0,0,0,0.6)] ${
        firing ? "animate-arena-shake" : ""
      }`}
      style={{ background: "radial-gradient(circle at 50% 42%, #0f5566 0%, #0a3345 38%, #051a28 75%, #030d17 100%)" }}
    >
      {/* Backdrop: light shafts, pillars, crystals, floor runes. */}
      <div
        className="pointer-events-none absolute inset-0 opacity-60"
        style={{ background: "repeating-linear-gradient(100deg, transparent 0 9%, rgba(125,211,252,0.07) 9% 13%, transparent 13% 22%)" }}
      />
      <div className="pointer-events-none absolute -left-[3%] top-[8%] h-[46%] w-[9%] rounded-t-xl bg-gradient-to-b from-slate-700/70 to-transparent" />
      <div className="pointer-events-none absolute -right-[3%] top-[8%] h-[46%] w-[9%] rounded-t-xl bg-gradient-to-b from-slate-700/70 to-transparent" />
      {[
        { l: "3%", t: "30%", s: "7%" },
        { l: "90%", t: "32%", s: "6%" },
        { l: "7%", t: "78%", s: "6%" },
        { l: "87%", t: "76%", s: "7%" },
      ].map((c, i) => (
        <div
          key={i}
          className="pointer-events-none absolute aspect-[2/3] animate-shimmer bg-gradient-to-b from-cyan-200 to-teal-500 [clip-path:polygon(50%_0,100%_60%,70%_100%,30%_100%,0_60%)]"
          style={{ left: c.l, top: c.t, width: c.s, animationDelay: `${i * -1.1}s` }}
        />
      ))}
      <div className="pointer-events-none absolute left-1/2 top-[44%] aspect-square w-[66%] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-dashed border-teal-300/25 animate-spin-slow" />
      <div className="pointer-events-none absolute left-1/2 top-[44%] aspect-square w-[48%] -translate-x-1/2 -translate-y-1/2 rounded-full border border-cyan-200/20 animate-spin-slower" />
      <div
        className="pointer-events-none absolute left-1/2 top-[44%] aspect-square w-[60%] -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{ background: "radial-gradient(circle, rgba(45,212,191,0.18) 0%, transparent 70%)" }}
      />
      {BUBBLES.map((b, i) => (
        <span
          key={i}
          className="pointer-events-none absolute -bottom-4 animate-bubble rounded-full border border-cyan-100/40 bg-cyan-100/10"
          style={{ left: `${b.left}%`, width: b.size, height: b.size, animationDelay: `${-b.delay}s`, animationDuration: `${b.dur}s` }}
        />
      ))}

      {/* Players */}
      {players.map((p, i) => (
        <Pedestal
          key={p.id}
          player={p}
          seat={seats[i]}
          avatar={AVATAR_IDS[i % AVATAR_IDS.length]}
          isMe={p.id === me}
          active={p.id === activeId && !firing}
          charge={p.id === activeId ? charge : 0}
          hit={beam?.playerId === p.id}
          breaking={breakingId === p.id}
          maxLives={maxLives}
          index={i}
        />
      ))}

      {/* Charge glow behind the Magikarp */}
      <div
        className="pointer-events-none absolute z-[5] aspect-square -translate-x-1/2 -translate-y-1/2 rounded-full transition-[width,opacity] duration-200"
        style={{
          left: `${MAGIKARP.x}%`,
          top: `${MAGIKARP.y}%`,
          width: `${16 + glow * 46}%`,
          opacity: glow === 0 ? 0 : 0.2 + glow * 0.75,
          background:
            "radial-gradient(circle, rgba(255,255,255,0.95) 0%, rgba(253,224,71,0.8) 22%, rgba(249,115,22,0.5) 50%, transparent 72%)",
        }}
      />

      {/* The Magikarp */}
      <div
        className="absolute z-[15] aspect-square w-[28%] transition-transform duration-300 ease-out"
        style={{ left: `${MAGIKARP.x}%`, top: `${MAGIKARP.y}%`, transform: `translate(-50%, -50%) ${lean} scale(${facing * bulge}, ${bulge})` }}
      >
        <div className={charge > 0.75 && activeId && !firing ? "animate-jitter" : ""}>
          <div className="animate-bob" style={{ filter: `drop-shadow(0 0 ${4 + glow * 14}px rgba(251,146,60,${0.25 + glow * 0.7}))` }}>
            <ArenaSprite id={MAGIKARP_ID} alt="Magikarp" fallback="🐟" className="aspect-square w-full" />
          </div>
        </div>
      </div>

      {/* Targeting line + Hyper Beam */}
      <svg viewBox="0 0 100 100" className="pointer-events-none absolute inset-0 z-20 h-full w-full">
        <defs>
          <filter id="beam-glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="1.4" />
          </filter>
        </defs>
        {target && activeId && !firing && (
          <line
            x1={MAGIKARP.x}
            y1={MAGIKARP.y}
            x2={target.x}
            y2={target.y}
            stroke={chargeColor(charge)}
            strokeWidth={0.7 + charge * 0.9}
            strokeDasharray="2 3"
            strokeLinecap="round"
            opacity={0.25 + charge * 0.65}
            className="animate-dash"
          />
        )}
        {beam && target && (
          <g key={beam.id}>
            {[
              { w: 11, c: "#fb923c", f: "url(#beam-glow)" },
              { w: 5.5, c: "#fde047" },
              { w: 2.2, c: "#ffffff" },
            ].map((l, i) => (
              <line
                key={i}
                x1={MAGIKARP.x}
                y1={MAGIKARP.y}
                x2={target.x}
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
              cx={MAGIKARP.x}
              cy={MAGIKARP.y}
              r="7"
              fill="#fde047"
              className="animate-muzzle"
              style={{ transformBox: "fill-box", transformOrigin: "center" }}
            />
            <circle
              cx={target.x}
              cy={target.y}
              r="10"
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
          className="pointer-events-none absolute inset-0 z-30 animate-flash"
          style={{ background: `radial-gradient(circle at ${target.x}% ${target.y}%, rgba(255,255,255,0.95), rgba(251,146,60,0.5) 35%, transparent 70%)` }}
        />
      )}

      {/* Status readout */}
      <div className="absolute left-1/2 top-[65%] z-[25] -translate-x-1/2 -translate-y-1/2">{center}</div>
    </div>
  );
}
