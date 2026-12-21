/**
 * PokéParty game server: a small Socket.IO process that owns every room in memory.
 * The Next.js app is a pure client of this server (see NEXT_PUBLIC_SOCKET_URL).
 *
 *   PORT=3001 CLIENT_ORIGIN=http://localhost:3000 npx tsx server/index.ts
 */
import { createServer } from "node:http";
import path from "node:path";
import { Server, type Socket } from "socket.io";
import { getDataset } from "../src/engine/dataset";
import {
  isBotKind,
  normalizeRoomCode,
  type ClientToServerEvents,
  type JoinResult,
  type ServerToClientEvents,
} from "../src/shared/protocol";
import { RoomError, type Room } from "./room";
import { RoomManager } from "./rooms";
import { UsageStore } from "./usage";

type SocketData = { code?: string; playerId?: string };
type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;

const PORT = Number(process.env.PORT ?? 3001);
const origins = process.env.CLIENT_ORIGIN?.split(",").map((s) => s.trim()).filter(Boolean);
const usageFile = process.env.USAGE_FILE ?? path.resolve(process.cwd(), "server-data", "usage.json");

const started = Date.now();
const ds = getDataset();
console.log(`dataset loaded in ${Date.now() - started} ms (${ds.entities.size} answers)`);

const usage = new UsageStore(usageFile);

const http = createServer((req, res) => {
  if (req.url === "/health" || req.url === "/") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true, rooms: manager.rooms.size }));
    return;
  }
  res.writeHead(404).end();
});

const io = new Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>(http, {
  cors: { origin: origins?.length ? origins : true },
  // CORS only covers HTTP long-polling; browsers don't apply it to WebSocket upgrades,
  // so check the Origin header ourselves. Requests without one aren't from a browser page.
  allowRequest: (req, done) => {
    const origin = req.headers.origin;
    done(null, !origins?.length || !origin || origins.includes(origin));
  },
});

const manager = new RoomManager(
  ds,
  (code) => ({
    broadcastState: (room) => io.to(roomChannel(code)).emit("roomState", room.snapshot()),
    emit: (event, toPlayerId) => io.to(toPlayerId ? playerChannel(toPlayerId) : roomChannel(code)).emit("gameEvent", event),
  }),
  usage,
);

const roomChannel = (code: string) => `room:${code}`;
const playerChannel = (id: string) => `player:${id}`;

/** The socket currently representing each player (a refresh or second tab replaces it). */
const activeSocket = new Map<string, string>();

function attach(socket: GameSocket, room: Room, playerId: string) {
  socket.data.code = room.code;
  socket.data.playerId = playerId;
  activeSocket.set(playerId, socket.id);
  socket.join([roomChannel(room.code), playerChannel(playerId)]);
  socket.emit("roomState", room.snapshot());
}

function detach(socket: GameSocket, leave: boolean) {
  const { code, playerId } = socket.data;
  if (!code || !playerId) return;
  const room = manager.get(code);
  socket.leave(roomChannel(code));
  socket.leave(playerChannel(playerId));
  socket.data = {};
  const isActive = activeSocket.get(playerId) === socket.id;
  if (isActive) activeSocket.delete(playerId);
  if (!room) return;
  if (leave) room.remove(playerId);
  else if (isActive) room.disconnect(playerId);
  if (room.isEmpty()) manager.delete(code);
}

function currentRoom(socket: GameSocket) {
  const { code, playerId } = socket.data;
  const room = code ? manager.get(code) : undefined;
  return room && playerId ? { room, playerId } : null;
}

const errorMessage = (err: unknown) => (err instanceof RoomError ? err.message : "Something went wrong.");
const str = (v: unknown, max = 80) => (typeof v === "string" ? v.slice(0, max) : "");

io.on("connection", (socket: GameSocket) => {
  socket.on("createRoom", (payload, ack) => {
    if (typeof ack !== "function") return;
    detach(socket, true);
    const room = manager.create();
    try {
      const player = room.join(str(payload?.nickname), undefined, str(payload?.mascot, 24) || undefined);
      attach(socket, room, player.id);
      ack({ ok: true, code: room.code, playerId: player.id, token: player.token } satisfies { ok: true } & JoinResult);
    } catch (err) {
      manager.delete(room.code);
      ack({ ok: false, error: errorMessage(err) });
    }
  });

  socket.on("joinRoom", (payload, ack) => {
    if (typeof ack !== "function") return;
    const code = normalizeRoomCode(str(payload?.code));
    const room = manager.get(code);
    if (!room) return ack({ ok: false, error: `Room ${code || "?"} doesn't exist (or has closed).` });
    // Already seated here on this socket (e.g. right after createRoom, or a repeated effect).
    const seated = socket.data.code === code && socket.data.playerId ? room.getMember(socket.data.playerId) : undefined;
    if (seated) {
      socket.emit("roomState", room.snapshot());
      return ack({ ok: true, code, playerId: seated.id, token: seated.token });
    }
    if (socket.data.code) detach(socket, true);
    try {
      const player = room.join(str(payload?.nickname), str(payload?.token, 64) || undefined, str(payload?.mascot, 24) || undefined);
      attach(socket, room, player.id);
      ack({ ok: true, code, playerId: player.id, token: player.token });
    } catch (err) {
      ack({ ok: false, error: errorMessage(err) });
    }
  });

  socket.on("leaveRoom", () => detach(socket, true));

  socket.on("updateSettings", (patch) => {
    const ctx = currentRoom(socket);
    if (ctx && patch && typeof patch === "object") ctx.room.updateSettings(ctx.playerId, patch);
  });

  socket.on("addBot", (payload, ack) => {
    const ctx = currentRoom(socket);
    const reply = typeof ack === "function" ? ack : () => {};
    if (!ctx) return reply({ ok: false, error: "You're not in a room." });
    if (!isBotKind(payload?.kind)) return reply({ ok: false, error: "Unknown bot type." });
    try {
      ctx.room.addBot(ctx.playerId, payload.kind);
      reply({ ok: true });
    } catch (err) {
      reply({ ok: false, error: errorMessage(err) });
    }
  });

  socket.on("removeBot", (payload) => {
    const ctx = currentRoom(socket);
    if (ctx) ctx.room.removeBot(ctx.playerId, str(payload?.playerId, 32));
  });

  socket.on("setReady", (payload, ack) => {
    const ctx = currentRoom(socket);
    const reply = typeof ack === "function" ? ack : () => {};
    if (!ctx) return reply({ ok: false, error: "You're not in a room." });
    try {
      ctx.room.setReady(ctx.playerId, Boolean(payload?.ready));
      reply({ ok: true });
    } catch (err) {
      reply({ ok: false, error: errorMessage(err) });
    }
  });

  socket.on("setMascot", (payload, ack) => {
    const ctx = currentRoom(socket);
    const reply = typeof ack === "function" ? ack : () => {};
    if (!ctx) return reply({ ok: false, error: "You're not in a room." });
    try {
      ctx.room.setMascot(ctx.playerId, str(payload?.mascot, 24));
      reply({ ok: true });
    } catch (err) {
      reply({ ok: false, error: errorMessage(err) });
    }
  });

  socket.on("startGame", (ack) => {
    const ctx = currentRoom(socket);
    const reply = typeof ack === "function" ? ack : () => {};
    if (!ctx) return reply({ ok: false, error: "You're not in a room." });
    try {
      ctx.room.start(ctx.playerId);
      reply({ ok: true });
    } catch (err) {
      reply({ ok: false, error: errorMessage(err) });
    }
  });

  socket.on("submitAnswer", (payload) => {
    const ctx = currentRoom(socket);
    if (ctx) ctx.room.submit(ctx.playerId, str(payload?.text));
  });

  socket.on("skipPrompt", () => {
    const ctx = currentRoom(socket);
    if (ctx) ctx.room.pass(ctx.playerId);
  });

  socket.on("typing", (payload) => {
    const ctx = currentRoom(socket);
    if (ctx) ctx.room.typing(ctx.playerId, str(payload?.text, 40));
  });

  socket.on("playAgain", () => {
    const ctx = currentRoom(socket);
    if (ctx) ctx.room.playAgain(ctx.playerId);
  });

  socket.on("askRematch", (ack) => {
    const ctx = currentRoom(socket);
    const reply = typeof ack === "function" ? ack : () => {};
    if (!ctx) return reply({ ok: false, error: "You're not in a room." });
    try {
      ctx.room.askRematch(ctx.playerId);
      reply({ ok: true });
    } catch (err) {
      reply({ ok: false, error: errorMessage(err) });
    }
  });

  socket.on("disconnect", () => detach(socket, false));
});

setInterval(() => manager.sweep(), 60_000).unref();
setInterval(() => usage.flush(), 30_000).unref();

const shutdown = () => {
  usage.flush();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

http.listen(PORT, () => {
  console.log(`PokéParty socket server on :${PORT} (origins: ${origins?.join(", ") || "any"})`);
});
