import type {
  AgentMessage,
  AgentPlan,
  AgentRole,
  ScenarioId,
  StationState,
} from "@/types/metro";

export const AGENT_PROMPT_TEMPLATES: Record<AgentRole, string> = {
  Monitoring:
    "You are the RailPulse Monitoring Agent. Inspect live headcounts, platform density (p/m²), and risk scores across Delhi Metro stations. Identify top 3 congestion hotspots and rising trends.",
  Prediction:
    "You are the RailPulse Prediction Agent. Evaluate 15-45 min crowd momentum and rush-hour curve. State where density will breach 2.0 p/m² (Crowded) or 3.5 p/m² (Critical) next.",
  Routing:
    "You are the RailPulse Routing Agent. Propose passenger diversion paths avoiding overloaded interchanges (e.g., routing via Mandi House-Central Secretariat instead of Rajiv Chowk).",
  Safety:
    "You are the RailPulse Safety Agent. Recommend concrete gate throttling, escalator control, marshal deployment, and passenger PA advisories for stations above risk 65.",
  Orchestrator:
    "You are the RailPulse Orchestrator. Synthesize Monitoring, Prediction, Routing, and Safety findings into an actionable plain-language plan and strict JSON action array.",
};

export interface OrchestrationResult {
  messages: AgentMessage[];
  plan: AgentPlan;
}

export function buildFallbackOrchestration(
  stations: StationState[],
  scenario: ScenarioId,
  now = Date.now()
): OrchestrationResult {
  const runId = `run-${now}`;
  const sorted = [...stations].sort((a, b) => b.riskScore - a.riskScore);
  const top = sorted.slice(0, 3);
  const primary = top[0];
  const secondary = top[1] ?? top[0];

  const steps: { role: AgentRole; reasoning: string; summary: string }[] = [
    {
      role: "Monitoring",
      reasoning: `Scanned ${stations.length} stations under "${scenario}" profile. Top density at ${primary.name} (${primary.density.toFixed(2)} p/m², ${primary.headcount} pax, risk ${primary.riskScore}/100), followed by ${secondary.name} (${secondary.density.toFixed(2)} p/m²).`,
      summary: `${top.filter((s) => s.status === "Crowded" || s.status === "Critical").length} priority hotspots detected; ${primary.name} requires immediate load relief.`,
    },
    {
      role: "Prediction",
      reasoning: `Short-term momentum shows ${primary.trend} flow at ${primary.name}. Without intervention, 15–30 min density is projected at ${Math.min(4.4, primary.density * 1.18).toFixed(2)} p/m².`,
      summary: `Peak window approaching at ${primary.name} and ${secondary.name} within 15–25 minutes.`,
    },
    {
      role: "Routing",
      reasoning: `Evaluated interchange alternatives. Diverting cross-line commuters away from ${primary.name} via Mandi House ↔ Central Secretariat saves ~28% platform dwell load.`,
      summary: `Activate passenger app advisory promoting Least-crowded bypass corridors.`,
    },
    {
      role: "Safety",
      reasoning: `Evaluated platform risk (${primary.riskScore}/100) and headway ETA (${primary.platforms[0]?.nextTrainEtaMin ?? 3} min). Gate inflow throttling by 20% keeps density below Critical 3.5 p/m².`,
      summary: `Deploy platform marshals at ${primary.name} and broadcast bilingual EN/HI boarding guidance.`,
    },
    {
      role: "Orchestrator",
      reasoning: `Consolidated 4 specialist outputs into coordinated mitigation plan targeting ${primary.name} and ${secondary.name}.`,
      summary: `Execute 3-step crowd relief across gates, headway dispatch, and passenger rerouting.`,
    },
  ];

  const messages: AgentMessage[] = steps.map((s, idx) => ({
    id: `${runId}-m${idx + 1}`,
    runId,
    role: s.role,
    reasoning: s.reasoning,
    summary: s.summary,
    timestamp: now + idx * 300,
  }));

  const actions = top.map((st, idx) => ({
    targetStationId: st.stationId,
    stationName: st.name,
    action:
      idx === 0
        ? `Throttle AFC entry gates 20% at ${st.name} & inject extra short-loop rake`
        : idx === 1
        ? `Open auxiliary concourse exit & divert interchange flow from ${primary.name}`
        : `Broadcast bilingual platform distribution advisory at ${st.name}`,
    priority: (idx === 0 ? "high" : idx === 1 ? "medium" : "low") as
      | "high"
      | "medium"
      | "low",
  }));

  const plan: AgentPlan = {
    runId,
    headline: `Mitigate ${primary.status} Congestion at ${primary.name}`,
    summary: `Orchestrator recommends immediate gate pacing at ${primary.name} (${primary.density.toFixed(2)} p/m²), interchange diversion via Mandi House / Central Secretariat, and bilingual passenger alerts.`,
    actions,
    jsonPayload: {
      runId,
      scenario,
      primaryHotspot: primary.stationId,
      targetMaxDensity: 2.2,
      actions,
    },
    source: "fallback",
    status: "pending",
    timestamp: now + 1500,
  };

  return { messages, plan };
}

export async function runMultiAgentWithGemini(
  stations: StationState[],
  scenario: ScenarioId
): Promise<OrchestrationResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  const fallback = buildFallbackOrchestration(stations, scenario);
  if (!apiKey) return fallback;

  const snapshot = stations
    .map((s) => `${s.name}(${s.code}): ${s.headcount}pax, ${s.density}p/m2, ${s.status}, risk=${s.riskScore}`)
    .join("; ");

  const prompt = `Coordinate 5 metro intelligence agents (${Object.keys(AGENT_PROMPT_TEMPLATES).join(", ")}) for Delhi Metro under scenario "${scenario}".
Live telemetry: ${snapshot}

Return strict JSON:
{
  "steps": [
    {"role": "Monitoring"|"Prediction"|"Routing"|"Safety"|"Orchestrator", "reasoning": string, "summary": string}
  ],
  "plan": {
    "headline": string,
    "summary": string,
    "actions": [{"targetStationId": string, "stationName": string, "action": string, "priority": "high"|"medium"|"low"}]
  }
}`;

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json" },
        }),
      }
    );

    if (!res.ok) return fallback;
    const data = await res.json();
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    const parsed = raw ? JSON.parse(raw) : null;
    if (!Array.isArray(parsed?.steps) || !parsed?.plan?.headline) return fallback;

    const now = Date.now();
    const runId = `run-${now}`;
    const messages: AgentMessage[] = parsed.steps.map(
      (s: { role: AgentRole; reasoning: string; summary: string }, i: number) => ({
        id: `${runId}-m${i + 1}`,
        runId,
        role: s.role,
        reasoning: s.reasoning,
        summary: s.summary,
        timestamp: now + i * 250,
      })
    );

    const plan: AgentPlan = {
      runId,
      headline: String(parsed.plan.headline),
      summary: String(parsed.plan.summary || ""),
      actions: Array.isArray(parsed.plan.actions) ? parsed.plan.actions : fallback.plan.actions,
      jsonPayload: parsed.plan,
      source: "gemini",
      status: "pending",
      timestamp: now + 1200,
    };
    return { messages, plan };
  } catch {
    return fallback;
  }
}
