"use client";

import { memo, type CSSProperties, type ReactNode } from "react";
import { useBoxSize } from "@/lib/useBoxSize";
import { BLESSING_THRESHOLD, type PublicPlayer } from "@/shared/protocol";
import { Hearts } from "../Hearts";
import { ArenaSprite, BOSS_ID, JIRACHI_ID, MascotSprite } from "./ArenaSprite";

export type Beam = { id: number; playerId: string };
export type UltraFlash = { id: number };

/** How long the ULTRA stamp stays on the arena. Keep in sync with --animate-ultra-stamp. */
export const ULTRA_FLASH_MS = 1050;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

// /arena-bg.jpg is 4:3, and its rune circle is centred at (50%, 67%) of the image.
const BG_AR = 4 / 3;
const RUNE = { y: 0.67, w: 0.42 };

/**
 * Cover the screen with the background, zooming in a little if that lets the rune circle sit under
 * the Gyarados (a plain "cover" would leave it too low on tall phone screens and too high on wide ones).
 */
function layoutBackground(W: number, H: number, floorY: number) {
  // Fit the picture to the screen height, so the pillars, stairs and corner rocks all stay in
  // frame. On wide screens the sides get a soft, dimmed extension (see the Stage markup); on
  // narrow ones the middle of the picture is shown. A touch of zoom lets the rune circle sit
  // nearer the Gyarados.
  let best = { h: H, offY: 0, err: Infinity };
  for (const zoom of [1, 1.05, 1.1, 1.15, 1.2, 1.25]) {
    const h = H * zoom;
    const offY = clamp(floorY - RUNE.y * h, H - h, 0);
    const err = Math.abs(offY + RUNE.y * h - floorY);
    if (err < best.err) best = { h, offY, err };
    if (err < 6) break;
  }
  const w = best.h * BG_AR;
  return {
    w,
    h: best.h,
    offX: (W - w) / 2,
    offY: best.offY,
    runeY: best.offY + RUNE.y * best.h,
    runeW: RUNE.w * w,
  };
}

type Seat = { x: number; y: number };

// π/2 is 6 o'clock (the local player). With 2–3 seats a regular ellipse puts someone
// at 12 o'clock, on the Gyarados; those rooms keep everyone on the front of the ring.
const TWO_SEAT_SPREAD = (60 * Math.PI) / 180;
const THREE_SEAT_DIP = (22 * Math.PI) / 180;

function seatAngles(n: number): number[] {
  if (n <= 1) return [Math.PI / 2];
  if (n === 2) return [Math.PI / 2 + TWO_SEAT_SPREAD, Math.PI / 2 - TWO_SEAT_SPREAD];
  if (n === 3) return [Math.PI / 2, Math.PI - THREE_SEAT_DIP, THREE_SEAT_DIP];
  return Array.from({ length: n }, (_, i) => Math.PI / 2 + (i * 2 * Math.PI) / n);
}

/** Seats players round an ellipse with the local player at the bottom (or front-left in a duo). */
function seatsFor(players: PublicPlayer[], me: string, cx: number, cy: number, rx: number, ry: number): Seat[] {
  const n = Math.max(players.length, 1);
  const myIdx = Math.max(0, players.findIndex((p) => p.id === me));
  const angles = seatAngles(n);
  return players.map((_, i) => {
    const a = angles[(i - myIdx + n) % n];
    return { x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) };
  });
}

const BUBBLES = [
  { left: 6, size: 6, delay: 0, dur: 13 },
  { left: 16, size: 10, delay: 4, dur: 15 },
  { left: 29, size: 5, delay: 7, dur: 12 },
  { left: 43, size: 8, delay: 2, dur: 14 },
  { left: 57, size: 5, delay: 9, dur: 13 },
  { left: 68, size: 11, delay: 5, dur: 16 },
  { left: 80, size: 6, delay: 11, dur: 12 },
  { left: 92, size: 9, delay: 3, dur: 15 },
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
  /** Pedestal width in px; everything on it scales from this. */
  unit: number;
  faceRight: boolean;
  isMe: boolean;
  active: boolean;
  charge: number;
  hit: boolean;
  breaking: boolean;
  maxLives: number;
  index: number;
  /** Correct answers this player has given to the current prompt. */
  done: number;
  /** How many correct answers this player needs on this prompt. */
  needed: number;
  /** They skipped the current prompt. */
  skipped: boolean;
};

const Pedestal = memo(function Pedestal({
  player: p,
  seat,
  unit,
  faceRight,
  isMe,
  active,
  charge,
  hit,
  breaking,
  maxLives,
  index,
  done,
  needed,
  skipped,
}: PedestalProps) {
  const color = chargeColor(charge);
  const nameSize = clamp(unit * 0.085, 10, 15);
  const rowSize = clamp(unit * 0.07, 9, 13);
  const pip = isMe ? clamp(unit * 0.1, 10, 18) : clamp(unit * 0.045, 4, 9);
  return (
    <div
      className="absolute -translate-x-1/2 -translate-y-1/2"
      style={{ left: seat.x, top: seat.y, width: unit, zIndex: 10 + Math.round(seat.y / 40) }}
    >
      <div className={`flex flex-col items-center ${hit ? "animate-hit" : ""}`}>
        {/* This player's guy — a unique Pokémon they claimed in the lobby. */}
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
            <MascotSprite mascot={p.mascot} alt={p.nickname} faceRight={faceRight} className="h-full w-full" />
          </div>
          {p.bot && (
            <span className="absolute -right-[10%] top-0 z-10" style={{ fontSize: nameSize }} title={`${p.bot} bot`}>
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
          <div className={`-mt-px flex aspect-[5.2/1] w-full items-center justify-center ${FRONT_FACE}`} style={{ ...BRICKS, gap: pip * (isMe ? 0.45 : 0.7) }}>
            {skipped ? (
              <span className="font-pixel font-semibold leading-none tracking-widest text-amber-300" style={{ fontSize: clamp(unit * 0.07, 8, 12) }}>
                SKIP
              </span>
            ) : (
              // One pip per answer needed to clear the prompt; they light up as the player scores.
              // Your own pips are much larger so you can read your progress at a glance.
              Array.from({ length: needed }, (_, i) => (
                <span
                  key={i}
                  className={`rounded-full ${i < done ? "bg-cyan-200 shadow-[0_0_8px_#67e8f9]" : "bg-slate-300/30 ring-1 ring-black/30"}`}
                  style={{ width: pip, height: pip }}
                />
              ))
            )}
          </div>
        </div>

        <p
          className={`mt-0.5 w-[150%] truncate text-center font-pixel font-semibold leading-tight [text-shadow:0_1px_2px_#000,0_0_6px_#000] ${
            isMe ? "text-sun" : "text-white"
          }`}
          style={{ fontSize: nameSize }}
        >
          {p.nickname}
          {!p.connected && !p.eliminated && " 📵"}
        </p>
        <div
          className="flex items-center justify-center gap-1 whitespace-nowrap font-pixel leading-none text-slate-100/90 [text-shadow:0_1px_2px_#000]"
          style={{ fontSize: rowSize, height: rowSize + 6 }}
        >
          {p.eliminated ? (
            <span className="text-slate-300/70">fainted</span>
          ) : (
            <>
              <Hearts lives={p.lives} max={maxLives} breaking={breaking} compact />
              <span className="tabular-nums">{p.points}</span>
            </>
          )}
        </div>
        {/* Jirachi's blessing bar: fills with the points you score; when it's full you get a life. */}
        <div
          className={`mt-0.5 overflow-hidden rounded-full bg-black/55 ring-1 ring-black/40 ${p.eliminated ? "invisible" : ""}`}
          style={{ width: unit * 0.6, height: clamp(unit * 0.045, 4, 7) }}
          title={`Jirachi's blessing: ${p.blessing} / ${BLESSING_THRESHOLD}`}
        >
          <div
            className={`h-full rounded-full bg-gradient-to-r from-amber-400 to-yellow-100 transition-[width] duration-500 ${p.blessing >= BLESSING_THRESHOLD ? "animate-pulse" : ""}`}
            style={{ width: `${Math.min(100, (p.blessing / BLESSING_THRESHOLD) * 100)}%` }}
          />
        </div>
      </div>
    </div>
  );
});

const SPARKLES = [
  { x: -0.55, y: -0.5, d: 0.0 },
  { x: 0.5, y: -0.6, d: 0.15 },
  { x: -0.7, y: 0.05, d: 0.3 },
  { x: 0.72, y: 0.0, d: 0.1 },
  { x: -0.3, y: -0.85, d: 0.4 },
  { x: 0.25, y: -0.9, d: 0.25 },
];

/** Jirachi flies in, blesses the Magikarp with a glow of light, and drifts off. */
function Blessing({ seat, unit, W }: { seat: Seat; unit: number; W: number }) {
  const side = seat.x < W / 2 ? 1 : -1; // arrive from the nearer screen edge's opposite side
  const px = seat.x;
  const py = seat.y - unit * 0.3; // roughly the Magikarp
  return (
    <div className="pointer-events-none absolute inset-0 z-[45]">
      <div
        className="absolute animate-bless-aura rounded-full"
        style={{
          left: px,
          top: py,
          width: unit * 1.7,
          height: unit * 1.7,
          background: "radial-gradient(circle, rgba(254,249,195,0.95), rgba(253,224,71,0.55) 40%, transparent 70%)",
        }}
      />
      {SPARKLES.map((s, i) => (
        <span
          key={i}
          className="absolute animate-sparkle text-yellow-100 [text-shadow:0_0_8px_#fde047]"
          style={
            {
              left: px,
              top: py,
              fontSize: clamp(unit * 0.16, 12, 26),
              animationDelay: `${0.5 + s.d}s`,
              "--sx": `${s.x * unit}px`,
              "--sy": `${s.y * unit}px`,
            } as CSSProperties
          }
        >
          ✦
        </span>
      ))}
      <div
        className="absolute animate-jirachi"
        style={
          {
            left: px,
            top: py - unit * 0.7,
            width: unit * 0.7,
            "--fx": `${side * unit * 2.4}px`,
            "--fy": `${-unit * 1.6}px`,
            "--tx": `${-side * unit * 2.4}px`,
            "--ty": `${-unit * 1.8}px`,
            filter: "drop-shadow(0 0 10px rgba(253,224,71,0.9))",
          } as CSSProperties
        }
      >
        <ArenaSprite id={JIRACHI_ID} alt="Jirachi" fallback="🌟" className="aspect-square w-full" />
      </div>
      <p
        className="absolute animate-bless-rise whitespace-nowrap font-pixel font-semibold text-yellow-100 [text-shadow:0_0_8px_#f59e0b,0_2px_2px_#000]"
        style={{ left: px, top: py - unit * 0.1, fontSize: clamp(unit * 0.13, 11, 20), animationDelay: "0.55s" }}
      >
        +1 ❤️
      </p>
    </div>
  );
}
type StageProps = {
  players: PublicPlayer[];
  me: string;
  maxLives: number;
  activeId: string | null;
  /** 0..1, how far through the active player's timer we are. */
  charge: number;
  beam: Beam | null;
  breakingId: string | null;
  /** Someone just landed an ultra-rare: stamp ULTRA across the floor. */
  ultra?: UltraFlash | null;
  /** Jirachi is blessing this player right now. */
  blessed?: { id: number; playerId: string } | null;
  /** Status readout under the Gyarados (whose turn, seconds left, ...). */
  center: ReactNode;
  /** Players who skipped the current prompt. */
  skipped: string[];
  /** Correct answers per player on the current prompt. */
  counts: Record<string, number>;
  /** Pips on each pedestal: how many answers this prompt asks of each player. */
  needed: number;
  insetTop: number;
  insetBottom: number;
};

/**
 * The whole screen is the room: each player's guy on a stone pedestal round a Gyarados. The Gyarados locks onto
 * whoever's turn it is, charging up as their timer drains and, when time runs out, fires Hyper Beam.
 * `insetTop` / `insetBottom` reserve room for the HUD overlaid above and below the play area.
 */
export function Arena({
  skipped = [],
  counts = {},
  needed = 4,
  ...rest
}: Omit<StageProps, "skipped" | "counts" | "needed"> & Partial<Pick<StageProps, "skipped" | "counts" | "needed">>) {
  const [ref, { w: W, h: H }] = useBoxSize<HTMLDivElement>();
  return (
    <div ref={ref} className="pointer-events-none absolute inset-0 select-none overflow-hidden bg-[#04141f]">
      {W > 0 && H > 0 && <Stage W={W} H={H} skipped={skipped} counts={counts} needed={needed} {...rest} />}
    </div>
  );
}

function Stage({
  W,
  H,
  players,
  me,
  maxLives,
  activeId,
  charge,
  beam,
  breakingId,
  ultra = null,
  blessed = null,
  center,
  skipped,
  counts,
  needed,
  insetTop,
  insetBottom,
}: StageProps & { W: number; H: number }) {
  // --- Geometry (all px, in screen coordinates) ---
  const areaH = Math.max(220, H - insetTop - insetBottom);
  const cx = W / 2;
  const cy = insetTop + areaH / 2;
  const n = players.length;
  const sparse = n <= 3;
  const crowded = n > 6;
  const unit = clamp(Math.min(W * 0.17, areaH * 0.24) * (crowded ? 0.85 : 1), 52, 200);
  // The rune circle on the floor is the middle of the room: the players stand round it, every one
  // the same distance from the Gyarados, which hovers above the middle of the circle.
  const bg = layoutBackground(W, H, cy);
  const ryMax = Math.max(30, areaH / 2 - unit * 0.62);
  const rxMax = clamp(W / 2 - unit * 0.62, 40, 2000);
  // 2–3 players: a wider, flatter ring so the side seats sit next to Gyarados, not on it.
  const ringRx = Math.min((bg.runeW / 2) * (n <= 2 ? 1.34 : n === 3 ? 1.22 : 1.05), rxMax);
  const ringRy = Math.min(ringRx * (sparse ? 0.58 : 0.72), ryMax);
  // With a big crowd, widen the ring (up to the edges of the play area) so the pedestals don't pile up.
  const perimeter = 2 * Math.PI * Math.sqrt((ringRx * ringRx + ringRy * ringRy) / 2);
  const grow = Math.max(1, (n * unit * 0.95) / perimeter);
  const rx = Math.min(ringRx * grow, rxMax);
  const ry = Math.min(ringRy * grow, ryMax);
  // Centre the ring on the painted circle, as far as the formation still fits between the HUD above and below.
  const ringY = clamp(bg.runeY, insetTop + ry + unit * 0.55 + 6, H - insetBottom - ry - unit * 0.64 - 2);
  // A pedestal's stone top sits ~0.35 units below its Pokémon, so the player ring is centred on the Gyarados.
  const seats = seatsFor(players, me, cx, ringY + unit * 0.07, rx, ry);
  const bossCap = sparse
    ? Math.min(W * 0.24, rx * 1.05, ry * 1.7, areaH * 0.4)
    : Math.min(W * 0.3, 2 * ry - unit * 1.45, areaH * 0.55);
  const bossW = clamp(bossCap, 70, 480);
  // (The Gyarados art has some empty space above it, so nudge the sprite down to centre the creature itself.)
  const boss = { x: cx, y: ringY - unit * 0.35 + bossW * 0.12 };
  // --- Who the Gyarados is looking at ---
  const idxOf = (id: string | null) => (id == null ? -1 : players.findIndex((p) => p.id === id));
  const aim = idxOf(beam?.playerId ?? activeId);
  const target = aim >= 0 ? { x: seats[aim].x, y: seats[aim].y - unit * 0.3 } : null;
  let lean = "translate(0px, 0px)";
  let facing = 1; // the sprite faces left by default
  if (target) {
    const dx = target.x - boss.x;
    const dy = target.y - boss.y;
    const len = Math.hypot(dx, dy) || 1;
    const k = (activeId ? charge : 0.6) * bossW * 0.07;
    lean = `translate(${(dx / len) * k}px, ${(dy / len) * k}px)`;
    facing = dx > W * 0.01 ? -1 : 1;
  }
  const firing = beam != null;
  const bulge = firing ? 1.08 : 1 + charge * 0.06;
  const glow = activeId && !firing ? charge : 0;
  // The beam leaves from the mouth, which is on the side the Gyarados is facing.
  const mouth = { x: boss.x - facing * bossW * 0.24, y: boss.y + bossW * 0.12 };

  return (
    <div className={`absolute inset-0 ${firing ? "animate-arena-shake" : ""}`}>
      {/* Background */}
      <div
        className="absolute inset-0 scale-110 bg-cover bg-center blur-3xl brightness-[.35] saturate-75"
        style={{ backgroundImage: "url(/arena-bg.jpg)" }}
      />
      <div
        className="absolute bg-no-repeat"
        style={{
          left: bg.offX,
          top: bg.offY,
          width: bg.w,
          height: bg.h,
          backgroundImage: "url(/arena-bg.jpg)",
          backgroundSize: "100% 100%",
          maskImage: "linear-gradient(90deg, transparent, #000 7%, #000 93%, transparent)",
          WebkitMaskImage: "linear-gradient(90deg, transparent, #000 7%, #000 93%, transparent)",
        }}
      />
      <div className="absolute inset-0" style={{ background: "radial-gradient(ellipse at 50% 50%, transparent 65%, rgba(0,8,16,0.35) 100%)" }} />
      {BUBBLES.map((b, i) => (
        <span
          key={i}
          className="absolute -bottom-4 animate-bubble rounded-full border border-cyan-100/40 bg-cyan-100/10"
          style={{ left: `${b.left}%`, width: b.size, height: b.size, animationDelay: `${-b.delay}s`, animationDuration: `${b.dur}s` }}
        />
      ))}

      {/* The rune circle on the floor heats up as the Gyarados charges. */}
      <div
        className="absolute z-[4] -translate-x-1/2 -translate-y-1/2 rounded-full mix-blend-screen transition-opacity duration-200"
        style={{
          left: cx,
          top: bg.runeY,
          width: bg.runeW * 1.05,
          height: bg.runeW * 0.52,
          opacity: glow === 0 ? 0.25 : 0.3 + glow * 0.7,
          background:
            glow === 0
              ? "radial-gradient(ellipse, rgba(45,212,191,0.25), transparent 70%)"
              : "radial-gradient(ellipse, rgba(251,146,60,0.75), rgba(239,68,68,0.35) 50%, transparent 72%)",
        }}
      />
      <div
        className="absolute z-[5] -translate-x-1/2 -translate-y-1/2 rounded-full bg-black/40 blur-md"
        style={{ left: cx, top: ringY, width: bossW * 0.75, height: bossW * 0.18 }}
      />

      {/* Players */}
      {players.map((p, i) => (
        <Pedestal
          key={p.id}
          player={p}
          seat={seats[i]}
          unit={unit}
          faceRight={seats[i].x < cx - 4}
          isMe={p.id === me}
          active={p.id === activeId && !firing}
          charge={p.id === activeId ? charge : 0}
          hit={beam?.playerId === p.id}
          breaking={breakingId === p.id}
          maxLives={maxLives}
          index={i}
          done={counts[p.id] ?? 0}
          needed={needed}
          skipped={skipped.includes(p.id)}
        />
      ))}

      {/* Charge glow behind the Gyarados */}
      <div
        className="absolute z-[21] aspect-square -translate-x-1/2 -translate-y-1/2 rounded-full transition-[width,opacity] duration-200"
        style={{
          left: boss.x,
          top: boss.y,
          width: bossW * (0.55 + glow * 0.9),
          opacity: glow === 0 ? 0 : 0.15 + glow * 0.6,
          background: "radial-gradient(circle, rgba(255,255,255,0.9) 0%, rgba(253,224,71,0.7) 22%, rgba(249,115,22,0.45) 50%, transparent 72%)",
        }}
      />

      {/* The Gyarados */}
      <div
        className="absolute z-[22] aspect-square transition-transform duration-300 ease-out"
        style={{ left: boss.x, top: boss.y, width: bossW, transform: `translate(-50%, -50%) ${lean} scale(${facing * bulge}, ${bulge})` }}
      >
        <div className={charge > 0.75 && activeId && !firing ? "animate-jitter" : ""}>
          <div className="animate-bob" style={{ filter: `drop-shadow(0 0 ${3 + glow * 14}px rgba(251,146,60,${0.15 + glow * 0.7}))` }}>
            <ArenaSprite id={BOSS_ID} alt="Gyarados" fallback="🐉" className="aspect-square w-full" />
          </div>
        </div>
      </div>

      {/* Targeting line + Hyper Beam */}
      <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 z-30 h-full w-full">
        <defs>
          <filter id="beam-glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation={unit * 0.07} />
          </filter>
        </defs>
        {target && activeId && !firing && (
          <line
            x1={mouth.x}
            y1={mouth.y}
            x2={target.x}
            y2={target.y}
            stroke={chargeColor(charge)}
            strokeWidth={2 + charge * 2.5}
            strokeDasharray="8 12"
            strokeLinecap="round"
            opacity={0.3 + charge * 0.65}
            className="animate-dash"
          />
        )}
        {beam && target && (
          <g key={beam.id}>
            {[
              { w: unit * 0.42, c: "#fb923c", f: "url(#beam-glow)" },
              { w: unit * 0.21, c: "#fde047" },
              { w: unit * 0.085, c: "#ffffff" },
            ].map((l, i) => (
              <line
                key={i}
                x1={mouth.x}
                y1={mouth.y}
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
              cx={mouth.x}
              cy={mouth.y}
              r={unit * 0.3}
              fill="#fde047"
              className="animate-muzzle"
              style={{ transformBox: "fill-box", transformOrigin: "center" }}
            />
            <circle
              cx={target.x}
              cy={target.y}
              r={unit * 0.45}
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
          className="absolute inset-0 z-40 animate-flash"
          style={{ background: `radial-gradient(circle at ${target.x}px ${target.y}px, rgba(255,255,255,0.95), rgba(251,146,60,0.5) ${unit * 1.2}px, transparent ${unit * 3}px)` }}
        />
      )}

      {ultra && (
        <div key={`ultra-${ultra.id}`} className="pointer-events-none absolute inset-0 z-[42]">
          <div
            className="absolute inset-0 animate-ultra-wash"
            style={{
              background:
                "radial-gradient(circle at 50% 46%, rgba(255,243,176,0.88), rgba(255,203,61,0.45) 36%, rgba(255,140,0,0.18) 58%, transparent 72%)",
            }}
          />
          <p
            className="absolute left-1/2 top-[46%] animate-ultra-stamp font-display font-black uppercase tracking-[0.18em] text-sun [text-shadow:0_0_28px_#ffcb3d,0_4px_0_#b45309,0_10px_28px_#000]"
            style={{ fontSize: "clamp(3.25rem, 16vw, 8.5rem)" }}
          >
            ULTRA
          </p>
        </div>
      )}

      {/* Jirachi arrives to bless a player with an extra life. */}
      {blessed && <Blessing key={blessed.id} seat={seats[Math.max(0, players.findIndex((p) => p.id === blessed.playerId))]} unit={unit} W={W} />}

      {/* Status readout: bottom-left in a crowd; in a duo the 6 o'clock slot is empty, so sit it there. */}
      <div
        className="absolute z-[35] -translate-x-1/2 -translate-y-1/2"
        style={{
          left: n === 2 ? W / 2 : clamp(W * 0.2, 70, 300),
          top: Math.max(insetTop + 40, H - insetBottom - 30),
        }}
      >
        {center}
      </div>
    </div>
  );
}
