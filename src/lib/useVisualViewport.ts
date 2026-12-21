"use client";

import { useSyncExternalStore } from "react";

/**
 * How much of the layout viewport has to disappear before we treat it as the on-screen keyboard
 * (URL-bar show/hide is usually well under this).
 */
export const KEYBOARD_OPEN_PX = 100;

export type VisualViewportState = {
  /** Visible viewport height in CSS pixels (0 until mounted). */
  height: number;
  offsetTop: number;
  /** Layout height minus the visible area — keyboard, and sometimes browser chrome. */
  keyboardInset: number;
  keyboardOpen: boolean;
};

const CLOSED: VisualViewportState = { height: 0, offsetTop: 0, keyboardInset: 0, keyboardOpen: false };

/** Layout viewport minus the visual viewport. Positive when the keyboard (or similar) is covering the page. */
export function keyboardGap(layoutHeight: number, visualHeight: number, offsetTop = 0): number {
  return Math.max(0, Math.round(layoutHeight - visualHeight - offsetTop));
}

let cache: VisualViewportState = CLOSED;

function read(): VisualViewportState {
  const vv = window.visualViewport;
  const height = Math.round(vv?.height ?? window.innerHeight);
  const offsetTop = Math.round(vv?.offsetTop ?? 0);
  const inset = keyboardGap(window.innerHeight, vv?.height ?? window.innerHeight, vv?.offsetTop ?? 0);
  const next: VisualViewportState = {
    height,
    offsetTop,
    keyboardInset: inset,
    keyboardOpen: inset >= KEYBOARD_OPEN_PX,
  };
  if (
    cache.height === next.height &&
    cache.offsetTop === next.offsetTop &&
    cache.keyboardInset === next.keyboardInset
  ) {
    return cache;
  }
  cache = next;
  return cache;
}

function subscribe(onStoreChange: () => void) {
  const vv = window.visualViewport;
  vv?.addEventListener("resize", onStoreChange);
  vv?.addEventListener("scroll", onStoreChange);
  window.addEventListener("resize", onStoreChange);
  return () => {
    vv?.removeEventListener("resize", onStoreChange);
    vv?.removeEventListener("scroll", onStoreChange);
    window.removeEventListener("resize", onStoreChange);
  };
}

/** Tracks the visual viewport so a `position: fixed` shell can sit above the on-screen keyboard. */
export function useVisualViewport(): VisualViewportState {
  return useSyncExternalStore(subscribe, read, () => CLOSED);
}
