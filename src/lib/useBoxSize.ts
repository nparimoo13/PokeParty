"use client";

import { useCallback, useRef, useState } from "react";

/**
 * Tracks an element's size with a ResizeObserver. Returns a callback ref to attach and the latest
 * { w, h } in CSS pixels (0 until the element has mounted and been measured).
 */
export function useBoxSize<T extends HTMLElement>() {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const observer = useRef<ResizeObserver | null>(null);

  const ref = useCallback((el: T | null) => {
    observer.current?.disconnect();
    observer.current = null;
    if (!el) return;
    const measure = () => {
      const w = Math.round(el.offsetWidth);
      const h = Math.round(el.offsetHeight);
      setSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    measure();
    observer.current = new ResizeObserver(measure);
    observer.current.observe(el);
  }, []);

  return [ref, size] as const;
}
