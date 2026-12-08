"use client";

import { NumberFlash } from "@/components/NumberFlash";
import { VirtualList } from "@/components/VirtualList";
import { Badge, Button, Card, Skeleton, StatusBadge } from "@/components/ui/primitives";
import { logoutOperator, subscribeDashboardRealtime } from "@/lib/firebase";
import {
  applyExternalAlerts,
  applyExternalStations,
  setExternalStatus,
  setOperatorUser,
  updateAlertAction,
  useIsMounted,
  useMetroZustand,
  useStationById,
} from "@/lib/store";
import { useUiSettings } from "@/lib/theme";
import { cn, formatTime } from "@/lib/utils";
import type { AlertItem, StationState } from "@/types/metro";
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Bell,
  Check,
  Edit3,
  Megaphone,
  Users,
  X,
} from "lucide-react";
import dynamic from "next/dynamic";
import { memo, useCallback, useEffect, useMemo, useState } from "react";

const MetroMap = dynamic(
  () => import("@/components/MetroMap").then((m) => m.MetroMap),
  { ssr: false, loading: () => <Skeleton className="h-90 w-full" /> }
);
const ScenarioBar = dynamic(
  () => import("@/components/ScenarioBar").then((m) => m.ScenarioBar),
  { ssr: false, loading: () => <Skeleton className="h-24 w-full" /> }
);
const AgentConsole = dynamic(
  () => import("@/components/AgentConsole").then((m) => m.AgentConsole),
  { ssr: false, loading: () => <Skeleton className="h-64 w-full" /> }
);

const StationRow = memo(function StationRow({
  s,
  selected,
  dimmed,
  onSelect,
}: {
  s: StationState;
  selected: boolean;
  dimmed: boolean;
  onSelect: (id: string) => void;
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelect(s.stationId)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect(s.stationId);
        }
      }}
      className={cn(
        "grid grid-cols-[1.5fr_0.9fr_0.8fr_0.9fr_0.8fr_0.5fr_0.9fr] items-center gap-2 border-b border-border-subtle px-2 py-2.5 text-xs cursor-pointer transition-colors hover:bg-bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
        selected && "bg-bg-raised",
        dimmed && "opacity-35"
      )}
    >
      <div className="font-medium text-text-primary truncate">
        {s.name} <span className="font-mono text-[11px] text-text-muted">{s.code}</span>
      </div>
      <div className="text-text-secondary truncate">{s.lines.join(" / ")}</div>
      <div className="font-mono tabular-nums">
        <NumberFlash value={s.headcount} />
      </div>
      <div className="font-mono tabular-nums">
        <NumberFlash value={s.density.toFixed(2)} formatted={`${s.density.toFixed(2)} p/m²`} />
      </div>
      <div>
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
      </div>
      <div className="font-mono tabular-nums font-semibold">
        <NumberFlash value={s.riskScore} />
      </div>
      <div>
        <StatusBadge status={s.status} />
      </div>
    </div>
  );
});

const AlertCardItem = memo(function AlertCardItem({
  alert,
  mounted,
  isEditing,
  modifyNote,
  onStartEdit,
  onChangeNote,
  onSaveNote,
}: {
  alert: AlertItem;
  mounted: boolean;
  isEditing: boolean;
  modifyNote: string;
  onStartEdit: (id: string, note: string) => void;
  onChangeNote: (val: string) => void;
  onSaveNote: (id: string, note: string) => void;
}) {
  const isCriticalPending = alert.severity === "Critical" && alert.status === "pending";
  return (
    <div
      className={cn(
        "mb-2 rounded-lg border border-border-subtle bg-bg-raised p-3 text-xs",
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
      <div className="mt-1.5 font-semibold text-text-primary truncate">{alert.title}</div>
      <p className="mt-0.5 text-text-secondary line-clamp-2">{alert.message}</p>
      <p className="mt-1 font-medium text-text-primary truncate">
        Action: {alert.operatorNote ?? alert.recommendedAction}
      </p>

      {isEditing ? (
        <div className="mt-2 flex gap-2">
          <input
            value={modifyNote}
            onChange={(e) => onChangeNote(e.target.value)}
            aria-label="Custom operator action"
            placeholder="Custom operator action..."
            className="flex-1 rounded-lg border border-border-strong bg-bg-surface px-2 py-1 text-xs text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
          />
          <Button size="sm" onClick={() => onSaveNote(alert.id, modifyNote)}>
            Save
          </Button>
        </div>
      ) : alert.status === "pending" ? (
        <div className="mt-2 flex flex-wrap gap-2">
          <Button size="sm" onClick={() => updateAlertAction(alert.id, "approved")}>
            <Check className="h-3 w-3" aria-hidden="true" /> Approve
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => onStartEdit(alert.id, alert.recommendedAction)}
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
});

export function ControlRoomView() {
  const mounted = useIsMounted();
  const { focusMode } = useUiSettings();
  const stations = useMetroZustand((s) => s.stations);
  const alerts = useMetroZustand((s) => s.alerts);
  const tickCount = useMetroZustand((s) => s.tickCount);
  const operatorUser = useMetroZustand((s) => s.operatorUser);
  const scenario = useMetroZustand((s) => s.scenario);

  const [selectedStationId, setSelectedStationId] = useState("rajiv-chowk");
  const selectedStation = useStationById(selectedStationId) ?? stations[0];
  const [editingAlertId, setEditingAlertId] = useState<string | null>(null);
  const [modifyNote, setModifyNote] = useState("");
  const [announcement, setAnnouncement] = useState<{
    english: string;
    hindi: string;
    source: string;
  } | null>(null);
  const [announcing, setAnnouncing] = useState(false);

  useEffect(() => {
    const unsub = subscribeDashboardRealtime(
      {
        onStatusChange: (status) => setExternalStatus(status),
        onStationsSnapshot: (next) => applyExternalStations(next),
        onAlertsSnapshot: (next) => applyExternalAlerts(next),
      },
      { includeAlerts: true }
    );
    return unsub;
  }, []);

  const handleStartEdit = useCallback((id: string, note: string) => {
    setEditingAlertId(id);
    setModifyNote(note);
  }, []);

  const handleSaveNote = useCallback((id: string, note: string) => {
    updateAlertAction(id, "modified", note);
    setEditingAlertId(null);
  }, []);

  const sortedAlerts = useMemo(() => {
    return [...alerts].sort((a, b) => {
      const statusWeight = (s: string) => (s === "pending" ? 0 : 1);
      const sevWeight = (sv: string) => (sv === "Critical" ? 0 : sv === "Warning" ? 1 : 2);
      const diffStatus = statusWeight(a.status) - statusWeight(b.status);
      if (diffStatus !== 0) return diffStatus;
      const diffSev = sevWeight(a.severity) - sevWeight(b.severity);
      if (diffSev !== 0) return diffSev;
      return b.timestamp - a.timestamp;
    });
  }, [alerts]);

  const sortedStations = useMemo(
    () => [...stations].sort((a, b) => b.riskScore - a.riskScore),
    [stations]
  );

  const totalPassengers = stations.reduce((sum, s) => sum + s.headcount, 0);
  const congestedCount = stations.filter(
    (s) => s.status === "Crowded" || s.status === "Critical"
  ).length;
  const criticalCount = stations.filter((s) => s.status === "Critical").length;
  const avgDensity =
    stations.reduce((sum, s) => sum + s.density, 0) / Math.max(1, stations.length);
  const pendingCount = alerts.filter((a) => a.status === "pending").length;
  const networkHealth =
    criticalCount > 0 ? "Critical" : congestedCount > 2 ? "Elevated" : "Healthy";

  const generateAnnouncement = async () => {
    setAnnouncing(true);
    try {
      const res = await fetch("/api/announce", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          stationName: selectedStation.name,
          status: selectedStation.status,
          density: selectedStation.density,
          action: selectedStation.platforms[0]?.recommendedAction,
          scenario,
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
                {operatorUser?.name} ({operatorUser?.email})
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
            <Badge variant={pendingCount > 0 ? "warning" : "secondary"} className="tabular-nums">
              {pendingCount} Pending Alerts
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
              <NumberFlash value={congestedCount} formatted={`${congestedCount} / ${stations.length}`} />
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
              <NumberFlash value={pendingCount} />
            </div>
            <div className="mt-1 text-xs text-text-muted">Awaiting review</div>
          </Card>
        </div>

        <div className="space-y-4">
          <MetroMap
            stations={stations}
            selectedStationId={selectedStationId}
            onSelectStation={setSelectedStationId}
          />

          <Card className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs text-text-muted">Selected Station</div>
                <div className="flex items-center gap-2 font-semibold">
                  <span>{selectedStation.name}</span>
                  <span className="font-mono text-xs text-text-secondary">{selectedStation.code}</span>
                  <StatusBadge status={selectedStation.status} />
                </div>
              </div>
              <div className="font-mono tabular-nums text-xs text-text-secondary">
                <NumberFlash value={selectedStation.headcount} formatted={`${selectedStation.headcount} pax`} /> ·{" "}
                <NumberFlash value={selectedStation.density.toFixed(2)} formatted={`${selectedStation.density.toFixed(2)} p/m²`} /> · Risk{" "}
                <NumberFlash value={selectedStation.riskScore} formatted={`${selectedStation.riskScore}/100`} />
              </div>
            </div>
          </Card>
        </div>

        <div className="space-y-4">
          <Card className="p-4">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-semibold">Alerts & Recommendations</h2>
              <Badge variant={pendingCount > 0 ? "danger" : "success"} className="tabular-nums">
                {pendingCount} urgent
              </Badge>
            </div>
            {sortedAlerts.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border-subtle p-6 text-center text-xs text-text-muted">
                No alerts triggered. All platforms operating safely.
              </div>
            ) : (
              <VirtualList
                items={sortedAlerts}
                itemHeight={142}
                maxHeight={384}
                getKey={(a) => a.id}
                renderItem={(alert) => (
                  <AlertCardItem
                    alert={alert}
                    mounted={mounted}
                    isEditing={editingAlertId === alert.id}
                    modifyNote={modifyNote}
                    onStartEdit={handleStartEdit}
                    onChangeNote={setModifyNote}
                    onSaveNote={handleSaveNote}
                  />
                )}
              />
            )}
          </Card>

          <Card className="p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Megaphone className="h-4 w-4 text-text-primary" aria-hidden="true" />
                <h2 className="text-sm font-semibold">Bilingual PA Announcement</h2>
              </div>
              <Button size="sm" onClick={generateAnnouncement} disabled={announcing}>
                {announcing ? "Generating..." : `Generate (${selectedStation.code})`}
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
            Tick #{tickCount}
          </span>
        </div>
        <div className="min-w-170">
          <div className="grid grid-cols-[1.5fr_0.9fr_0.8fr_0.9fr_0.8fr_0.5fr_0.9fr] gap-2 border-b border-border-subtle px-2 py-2 text-xs font-semibold text-text-secondary">
            <div>Station</div>
            <div>Lines</div>
            <div>Passengers</div>
            <div>Density</div>
            <div>Trend</div>
            <div>Risk</div>
            <div>Status</div>
          </div>
          <VirtualList
            items={sortedStations}
            itemHeight={44}
            maxHeight={360}
            getKey={(s) => s.stationId}
            renderItem={(s) => (
              <StationRow
                s={s}
                selected={selectedStationId === s.stationId}
                dimmed={focusMode && s.status !== "Critical" && s.status !== "Crowded"}
                onSelect={setSelectedStationId}
              />
            )}
          />
        </div>
      </Card>

      <AgentConsole />
    </div>
  );
}
