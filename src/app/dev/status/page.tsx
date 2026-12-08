"use client";

import { NumberFlash } from "@/components/NumberFlash";
import { Badge, Button, Card } from "@/components/ui/primitives";
import {
  getDevHealth,
  tickSimulation,
  useIsMounted,
  useMetroZustand,
  useSimulatorLifecycle,
} from "@/lib/store";
import { formatTime } from "@/lib/utils";
import { CheckCircle2, RefreshCw, Terminal, XCircle } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

const PHASES: { id: number; name: string; status: "Done" | "In progress" | "Pending" }[] = [
  { id: 1, name: "Architecture, scaffold, data models, simulator", status: "Done" },
  { id: 2, name: "Firebase realtime layer & Operator Dashboard", status: "Done" },
  { id: 3, name: "Crowd detection (COCO-SSD) & Platform Intelligence", status: "Done" },
  { id: 4, name: "Prediction engine & heatmap", status: "Done" },
  { id: 5, name: "Multi-agent system & Agent Console", status: "Done" },
  { id: 6, name: "Smart routing, Maps & Passenger app", status: "Done" },
  { id: 7, name: "Scenario Simulator & Analytics", status: "Done" },
  { id: 8, name: "Polish, tests, README & deployment", status: "Done" },
];

export default function DevStatusPage() {
  useSimulatorLifecycle();
  const tickCount = useMetroZustand((s) => s.tickCount);
  const consoleEntries = useMetroZustand((s) => s.consoleEntries);
  const mounted = useIsMounted();
  const [serverCap, setServerCap] = useState({
    geminiConfigured: false,
    geminiReachable: false,
    vertexConfigured: false,
  });

  const refreshServerHealth = useCallback(async () => {
    try {
      const res = await fetch("/api/health", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setServerCap({
          geminiConfigured: Boolean(data.geminiConfigured),
          geminiReachable: Boolean(data.geminiReachable),
          vertexConfigured: Boolean(data.vertexConfigured),
        });
      }
    } catch {}
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/health", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data) {
          setServerCap({
            geminiConfigured: Boolean(data.geminiConfigured),
            geminiReachable: Boolean(data.geminiReachable),
            vertexConfigured: Boolean(data.vertexConfigured),
          });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  if (process.env.NODE_ENV === "production") {
    return (
      <Card className="p-6">
        <h1 className="text-lg font-semibold">Development Status Unavailable</h1>
        <p className="mt-1 text-sm text-text-secondary">
          /dev/status is only active in development mode.
        </p>
      </Card>
    );
  }

  const health = getDevHealth(serverCap);

  const checks = [
    { label: "Firebase connected", ok: health.firebaseConnected },
    { label: "Gemini reachable", ok: health.geminiReachable },
    { label: "Maps loaded", ok: health.mapsLoaded },
    { label: "Simulation engine running", ok: health.simulationRunning },
    { label: "Firestore listener active", ok: health.listenerActive },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Terminal className="h-6 w-6 text-text-primary" aria-hidden="true" />
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Live Build Status</h1>
            <p className="text-xs text-text-secondary">
              Development diagnostics, health probes, simulation throughput & 5-minute write counters
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={health.dataMode === "live" ? "success" : "secondary"}>
            {health.dataMode === "live" ? "Live data" : "Simulated data"}
          </Badge>
          <Button variant="secondary" size="sm" onClick={() => tickSimulation(true)}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Force Tick
          </Button>
          <Button variant="secondary" size="sm" onClick={refreshServerHealth}>
            Re-check APIs
          </Button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <div className="text-xs text-text-secondary">Last Simulation Tick</div>
          <div className="mt-2 font-mono tabular-nums text-xl font-bold" suppressHydrationWarning>
            {mounted ? formatTime(health.lastTickAt) : "--:--:--"}
          </div>
          <div className="mt-1 font-mono tabular-nums text-xs text-text-muted">
            Tick #<NumberFlash value={tickCount} />
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-text-secondary">Ticks / Minute</div>
          <div className="mt-2 font-mono tabular-nums text-xl font-bold">
            <NumberFlash value={health.ticksPerMinute} />
          </div>
          <div className="mt-1 text-xs text-text-muted">Target: ~20 ticks/min (3s)</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-text-secondary">5-Min Readings & Predictions</div>
          <div className="mt-2 font-mono tabular-nums text-xl font-bold">
            <NumberFlash value={health.writesLast5Min.readings} /> /{" "}
            <NumberFlash value={health.writesLast5Min.predictions} />
          </div>
          <div className="mt-1 text-xs text-text-muted">Readings / Predictions</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-text-secondary">5-Min Alerts & Agent Msgs</div>
          <div className="mt-2 font-mono tabular-nums text-xl font-bold">
            <NumberFlash value={health.writesLast5Min.alerts} /> /{" "}
            <NumberFlash value={health.writesLast5Min.agentMessages} />
          </div>
          <div className="mt-1 text-xs text-text-muted">Alerts / Agent messages</div>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-4">
          <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-text-secondary">
            System Health Checks
          </h2>
          <div className="space-y-2">
            {checks.map((item) => (
              <div
                key={item.label}
                className="flex items-center justify-between rounded-lg border border-border-subtle bg-bg-raised px-3 py-2"
              >
                <span className="text-sm font-medium">{item.label}</span>
                <span className="inline-flex items-center gap-2 text-xs font-semibold">
                  <span
                    className={`h-2.5 w-2.5 rounded-full ${
                      item.ok ? "bg-status-safe" : "bg-status-critical"
                    }`}
                  />
                  {item.ok ? (
                    <span className="inline-flex items-center gap-1 text-[var(--status-safe-fg)]">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Connected
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[var(--status-critical-fg)]">
                      <XCircle className="h-3.5 w-3.5" aria-hidden="true" /> Offline / Simulated
                    </span>
                  )}
                </span>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-4">
          <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-text-secondary">
            Phase Checklist
          </h2>
          <div className="space-y-2">
            {PHASES.map((phase) => (
              <div
                key={phase.id}
                className="flex items-center justify-between rounded-lg border border-border-subtle bg-bg-raised px-3 py-2"
              >
                <span className="text-sm">
                  <span className="font-mono tabular-nums text-xs text-text-muted mr-2">
                    P{phase.id}
                  </span>
                  {phase.name}
                </span>
                <Badge variant={phase.status === "Done" ? "success" : "secondary"}>
                  {phase.status}
                </Badge>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Card className="p-4">
        <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-text-secondary">
          Last 20 Console Errors & Warnings ({consoleEntries.length})
        </h2>
        {consoleEntries.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border-subtle p-6 text-center text-xs text-text-muted">
            No console errors or warnings recorded in this session.
          </div>
        ) : (
          <div className="space-y-2 font-mono text-xs">
            {consoleEntries.map((entry) => (
              <div
                key={entry.id}
                className="flex items-start justify-between gap-4 rounded-lg border border-border-subtle bg-bg-raised px-3 py-2"
              >
                <span
                  className={
                    entry.level === "error"
                      ? "text-[var(--status-critical-fg)]"
                      : "text-[var(--status-moderate-fg)]"
                  }
                >
                  [{entry.level.toUpperCase()}] {entry.message}
                </span>
                <span className="shrink-0 tabular-nums text-text-muted" suppressHydrationWarning>
                  {mounted ? formatTime(entry.timestamp) : ""}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
