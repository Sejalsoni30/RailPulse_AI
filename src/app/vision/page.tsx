"use client";

import { CrowdDetector } from "@/components/CrowdDetector";
import { NumberFlash } from "@/components/NumberFlash";
import { Badge, Card, StatusBadge } from "@/components/ui/primitives";
import { useMetroStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { ArrowDown, ArrowRight, ArrowUp, Clock, ShieldAlert } from "lucide-react";
import { useState } from "react";

export default function VisionAndPlatformsPage() {
  const store = useMetroStore();
  const [selectedStationId, setSelectedStationId] = useState("rajiv-chowk");
  const station =
    store.stations.find((s) => s.stationId === selectedStationId) ?? store.stations[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Crowd Detection & Platform Intelligence
          </h1>
          <p className="text-xs text-text-secondary">
            Browser COCO-SSD vision telemetry paired with per-platform density, ETA & risk scoring
          </p>
        </div>
        <select
          aria-label="Select station for platform intelligence"
          value={selectedStationId}
          onChange={(e) => setSelectedStationId(e.target.value)}
          className="rounded-lg border border-border-strong bg-bg-raised px-3 py-2 text-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg-base"
        >
          {store.stations.map((s) => (
            <option key={s.stationId} value={s.stationId}>
              {s.name} ({s.code})
            </option>
          ))}
        </select>
      </div>

      <CrowdDetector />

      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Platform Intelligence — {station.name}</h2>
          <Badge variant="default">{station.platforms.length} Platforms</Badge>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {station.platforms.map((platform) => (
            <Card
              key={platform.id}
              className={cn(
                "p-4 space-y-4",
                platform.status === "Critical" && "critical-card-pulse"
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-sm">
                    Platform {platform.platformNumber}
                  </div>
                  <div className="text-xs text-text-secondary">{platform.line} Line</div>
                </div>
                <StatusBadge status={platform.status} />
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg border border-border-subtle bg-bg-raised p-2">
                  <div className="text-text-muted">Density</div>
                  <div className="font-mono tabular-nums font-bold text-sm">
                    <NumberFlash
                      value={platform.density.toFixed(2)}
                      formatted={`${platform.density.toFixed(2)} p/m²`}
                    />
                  </div>
                </div>
                <div className="rounded-lg border border-border-subtle bg-bg-raised p-2">
                  <div className="text-text-muted">Next Train</div>
                  <div className="flex items-center gap-1 font-mono tabular-nums font-bold text-sm">
                    <Clock className="h-3.5 w-3.5 text-text-secondary" aria-hidden="true" />
                    <NumberFlash
                      value={platform.nextTrainEtaMin}
                      formatted={`${platform.nextTrainEtaMin} min`}
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs">
                <span>
                  {platform.trend === "rising" ? (
                    <span className="inline-flex items-center gap-1 font-medium text-status-critical">
                      <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" /> Rising
                    </span>
                  ) : platform.trend === "falling" ? (
                    <span className="inline-flex items-center gap-1 font-medium text-status-safe">
                      <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" /> Falling
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-text-muted">
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" /> Steady
                    </span>
                  )}
                </span>
                <span className="inline-flex items-center gap-1 font-mono tabular-nums font-semibold">
                  <ShieldAlert className="h-3.5 w-3.5 text-status-crowded" aria-hidden="true" />
                  Risk <NumberFlash value={platform.riskScore} />/100
                </span>
              </div>

              <div className="rounded-lg border border-border-subtle bg-bg-raised p-3 text-xs text-text-primary">
                {platform.recommendedAction}
              </div>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
