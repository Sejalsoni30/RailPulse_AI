"use client";

import { NumberFlash } from "@/components/NumberFlash";
import { Badge, Card, Skeleton, StatusBadge } from "@/components/ui/primitives";
import { DELHI_STATIONS } from "@/data/delhi-metro";
import { buildRushHourHeatmap, forecastStationLocal } from "@/lib/forecaster";
import {
  recordPredictionWrite,
  useMetroZustand,
  useSimulatorLifecycle,
  useStationById,
  useStationHistory,
} from "@/lib/store";
import { cn } from "@/lib/utils";
import { Clock, Flame, TrendingUp } from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";

const ForecastBandChart = dynamic(
  () => import("@/components/CrowdCharts").then((m) => m.ForecastBandChart),
  { ssr: false, loading: () => <Skeleton className="h-72 w-full" /> }
);

function heatCellClasses(density: number): string {
  if (density >= 3.5) {
    return "border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] text-[var(--status-critical-fg)]";
  }
  if (density >= 2.0) {
    return "border-[var(--status-crowded-border)] bg-[var(--status-crowded-bg)] text-[var(--status-crowded-fg)]";
  }
  if (density >= 1.0) {
    return "border-[var(--status-moderate-border)] bg-[var(--status-moderate-bg)] text-[var(--status-moderate-fg)]";
  }
  return "border-[var(--status-safe-border)] bg-[var(--status-safe-bg)] text-[var(--status-safe-fg)]";
}

export default function ForecastPage() {
  useSimulatorLifecycle();
  const [selectedId, setSelectedId] = useState("rajiv-chowk");
  const activeStation = useStationById(selectedId);
  const history = useStationHistory(selectedId);
  const scenario = useMetroZustand((s) => s.scenario);
  const tickCount = useMetroZustand((s) => s.tickCount);
  const lastTickAt = useMetroZustand((s) => s.lastTickAt);

  useEffect(() => {
    recordPredictionWrite();
  }, [tickCount]);

  const activeForecast = useMemo(() => {
    if (!activeStation) return undefined;
    return forecastStationLocal(
      activeStation,
      history,
      scenario,
      lastTickAt ?? 1765182600000
    );
  }, [activeStation, history, scenario, lastTickAt]);

  const heatmap = useMemo(
    () => buildRushHourHeatmap(activeStation && activeStation.density > 2 ? 1.2 : 1.0),
    [activeStation]
  );

  const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const hours = Array.from({ length: 18 }, (_, i) => i + 6);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Crowd Prediction & Rush-Hour Heatmap
          </h1>
          <p className="text-xs text-text-secondary">
            15 / 30 / 45-minute forecasts via Vertex AI interface + moving-average seasonality engine
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="secondary">
            {activeForecast?.source === "vertex-ai" ? "Vertex AI" : "Local Seasonality Fallback"}
          </Badge>
          <select
            aria-label="Select station forecast"
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            className="rounded-lg border border-border-strong bg-bg-raised px-3 py-2 text-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg-base"
          >
            {DELHI_STATIONS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.code})
              </option>
            ))}
          </select>
        </div>
      </div>

      {activeForecast && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="p-4">
              <div className="flex items-center justify-between text-xs text-text-secondary">
                <span>Next Peak Indicator</span>
                <Flame className="h-4 w-4 text-status-crowded" aria-hidden="true" />
              </div>
              <div className="mt-2 font-mono tabular-nums text-xl font-bold text-text-primary">
                Next peak in <NumberFlash value={activeForecast.nextPeakInMin ?? 15} /> min
              </div>
              <div className="mt-1 font-mono tabular-nums text-xs text-text-muted">
                Est. peak {activeForecast.peakDensity.toFixed(2)} p/m²
              </div>
            </Card>

            {activeForecast.points.map((pt) => (
              <Card
                key={pt.horizonMin}
                className={cn("p-4", pt.status === "Critical" && "critical-card-pulse")}
              >
                <div className="flex items-center justify-between gap-2 text-xs text-text-secondary">
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Clock className="h-3.5 w-3.5 text-text-muted" aria-hidden="true" />+{pt.horizonMin} min forecast
                  </span>
                  <StatusBadge status={pt.status} />
                </div>
                <div className="mt-2 font-mono tabular-nums text-2xl font-bold">
                  <NumberFlash
                    value={pt.predictedDensity.toFixed(2)}
                    formatted={`${pt.predictedDensity.toFixed(2)} p/m²`}
                  />
                </div>
                <div className="mt-1 font-mono tabular-nums text-xs text-text-muted">
                  {pt.predictedHeadcount} pax · {Math.round(pt.confidence * 100)}% conf
                </div>
              </Card>
            ))}
          </div>

          <Card className="p-4">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-text-primary" aria-hidden="true" />
                <h2 className="text-sm font-semibold">
                  Actual vs. Predicted Density with Confidence Band — {activeForecast.stationName}
                </h2>
              </div>
              <span className="text-xs text-text-muted">
                Solid = actual · Dashed = predicted · Shaded band = confidence interval
              </span>
            </div>
            <ForecastBandChart history={history} forecast={activeForecast} />
          </Card>
        </>
      )}

      <Card className="p-4 overflow-x-auto">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-semibold">Rush-Hour Congestion Heatmap (Hour × Day)</h2>
          <span className="text-xs text-text-muted">Delhi Metro 06:00–23:00 (p/m²)</span>
        </div>
        <div className="min-w-[680px] space-y-1">
          <div className="grid grid-cols-[44px_repeat(18,minmax(0,1fr))] gap-1 text-[10px] text-text-muted">
            <div />
            {hours.map((h) => (
              <div key={h} className="text-center font-mono tabular-nums">
                {h}h
              </div>
            ))}
          </div>
          {days.map((day) => (
            <div
              key={day}
              className="grid grid-cols-[44px_repeat(18,minmax(0,1fr))] gap-1 items-center"
            >
              <div className="text-xs font-medium text-text-secondary">{day}</div>
              {hours.map((hour) => {
                const cell = heatmap.find((c) => c.day === day && c.hour === hour);
                const val = cell?.density ?? 0.5;
                return (
                  <div
                    key={`${day}-${hour}`}
                    title={`${day} ${hour}:00 — ${val.toFixed(2)} p/m²`}
                    className={`h-7 rounded border flex items-center justify-center font-mono tabular-nums text-[10px] font-semibold ${heatCellClasses(
                      val
                    )}`}
                  >
                    {val.toFixed(1)}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
