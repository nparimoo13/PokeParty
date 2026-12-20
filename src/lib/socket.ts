"use client";

import { io, type Socket } from "socket.io-client";
import type { ClientToServerEvents, ServerToClientEvents } from "@/shared/protocol";

export type GameClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

let socket: GameClientSocket | null = null;

/** Same host as the page on port 3001 unless NEXT_PUBLIC_SOCKET_URL says otherwise (so LAN phones work). */
function socketUrl() {
  if (process.env.NEXT_PUBLIC_SOCKET_URL) return process.env.NEXT_PUBLIC_SOCKET_URL;
  const { protocol, hostname } = window.location;
  return `${protocol}//${hostname}:3001`;
}

export function getSocket(): GameClientSocket {
  socket ??= io(socketUrl(), { transports: ["websocket", "polling"], autoConnect: true });
  return socket;
}
