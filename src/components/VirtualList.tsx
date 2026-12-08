"use client";

import { useState, type ReactNode } from "react";

export function VirtualList<T>({
  items,
  itemHeight,
  maxHeight,
  overscan = 4,
  getKey,
  renderItem,
}: {
  items: T[];
  itemHeight: number;
  maxHeight: number;
  overscan?: number;
  getKey: (item: T, index: number) => string;
  renderItem: (item: T, index: number) => ReactNode;
}) {
  const [scrollTop, setScrollTop] = useState(0);
  const totalHeight = items.length * itemHeight;
  const visibleCount = Math.ceil(maxHeight / itemHeight);
  const startIdx = Math.max(0, Math.floor(scrollTop / itemHeight) - overscan);
  const endIdx = Math.min(items.length, startIdx + visibleCount + overscan * 2);
  const visibleItems = items.slice(startIdx, endIdx);

  return (
    <div
      onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
      style={{ maxHeight }}
      className="overflow-y-auto relative pr-1"
    >
      <div style={{ height: totalHeight, position: "relative" }}>
        <div
          style={{
            transform: `translateY(${startIdx * itemHeight}px)`,
            willChange: "transform",
          }}
        >
          {visibleItems.map((item, offset) => {
            const idx = startIdx + offset;
            return (
              <div key={getKey(item, idx)} style={{ minHeight: itemHeight }}>
                {renderItem(item, idx)}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
