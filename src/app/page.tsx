"use client";

import { AgentConsole } from "@/components/AgentConsole";
import { MetroMap } from "@/components/MetroMap";
import { NumberFlash } from "@/components/NumberFlash";
import { ScenarioBar } from "@/components/ScenarioBar";
import { Badge, Button, Card, StatusBadge } from "@/components/ui/primitives";
import { attachFirestoreListeners, logoutOperator } from "@/lib/firebase";
import { setOperatorUser, updateAlertAction, useIsMounted, useMetroStore } from "@/lib/store";
import { useUiSettings } from "@/lib/theme";
import { cn, formatTime } from "@/lib/utils";
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Bell,
  Check,
  Edit3,
  Lock,
  Megaphone,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

export default function ControlRoomPage() {
  const store = useMetroStore();
  const mounted = useIsMounted();
  const { focusMode } = useUiSettings();
  const [selectedStationId, setSelectedStationId] = useState("rajiv-chowk");
  const [editingAlertId, setEditingAlertId] = useState<string | null>(null);
  const [modifyNote, setModifyNote] = useState("");
  const [announcement, setAnnouncement] = useState<{
    english: string;
    hindi: string;
    source: string;
  } | null>(null);
  const [announcing, setAnnouncing] = useState(false);

  useEffect(() => {
    const unsub = attachFirestoreListeners();
    return unsub;
  }, []);

  if (!store.operatorUser) {
    return (
      <div className="mx-auto max-w-xl py-12">
        <Card className="p-6 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-border-strong bg-bg-raised text-text-primary">
            <Lock className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-bold">Operator Authentication Required</h1>
          <p className="text-sm text-text-secondary">
            Sign in to access the Delhi Metro live control room, alert actions, scenario simulator, and multi-agent console.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
            <Button
              onClick={() =>
                setOperatorUser({
                  email: "demo.operator@railpulse.ai",
                  name: "Demo Control Operator",
                  mode: "demo",
                })
              }
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              Enter as Demo Operator
            </Button>
            <Link
              href="/login"
              className="inline-flex h-10 items-center rounded-lg border border-btn-secondary-border bg-btn-secondary-bg px-4 text-sm font-medium text-btn-secondary-fg hover:bg-btn-secondary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg-base"
            >
              Firebase Operator Login
            </Link>
            <Link
              href="/passenger"
              className="inline-flex h-10 items-center px-2 text-sm font-medium text-link-fg underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg-base"
            >
              Open Public Passenger App →
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  const totalPassengers = store.stations.reduce((sum, s) => sum + s.headcount, 0);
  const congestedCount = store.stations.filter(
    (s) => s.status === "Crowded" || s.status === "Critical"
  ).length;
  const criticalCount = store.stations.filter((s) => s.status === "Critical").length;
  const avgDensity =
    store.stations.reduce((sum, s) => sum + s.density, 0) / Math.max(1, store.stations.length);
  const pendingAlerts = store.alerts.filter((a) => a.status === "pending");

  const sortedAlerts = [...store.alerts].sort((a, b) => {
    const statusWeight = (s: string) => (s === "pending" ? 0 : 1);
    const sevWeight = (sv: string) => (sv === "Critical" ? 0 : sv === "Warning" ? 1 : 2);
    const diffStatus = statusWeight(a.status) - statusWeight(b.status);
    if (diffStatus !== 0) return diffStatus;
    const diffSev = sevWeight(a.severity) - sevWeight(b.severity);
    if (diffSev !== 0) return diffSev;
    return b.timestamp - a.timestamp;
  });

  const sortedStations = [...store.stations].sort((a, b) => b.riskScore - a.riskScore);
  const targetStation =
    store.stations.find((s) => s.stationId === selectedStationId) ?? store.stations[0];

  const networkHealth =
    criticalCount > 0 ? "Critical" : congestedCount > 2 ? "Elevated" : "Healthy";

  const generateAnnouncement = async () => {
    setAnnouncing(true);
    try {
      const res = await fetch("/api/announce", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          stationName: targetStation.name,
          status: targetStation.status,
          density: targetStation.density,
          action: targetStation.platforms[0]?.recommendedAction,
          scenario: store.scenario,
        }),
      });
      if (res.ok) {
        setAnnouncement(await res.json());
      }
    } finally {
      setAnnouncing(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4">
            <div>
              <h1 className="text-lg font-bold tracking-tight">Operations Control Room</h1>
              <p className="text-xs text-text-secondary">
                {store.operatorUser.name} ({store.operatorUser.email})
              </p>
            </div>
            <Badge
              variant={
                networkHealth === "Critical"
                  ? "danger"
                  : networkHealth === "Elevated"
                  ? "crowded"
                  : "success"
              }
            >
              Network: {networkHealth}
            </Badge>
            <Badge variant={pendingAlerts.length > 0 ? "warning" : "secondary"} className="tabular-nums">
              {pendingAlerts.length} Pending Alerts
            </Badge>
          </div>

          <Button
            size="sm"
            variant="secondary"
            onClick={async () => {
              await logoutOperator();
              setOperatorUser(null);
            }}
          >
            Sign Out
          </Button>
        </div>
      </Card>

      <ScenarioBar />

      <div className="grid gap-6 xl:grid-cols-[240px_1fr_360px] items-start">
        <div className="grid grid-cols-2 xl:grid-cols-1 gap-4">
          <Card className="p-4">
            <div className="flex items-center justify-between text-xs text-text-secondary">
              <span>Total Passengers</span>
              <Users className="h-4 w-4 text-text-muted" aria-hidden="true" />
            </div>
            <div className="mt-2 text-2xl font-bold font-mono tabular-nums">
              <NumberFlash value={totalPassengers} formatted={totalPassengers.toLocaleString()} />
            </div>
            <div className="mt-1 text-xs text-text-muted">Across 12 stations</div>
          </Card>

          <Card className={cn("p-4", criticalCount > 0 && "critical-card-pulse")}>
            <div className="flex items-center justify-between text-xs text-text-secondary">
              <span>Congested Stations</span>
              <AlertTriangle className="h-4 w-4 text-status-crowded" aria-hidden="true" />
            </div>
            <div className="mt-2 text-2xl font-bold font-mono tabular-nums">
              <NumberFlash value={congestedCount} formatted={`${congestedCount} / ${store.stations.length}`} />
            </div>
            <div className="mt-1 text-xs text-text-muted">Crowded or Critical</div>
          </Card>

          <Card className="p-4">
            <div className="flex items-center justify-between text-xs text-text-secondary">
              <span>Average Density</span>
              <Activity className="h-4 w-4 text-text-muted" aria-hidden="true" />
            </div>
            <div className="mt-2 text-2xl font-bold font-mono tabular-nums">
              <NumberFlash value={avgDensity.toFixed(2)} formatted={`${avgDensity.toFixed(2)} p/m²`} />
            </div>
            <div className="mt-1 text-xs text-text-muted">Safe &lt; 2.00 p/m²</div>
          </Card>

          <Card className="p-4">
            <div className="flex items-center justify-between text-xs text-text-secondary">
              <span>Active Alerts</span>
              <Bell className="h-4 w-4 text-status-critical" aria-hidden="true" />
            </div>
            <div className="mt-2 text-2xl font-bold font-mono tabular-nums">
              <NumberFlash value={pendingAlerts.length} />
            </div>
            <div className="mt-1 text-xs text-text-muted">Awaiting review</div>
          </Card>
        </div>

        <div className="space-y-4">
          <MetroMap
            stations={store.stations}
            selectedStationId={selectedStationId}
            onSelectStation={setSelectedStationId}
          />

          <Card className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs text-text-muted">Selected Station</div>
                <div className="flex items-center gap-2 font-semibold">
                  <span>{targetStation.name}</span>
                  <span className="font-mono text-xs text-text-secondary">{targetStation.code}</span>
                  <StatusBadge status={targetStation.status} />
                </div>
              </div>
              <div className="font-mono tabular-nums text-xs text-text-secondary">
                <NumberFlash value={targetStation.headcount} formatted={`${targetStation.headcount} pax`} /> ·{" "}
                <NumberFlash value={targetStation.density.toFixed(2)} formatted={`${targetStation.density.toFixed(2)} p/m²`} /> · Risk{" "}
                <NumberFlash value={targetStation.riskScore} formatted={`${targetStation.riskScore}/100`} />
              </div>
            </div>
          </Card>
        </div>

        <div className="space-y-4">
          <Card className="p-4">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-semibold">Alerts & Recommendations</h2>
              <Badge variant={pendingAlerts.length > 0 ? "danger" : "success"} className="tabular-nums">
                {pendingAlerts.length} urgent
              </Badge>
            </div>
            {sortedAlerts.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border-subtle p-6 text-center text-xs text-text-muted">
                No alerts triggered. All platforms operating safely.
              </div>
            ) : (
              <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                {sortedAlerts.slice(0, 8).map((alert) => {
                  const isCriticalPending =
                    alert.severity === "Critical" && alert.status === "pending";
                  return (
                    <div
                      key={alert.id}
                      className={cn(
                        "rounded-lg border border-border-subtle bg-bg-raised p-3 text-xs",
                        isCriticalPending && "critical-card-pulse"
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Badge
                          variant={
                            alert.severity === "Critical"
                              ? "danger"
                              : alert.severity === "Warning"
                              ? "crowded"
                              : "default"
                          }
                        >
                          {alert.severity}
                        </Badge>
                        <span className="font-mono tabular-nums text-[11px] text-text-muted" suppressHydrationWarning>
                          {mounted ? formatTime(alert.timestamp) : ""}
                        </span>
                      </div>
                      <div className="mt-2 font-semibold text-text-primary">{alert.title}</div>
                      <p className="mt-1 text-text-secondary">{alert.message}</p>
                      <p className="mt-1 font-medium text-text-primary">
                        Action: {alert.operatorNote ?? alert.recommendedAction}
                      </p>

                      {editingAlertId === alert.id ? (
                        <div className="mt-2 flex gap-2">
                          <input
                            value={modifyNote}
                            onChange={(e) => setModifyNote(e.target.value)}
                            placeholder="Custom operator action..."
                            className="flex-1 rounded-lg border border-border-strong bg-bg-surface px-2 py-1 text-xs text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg-base"
                          />
                          <Button
                            size="sm"
                            onClick={() => {
                              updateAlertAction(alert.id, "modified", modifyNote);
                              setEditingAlertId(null);
                            }}
                          >
                            Save
                          </Button>
                        </div>
                      ) : alert.status === "pending" ? (
                        <div className="mt-2 flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            onClick={() => updateAlertAction(alert.id, "approved")}
                          >
                            <Check className="h-3 w-3" aria-hidden="true" /> Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setEditingAlertId(alert.id);
                              setModifyNote(alert.recommendedAction);
                            }}
                          >
                            <Edit3 className="h-3 w-3" aria-hidden="true" /> Modify
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => updateAlertAction(alert.id, "dismissed")}
                          >
                            <X className="h-3 w-3" aria-hidden="true" /> Dismiss
                          </Button>
                        </div>
                      ) : (
                        <div className="mt-2">
                          <Badge
                            variant={
                              alert.status === "approved"
                                ? "success"
                                : alert.status === "modified"
                                ? "default"
                                : "secondary"
                            }
                          >
                            {alert.status}
                          </Badge>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          <Card className="p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Megaphone className="h-4 w-4 text-text-primary" aria-hidden="true" />
                <h2 className="text-sm font-semibold">Bilingual PA Announcement</h2>
              </div>
              <Button size="sm" onClick={generateAnnouncement} disabled={announcing}>
                {announcing ? "Generating..." : `Generate (${targetStation.code})`}
              </Button>
            </div>
            {announcement ? (
              <div className="mt-4 space-y-2 text-xs">
                <div className="rounded-lg border border-border-subtle bg-bg-raised p-3">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="font-semibold text-text-primary">English</span>
                    <Badge variant="secondary">
                      {announcement.source === "gemini" ? "Gemini AI" : "Simulated"}
                    </Badge>
                  </div>
                  <p className="text-text-secondary">{announcement.english}</p>
                </div>
                <div className="rounded-lg border border-border-subtle bg-bg-raised p-3">
                  <div className="mb-1 font-semibold text-text-primary">हिन्दी (Hindi)</div>
                  <p className="text-text-secondary">{announcement.hindi}</p>
                </div>
              </div>
            ) : (
              <p className="mt-4 text-xs text-text-muted">
                Select a station on the map or table to generate an English & Hindi passenger advisory.
              </p>
            )}
          </Card>
        </div>
      </div>

      <Card className="p-4 overflow-x-auto">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-semibold">Live Station Telemetry (Sorted by Risk)</h2>
          <span className="font-mono tabular-nums text-xs text-text-muted">
            Tick #{store.tickCount}
          </span>
        </div>
        <table className="w-full text-left text-xs">
          <thead className="border-b border-border-subtle text-text-secondary">
            <tr>
              <th className="py-2 pr-4">Station</th>
              <th className="py-2 pr-4">Lines</th>
              <th className="py-2 pr-4">Passengers</th>
              <th className="py-2 pr-4">Density</th>
              <th className="py-2 pr-4">Trend</th>
              <th className="py-2 pr-4">Risk</th>
              <th className="py-2">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-subtle">
            {sortedStations.map((s) => {
              const dimmed =
                focusMode && s.status !== "Critical" && s.status !== "Crowded";
              return (
                <tr
                  key={s.stationId}
                  onClick={() => setSelectedStationId(s.stationId)}
                  className={cn(
                    "cursor-pointer transition-colors hover:bg-bg-hover",
                    selectedStationId === s.stationId && "bg-bg-raised",
                    dimmed && "opacity-35"
                  )}
                >
                  <td className="py-3 pr-4 font-medium text-text-primary">
                    {s.name}{" "}
                    <span className="font-mono text-[11px] text-text-muted">{s.code}</span>
                  </td>
                  <td className="py-3 pr-4 text-text-secondary">{s.lines.join(" / ")}</td>
                  <td className="py-3 pr-4 font-mono tabular-nums">
                    <NumberFlash value={s.headcount} />
                  </td>
                  <td className="py-3 pr-4 font-mono tabular-nums">
                    <NumberFlash value={s.density.toFixed(2)} formatted={`${s.density.toFixed(2)} p/m²`} />
                  </td>
                  <td className="py-3 pr-4">
                    {s.trend === "rising" ? (
                      <span className="inline-flex items-center gap-1 font-medium text-status-critical">
                        <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" /> rising
                      </span>
                    ) : s.trend === "falling" ? (
                      <span className="inline-flex items-center gap-1 font-medium text-status-safe">
                        <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" /> falling
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-text-muted">
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" /> steady
                      </span>
                    )}
                  </td>
                  <td className="py-3 pr-4 font-mono tabular-nums font-semibold">
                    <NumberFlash value={s.riskScore} />
                  </td>
                  <td className="py-3">
                    <StatusBadge status={s.status} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>

      <AgentConsole />
    </div>
  );
}
