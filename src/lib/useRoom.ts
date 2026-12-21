"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { BotKind, GameEvent, RoomState, Settings } from "@/shared/protocol";
import { session } from "./session";
import { getSocket } from "./socket";

/** A room snapshot plus the local time it arrived, so countdowns can tick between updates. */
export type TimedState = RoomState & { receivedAt: number };

export type RoomConnection =
  | { status: "needsName" }
  | { status: "joining" }
  | { status: "error"; error: string }
  | { status: "joined"; me: string; state: TimedState };

export function useRoom(code: string, nickname: string) {
  const [state, setState] = useState<TimedState | null>(null);
  const [me, setMe] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(true);
  const [joinedAs, setJoinedAs] = useState(nickname);
  if (joinedAs !== nickname) {
    setJoinedAs(nickname);
    setError(null);
  }

  useEffect(() => {
    if (!nickname) return;
    const socket = getSocket();
    const join = () => {
      socket.emit("joinRoom", { code, nickname, token: session.token(code), mascot: session.mascot() }, (res) => {
        if (!res.ok) {
          setError(res.error);
          return;
        }
        session.setToken(code, res.token);
        setError(null);
        setMe(res.playerId);
      });
    };
    const onState = (s: RoomState) => {
      if (s.code === code) setState({ ...s, receivedAt: performance.now() });
    };
    const onConnect = () => {
      setConnected(true);
      join();
    };
    const onDisconnect = () => setConnected(false);

    socket.on("roomState", onState);
    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    if (socket.connected) join();
    return () => {
      socket.off("roomState", onState);
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
    };
  }, [code, nickname]);

  const connection: RoomConnection = !nickname
    ? { status: "needsName" }
    : error
      ? { status: "error", error }
      : me && state
        ? { status: "joined", me, state }
        : { status: "joining" };

  const actions = {
    updateSettings: useCallback((patch: Partial<Settings>) => getSocket().emit("updateSettings", patch), []),
    start: useCallback(
      () =>
        new Promise<string | null>((resolve) =>
          getSocket().emit("startGame", (res) => resolve(res.ok ? null : res.error)),
        ),
      [],
    ),
    addBot: useCallback(
      (kind: BotKind) =>
        new Promise<string | null>((resolve) =>
          getSocket().emit("addBot", { kind }, (res) => resolve(res.ok ? null : res.error)),
        ),
      [],
    ),
    removeBot: useCallback((playerId: string) => getSocket().emit("removeBot", { playerId }), []),
    setMascot: useCallback(
      (mascot: string) =>
        new Promise<string | null>((resolve) =>
          getSocket().emit("setMascot", { mascot }, (res) => {
            if (res.ok) session.setMascot(mascot);
            resolve(res.ok ? null : res.error);
          }),
        ),
      [],
    ),
    setReady: useCallback(
      (ready: boolean) =>
        new Promise<string | null>((resolve) =>
          getSocket().emit("setReady", { ready }, (res) => resolve(res.ok ? null : res.error)),
        ),
      [],
    ),
    submit: useCallback((text: string) => getSocket().emit("submitAnswer", { text }), []),
    typing: useCallback((text: string) => getSocket().emit("typing", { text }), []),
    skip: useCallback(() => getSocket().emit("skipPrompt"), []),
    playAgain: useCallback(() => getSocket().emit("playAgain"), []),
    askRematch: useCallback(
      () =>
        new Promise<string | null>((resolve) =>
          getSocket().emit("askRematch", (res) => resolve(res.ok ? null : res.error)),
        ),
      [],
    ),
    leave: useCallback(() => {
      getSocket().emit("leaveRoom");
      session.setToken(code, null);
    }, [code]),
  };

  return { connection, connected, actions };
}

/** Subscribe to one-off game events (animations, sounds, toasts). */
export function useGameEvents(handler: (e: GameEvent) => void) {
  const ref = useRef(handler);
  useEffect(() => {
    ref.current = handler;
  });
  useEffect(() => {
    const socket = getSocket();
    const fn = (e: GameEvent) => ref.current(e);
    socket.on("gameEvent", fn);
    return () => {
      socket.off("gameEvent", fn);
    };
  }, []);
}

/** Milliseconds left on a server countdown, re-rendering every animation frame while it runs. */
export function useCountdown(endsInMs: number | null | undefined, receivedAt: number) {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (endsInMs == null) return;
    let raf = 0;
    const loop = () => {
      setNow(performance.now());
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [endsInMs, receivedAt]);
  if (endsInMs == null) return null;
  return Math.max(0, endsInMs - (now - receivedAt));
}
