"use client";

import { useEffect, useRef } from "react";

export function NumberFlash({
  value,
  formatted,
  className = "",
}: {
  value: number | string;
  formatted?: string;
  className?: string;
}) {
  const spanRef = useRef<HTMLSpanElement | null>(null);
  const prevRef = useRef(value);

  useEffect(() => {
    const el = spanRef.current;
    if (!el || prevRef.current === value) return;
    prevRef.current = value;
    el.classList.remove("metric-updated");
    void el.offsetWidth;
    el.classList.add("metric-updated");
  }, [value]);

  return (
    <span ref={spanRef} className={`inline-block px-0.5 tabular-nums ${className}`}>
      {formatted ?? value}
    </span>
  );
}
