"use client";

import { Badge, Button, Card, Skeleton, StatusBadge } from "@/components/ui/primitives";
import { DELHI_STATIONS } from "@/data/delhi-metro";
import { computeSmartRoutes } from "@/lib/routing";
import { useStationsList } from "@/lib/store";
import { cn } from "@/lib/utils";
import {
  ArrowLeftRight,
  CheckCircle2,
  Clock,
  Compass,
  HeartHandshake,
  Route,
  Sparkles,
  Timer,
} from "lucide-react";
import dynamic from "next/dynamic";
import { useMemo, useState } from "react";

const MetroMap = dynamic(
  () => import("@/components/MetroMap").then((m) => m.MetroMap),
  { ssr: false, loading: () => <Skeleton className="h-[360px] w-full" /> }
);

export default function PassengerPage() {
  const stations = useStationsList();
  const [fromId, setFromId] = useState("hauz-khas");
  const [toId, setToId] = useState("noida-cc");
  const [selectedRouteType, setSelectedRouteType] = useState<
    "Fastest" | "Least-crowded" | "Balanced"
  >("Balanced");

  const routes = useMemo(
    () => computeSmartRoutes(fromId, toId, stations),
    [fromId, toId, stations]
  );
  const activeRoute =
    routes.find((r) => r.type === selectedRouteType) ?? routes[0] ?? null;

  const fastest = routes.find((r) => r.type === "Fastest");
  const leastCrowded = routes.find((r) => r.type === "Least-crowded");

  const getTripRecommendation = () => {
    if (!fastest || !leastCrowded) {
      return {
        label: "Go now",
        detail: "Stations are open for immediate boarding.",
        variant: "success" as const,
        icon: CheckCircle2,
      };
    }
    if (leastCrowded.comfortScore - fastest.comfortScore >= 12) {
      return {
        label: "Use alternate route",
        detail: `Least-crowded corridor avoids bottlenecks (+${leastCrowded.comfortScore - fastest.comfortScore} comfort score).`,
        variant: "crowded" as const,
        icon: Route,
      };
    }
    if (fastest.avgDensity >= 2.6) {
      return {
        label: "Wait 10 min",
        detail: "Short-term interchange surge expected to ease after the next train cycles.",
        variant: "warning" as const,
        icon: Timer,
      };
    }
    return {
      label: "Go now",
      detail: "Current platform density is comfortable for immediate travel.",
      variant: "success" as const,
      icon: CheckCircle2,
    };
  };

  const tripAdvice = getTripRecommendation();
  const AdviceIcon = tripAdvice.icon;

  const swapStations = () => {
    setFromId(toId);
    setToId(fromId);
  };

  const congestedHotspots = stations
    .filter((s) => s.status === "Crowded" || s.status === "Critical")
    .map((s) => s.name);

  const tips = [
    congestedHotspots.length > 0
      ? `Avoid peak platforms at ${congestedHotspots.slice(0, 2).join(" & ")} right now; board end coaches for extra room.`
      : "Network crowd density is balanced across Blue, Yellow, and Red lines.",
    activeRoute?.type === "Least-crowded"
      ? `Least-crowded mode active: comfort ${activeRoute.comfortScore}/100 (${activeRoute.avgDensity.toFixed(2)} p/m² avg).`
      : "Choose Least-crowded or Balanced routes during morning (08:30–10:30) and evening (17:30–19:30) peaks.",
    "Use digital QR tickets and secondary concourse gates for faster AFC entry.",
  ];

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            Passenger Live Guide & Smart Routes
          </h1>
          <p className="text-xs text-text-secondary">
            Real-time Delhi Metro crowd levels & comfort-scored journey planning
          </p>
        </div>
        <Badge variant="success">Public · Mobile-First</Badge>
      </div>

      {fromId !== toId && (
        <Card className="p-4 flex flex-wrap items-center justify-between gap-4 border-l-2 border-l-[var(--active-nav-indicator)]">
          <div className="flex items-center gap-3">
            <AdviceIcon className="h-5 w-5 text-text-primary shrink-0" aria-hidden="true" />
            <div>
              <div className="text-xs text-text-muted">Trip Recommendation</div>
              <div className="text-sm font-semibold">{tripAdvice.detail}</div>
            </div>
          </div>
          <Badge variant={tripAdvice.variant} className="text-sm px-3 py-1">
            {tripAdvice.label}
          </Badge>
        </Card>
      )}

      <Card className="p-4 space-y-4">
        <div className="grid gap-4 sm:grid-cols-[1fr_auto_1fr] items-end">
          <div>
            <label htmlFor="route-from" className="mb-1 block text-xs font-medium text-text-secondary">
              Origin Station
            </label>
            <select
              id="route-from"
              value={fromId}
              onChange={(e) => setFromId(e.target.value)}
              className="min-h-11 w-full rounded-lg border border-border-strong bg-bg-raised px-3 py-2 text-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg-base"
            >
              {DELHI_STATIONS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.lines.join("/")})
                </option>
              ))}
            </select>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="lg"
            onClick={swapStations}
            aria-label="Swap origin and destination"
            className="w-full sm:w-auto min-h-11"
          >
            <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
          </Button>
          <div>
            <label htmlFor="route-to" className="mb-1 block text-xs font-medium text-text-secondary">
              Destination Station
            </label>
            <select
              id="route-to"
              value={toId}
              onChange={(e) => setToId(e.target.value)}
              className="min-h-11 w-full rounded-lg border border-border-strong bg-bg-raised px-3 py-2 text-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg-base"
            >
              {DELHI_STATIONS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.lines.join("/")})
                </option>
              ))}
            </select>
          </div>
        </div>

        {fromId === toId ? (
          <div className="rounded-lg border border-[var(--status-moderate-border)] bg-[var(--status-moderate-bg)] p-3 text-xs text-[var(--status-moderate-fg)]">
            Choose two different stations to view smart route options.
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-3 pt-2">
            {routes.map((route) => {
              const selected = activeRoute?.type === route.type;
              return (
                <button
                  type="button"
                  key={route.type}
                  onClick={() => setSelectedRouteType(route.type)}
                  className={cn(
                    "min-h-11 text-left rounded-xl border p-4 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg-base",
                    selected
                      ? "border-border-strong bg-bg-raised border-l-2 border-l-[var(--active-nav-indicator)]"
                      : "border-border-subtle bg-bg-surface hover:bg-bg-hover"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm">{route.type}</span>
                    <Badge
                      variant={
                        route.comfortScore >= 70
                          ? "success"
                          : route.comfortScore >= 45
                          ? "warning"
                          : "danger"
                      }
                      className="tabular-nums"
                    >
                      Comfort {route.comfortScore}
                    </Badge>
                  </div>
                  <div className="mt-2 flex items-center gap-3 text-xs text-text-secondary tabular-nums">
                    <span className="inline-flex items-center gap-1 font-mono font-semibold text-text-primary">
                      <Clock className="h-3.5 w-3.5 text-text-muted" aria-hidden="true" />
                      {route.travelTimeMin} min
                    </span>
                    <span className="font-mono">{route.avgDensity.toFixed(2)} p/m²</span>
                  </div>
                  <p className="mt-2 text-xs text-text-secondary">{route.reason}</p>
                  <div className="mt-2 text-[11px] font-medium text-text-primary">
                    {route.stationNames.join(" → ")}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </Card>

      <MetroMap stations={stations} highlightedRoute={activeRoute} />

      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="p-4">
          <div className="mb-4 flex items-center gap-2">
            <Compass className="h-4 w-4 text-text-primary" aria-hidden="true" />
            <h2 className="text-sm font-semibold">Live Station Crowd Levels</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {stations.map((s) => (
              <div
                key={s.stationId}
                className="flex items-center justify-between rounded-lg border border-border-subtle bg-bg-raised px-3 py-2 text-xs min-h-11"
              >
                <span className="truncate font-medium pr-2">{s.name}</span>
                <StatusBadge status={s.status} className="shrink-0" />
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-4">
          <div className="mb-4 flex items-center gap-2">
            <HeartHandshake className="h-4 w-4 text-status-safe" aria-hidden="true" />
            <h2 className="text-sm font-semibold">Crowd-Aware Travel Tips</h2>
          </div>
          <ul className="space-y-2 text-xs text-text-secondary">
            {tips.map((tip, i) => (
              <li
                key={i}
                className="flex items-start gap-2 rounded-lg border border-border-subtle bg-bg-raised p-3"
              >
                <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-text-muted" aria-hidden="true" />
                <span className="text-text-primary">{tip}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
