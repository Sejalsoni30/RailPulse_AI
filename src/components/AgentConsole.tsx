"use client";

import { VirtualList } from "@/components/VirtualList";
import { Badge, Button, Card } from "@/components/ui/primitives";
import {
  appendAgentMessages,
  updatePlanStatus,
  useAgentSlice,
  useIsMounted,
  useMetroZustand,
} from "@/lib/store";
import { formatTime } from "@/lib/utils";
import type { AgentMessage, AgentPlan, AgentRole } from "@/types/metro";
import {
  Bot,
  Check,
  Code2,
  Compass,
  Eye,
  Play,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  X,
} from "lucide-react";
import { memo, useCallback, useState } from "react";

const AGENT_ROLE_META: Record<
  AgentRole,
  {
    icon: typeof Bot;
    style: { backgroundColor: string; borderColor: string; color: string };
  }
> = {
  Monitoring: {
    icon: Eye,
    style: {
      backgroundColor: "var(--bg-surface)",
      borderColor: "var(--border-strong)",
      color: "var(--text-primary)",
    },
  },
  Prediction: {
    icon: TrendingUp,
    style: {
      backgroundColor: "var(--bg-surface)",
      borderColor: "var(--border-strong)",
      color: "var(--text-primary)",
    },
  },
  Routing: {
    icon: Compass,
    style: {
      backgroundColor: "var(--bg-surface)",
      borderColor: "var(--border-strong)",
      color: "var(--text-primary)",
    },
  },
  Safety: {
    icon: ShieldAlert,
    style: {
      backgroundColor: "var(--bg-surface)",
      borderColor: "var(--border-strong)",
      color: "var(--text-primary)",
    },
  },
  Orchestrator: {
    icon: Bot,
    style: {
      backgroundColor: "var(--btn-primary-bg)",
      borderColor: "var(--btn-primary-bg)",
      color: "var(--btn-primary-fg)",
    },
  },
};

const AgentLogRow = memo(function AgentLogRow({
  m,
  mounted,
}: {
  m: AgentMessage;
  mounted: boolean;
}) {
  const meta = AGENT_ROLE_META[m.role] ?? AGENT_ROLE_META.Orchestrator;
  const RoleIcon = meta.icon;
  return (
    <div className="mb-2 rounded-lg border border-border-subtle bg-bg-raised p-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <span
          style={meta.style}
          className="inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] font-semibold"
        >
          <RoleIcon className="h-3 w-3" aria-hidden="true" />
          {m.role} Agent
        </span>
        <span className="font-mono tabular-nums text-[11px] text-text-muted" suppressHydrationWarning>
          {mounted ? formatTime(m.timestamp) : "--:--:--"}
        </span>
      </div>
      <p className="mt-2 text-text-primary leading-relaxed line-clamp-2">{m.reasoning}</p>
      <p className="mt-1 font-medium text-text-secondary truncate">→ {m.summary}</p>
    </div>
  );
});

export function AgentConsole() {
  const { messages, plans } = useAgentSlice();
  const mounted = useIsMounted();
  const [running, setRunning] = useState(false);
  const [showJson, setShowJson] = useState(false);
  const [liveStreamMessages, setLiveStreamMessages] = useState<AgentMessage[]>([]);
  const [error, setError] = useState<string | null>(null);

  const runAgents = useCallback(async () => {
    setRunning(true);
    setError(null);
    setLiveStreamMessages([]);
    const collectedMessages: AgentMessage[] = [];
    let collectedPlan: AgentPlan | undefined;
    const { stations, scenario } = useMetroZustand.getState();

    try {
      const res = await fetch("/api/agents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stations, scenario }),
      });
      if (!res.ok || !res.body) {
        throw new Error(`Agent stream failed (${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const chunks = buffer.split("\n\n");
        buffer = chunks.pop() ?? "";

        for (const chunk of chunks) {
          const line = chunk.trim();
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (payload === "[DONE]") continue;
          const parsed = JSON.parse(payload);
          if (parsed.type === "message") {
            const msg = parsed.payload as AgentMessage;
            collectedMessages.push(msg);
            setLiveStreamMessages((prev) => [...prev, msg]);
          } else if (parsed.type === "plan") {
            collectedPlan = parsed.payload as AgentPlan;
          } else if (parsed.type === "error") {
            throw new Error(parsed.payload);
          }
        }
      }

      if (collectedMessages.length > 0 || collectedPlan) {
        appendAgentMessages(collectedMessages, collectedPlan);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run multi-agent stream");
    } finally {
      setRunning(false);
    }
  }, []);

  const displayedMessages =
    liveStreamMessages.length > 0 ? liveStreamMessages : messages;
  const latestPlan = plans[0];

  return (
    <Card className="p-4 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Bot className="h-5 w-5 text-text-primary" aria-hidden="true" />
          <div>
            <h2 className="text-sm font-semibold">Multi-Agent Reasoning Console</h2>
            <p className="text-xs text-text-secondary">
              Monitoring → Prediction → Routing → Safety → Orchestrator (capped 100 logs)
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {latestPlan && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setShowJson((v) => !v)}
            >
              <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
              {showJson ? "Plain View" : "JSON View"}
            </Button>
          )}
          <Button size="sm" variant="primary" onClick={runAgents} disabled={running}>
            {running ? (
              <Sparkles className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {running ? "Streaming..." : "Run Agents"}
          </Button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] px-3 py-2 text-xs text-[var(--status-critical-fg)]"
        >
          {error}
        </div>
      )}

      {displayedMessages.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border-subtle p-6 text-center text-xs text-text-muted">
          Click &ldquo;Run Agents&rdquo; to stream multi-agent reasoning for the active metro state.
        </div>
      ) : (
        <VirtualList
          items={displayedMessages}
          itemHeight={106}
          maxHeight={288}
          getKey={(m) => m.id}
          renderItem={(m) => <AgentLogRow m={m} mounted={mounted} />}
        />
      )}

      {latestPlan && (
        <div className="rounded-xl border border-border-strong bg-bg-raised p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-text-primary">Orchestrator Plan</span>
              <Badge variant="secondary">
                {latestPlan.source === "gemini" ? "Gemini Live" : "Simulated AI"}
              </Badge>
              <Badge
                variant={
                  latestPlan.status === "approved"
                    ? "success"
                    : latestPlan.status === "dismissed"
                    ? "secondary"
                    : "default"
                }
              >
                {latestPlan.status}
              </Badge>
            </div>
            {latestPlan.status === "pending" && (
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  onClick={() => updatePlanStatus(latestPlan.runId, "approved")}
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  Approve Plan
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => updatePlanStatus(latestPlan.runId, "dismissed")}
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  Dismiss
                </Button>
              </div>
            )}
          </div>

          {showJson ? (
            <pre className="mt-3 max-h-48 overflow-auto rounded-lg border border-border-subtle bg-bg-base p-3 font-mono text-[11px] text-text-primary">
              {JSON.stringify(latestPlan.jsonPayload, null, 2)}
            </pre>
          ) : (
            <div className="mt-3 space-y-2 text-xs">
              <div className="font-semibold text-text-primary">{latestPlan.headline}</div>
              <p className="text-text-secondary">{latestPlan.summary}</p>
              <ul className="mt-2 space-y-2">
                {latestPlan.actions.map((act, i) => (
                  <li key={`${act.targetStationId}-${i}`} className="flex items-center gap-2">
                    <Badge
                      variant={
                        act.priority === "high"
                          ? "danger"
                          : act.priority === "medium"
                          ? "crowded"
                          : "default"
                      }
                    >
                      {act.priority}
                    </Badge>
                    <span className="text-text-primary">
                      <strong>{act.stationName}:</strong> {act.action}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
