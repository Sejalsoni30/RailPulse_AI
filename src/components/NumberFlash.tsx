"use client";

import { useIsMounted } from "@/lib/store";

export function NumberFlash({
  value,
  formatted,
  className = "",
}: {
  value: number | string;
  formatted?: string;
  className?: string;
}) {
  const mounted = useIsMounted();

  return (
    <span
      key={mounted ? String(value) : "initial"}
      className={`${mounted ? "metric-updated" : ""} inline-block px-0.5 ${className}`}
    >
      {formatted ?? value}
    </span>
  );
}
