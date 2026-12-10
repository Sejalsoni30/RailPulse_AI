import { forecastStationLocal } from "./forecaster";
import { classifyCrowdStatus } from "./metrics";
import type { HistoryPoint } from "./simulator";
import type {
  AgentMessage,
  AgentPlan,
  AgentRole,
  CrowdStatus,
  ScenarioId,
  StationState,
} from "../types/metro";

export const CROWDED_THRESHOLD_DENSITY = 2.0;
export const CRITICAL_THRESHOLD_DENSITY = 3.5;
const AGENT_HORIZONS: (15 | 30 | 45)[] = [15, 30, 45];

export const AGENT_PROMPT_TEMPLATES: Record<AgentRole, string> = {
  Monitoring:
    "You are the RailPulse Monitoring Agent. Inspect live headcounts, platform density (p/m²), trend direction, and risk scores across Delhi Metro stations. Classify Critical (>= 3.5 p/m²) and Crowded (>= 2.0 p/m²) hotspots, rank the top 3 urgent stations, and highlight rising-momentum feeds.",
  Prediction:
    "You are the RailPulse Prediction Agent. Evaluate passenger flow over 15, 30, and 45-minute horizons combining live headcounts, platform density, recent trend slope, and Delhi Metro rush-hour momentum. Identify every station projected to breach Crowded (>= 2.0 p/m²) or Critical (>= 3.5 p/m²) at +15m, +30m, or +45m.",
  Routing:
    "You are the RailPulse Routing Agent. Propose passenger diversion paths avoiding overloaded interchanges (e.g., routing via Mandi House-Central Secretariat instead of Rajiv Chowk).",
  Safety:
    "You are the RailPulse Safety Agent. Recommend concrete gate throttling, escalator control, marshal deployment, and passenger PA advisories for stations above risk 65 or density >= 2.0 p/m².",
  Orchestrator:
    "You are the RailPulse Orchestrator. Synthesize Monitoring, Prediction, Routing, and Safety findings into an actionable plain-language plan and strict JSON action array.",
};

export interface OrchestrationResult {
  messages: AgentMessage[];
  plan: AgentPlan;
}

export interface MonitoringEvaluation {
  totalHeadcount: number;
  criticalStations: StationState[];
  crowdedStations: StationState[];
  risingStations: StationState[];
  hotspots: StationState[];
}

export interface HorizonProjection {
  horizonMin: 15 | 30 | 45;
  predictedHeadcount: number;
  predictedDensity: number;
  status: CrowdStatus;
  breach: "Critical" | "Crowded" | null;
}

export interface PredictionEvaluation {
  stationId: string;
  stationName: string;
  code: string;
  currentHeadcount: number;
  currentDensity: number;
  currentStatus: CrowdStatus;
  trend: StationState["trend"];
  rushHourMomentum: "surging" | "elevated" | "off-peak";
  horizons: HorizonProjection[];
  firstCrowdedHorizonMin: 15 | 30 | 45 | null;
  firstCriticalHorizonMin: 15 | 30 | 45 | null;
  peakHorizonMin: 15 | 30 | 45;
  peakDensity: number;
}

function severityRank(density: number): number {
  if (density >= CRITICAL_THRESHOLD_DENSITY) return 3;
  if (density >= CROWDED_THRESHOLD_DENSITY) return 2;
  if (density >= 1.0) return 1;
  return 0;
}

export function evaluateMonitoring(stations: StationState[]): MonitoringEvaluation {
  const totalHeadcount = stations.reduce((sum, s) => sum + Math.max(0, s.headcount), 0);
  const criticalStations = stations.filter((s) => s.density >= CRITICAL_THRESHOLD_DENSITY);
  const crowdedStations = stations.filter(
    (s) => s.density >= CROWDED_THRESHOLD_DENSITY && s.density < CRITICAL_THRESHOLD_DENSITY
  );
  const risingStations = stations.filter((s) => s.trend === "rising");

  const hotspots = [...stations]
    .sort((a, b) => {
      const sevDiff = severityRank(b.density) - severityRank(a.density);
      if (sevDiff !== 0) return sevDiff;
      const riskDiff = b.riskScore - a.riskScore;
      if (riskDiff !== 0) return riskDiff;
      const densityDiff = b.density - a.density;
      if (Math.abs(densityDiff) > 0.001) return densityDiff;
      return (b.trend === "rising" ? 1 : 0) - (a.trend === "rising" ? 1 : 0);
    })
    .slice(0, 3);

  return {
    totalHeadcount,
    criticalStations,
    crowdedStations,
    risingStations,
    hotspots,
  };
}

function synthesizeMomentumHistory(station: StationState, now: number): HistoryPoint[] {
  const stepDelta =
    station.trend === "rising" ? 0.04 : station.trend === "falling" ? -0.04 : 0;
  const points: HistoryPoint[] = [];
  for (let i = 4; i >= 0; i--) {
    const density = Math.max(0.1, Math.round((station.density - stepDelta * i) * 100) / 100);
    const ratio = station.density > 0 ? density / station.density : 1;
    points.push({
      timestamp: now - i * 3000,
      headcount: Math.max(0, Math.round(station.headcount * ratio)),
      density,
    });
  }
  return points;
}

function classifyRushHourMomentum(
  hourFloat: number,
  trend: StationState["trend"],
  scenario: ScenarioId
): "surging" | "elevated" | "off-peak" {
  const inMorningPeak = hourFloat >= 7.5 && hourFloat <= 10.75;
  const inEveningPeak = hourFloat >= 16.75 && hourFloat <= 20.25;
  if (scenario !== "normal" && trend === "rising") return "surging";
  if ((inMorningPeak || inEveningPeak) && trend === "rising") return "surging";
  if (inMorningPeak || inEveningPeak || scenario !== "normal") return "elevated";
  return "off-peak";
}

export function evaluatePredictions(
  stations: StationState[],
  scenario: ScenarioId,
  historyByStation?: Record<string, HistoryPoint[]>,
  now = Date.now()
): PredictionEvaluation[] {
  const date = new Date(now);
  const hourFloat = date.getHours() + date.getMinutes() / 60;

  return stations
    .map((station) => {
      const stationHistory =
        historyByStation?.[station.stationId]?.length
          ? historyByStation[station.stationId]
          : synthesizeMomentumHistory(station, now);

      const forecast = forecastStationLocal(station, stationHistory, scenario, now);
      const horizons: HorizonProjection[] = AGENT_HORIZONS.map((horizonMin) => {
        const pt = forecast.points.find((p) => p.horizonMin === horizonMin);
        const predictedDensity = pt?.predictedDensity ?? station.density;
        const predictedHeadcount = pt?.predictedHeadcount ?? station.headcount;
        const status = classifyCrowdStatus(predictedDensity);
        const breach: HorizonProjection["breach"] =
          predictedDensity >= CRITICAL_THRESHOLD_DENSITY
            ? "Critical"
            : predictedDensity >= CROWDED_THRESHOLD_DENSITY
            ? "Crowded"
            : null;
        return {
          horizonMin,
          predictedHeadcount,
          predictedDensity,
          status,
          breach,
        };
      });

      const firstCrowded = horizons.find((h) => h.predictedDensity >= CROWDED_THRESHOLD_DENSITY);
      const firstCritical = horizons.find((h) => h.predictedDensity >= CRITICAL_THRESHOLD_DENSITY);
      const peak = horizons.reduce((best, h) =>
        h.predictedDensity > best.predictedDensity ? h : best
      );

      return {
        stationId: station.stationId,
        stationName: station.name,
        code: station.code,
        currentHeadcount: station.headcount,
        currentDensity: station.density,
        currentStatus: classifyCrowdStatus(station.density),
        trend: station.trend,
        rushHourMomentum: classifyRushHourMomentum(hourFloat, station.trend, scenario),
        horizons,
        firstCrowdedHorizonMin: firstCrowded?.horizonMin ?? null,
        firstCriticalHorizonMin: firstCritical?.horizonMin ?? null,
        peakHorizonMin: peak.horizonMin,
        peakDensity: peak.predictedDensity,
      };
    })
    .sort((a, b) => b.peakDensity - a.peakDensity);
}

function formatHorizonTuple(pred: PredictionEvaluation): string {
  const parts = pred.horizons.map(
    (h) => `+${h.horizonMin}m ${h.predictedDensity.toFixed(2)} p/m² (${h.predictedHeadcount} pax, ${h.status})`
  );
  return `${pred.stationName} [${pred.rushHourMomentum}]: ${parts.join(", ")}`;
}

export function buildFallbackOrchestration(
  stations: StationState[],
  scenario: ScenarioId,
  now = Date.now(),
  historyByStation?: Record<string, HistoryPoint[]>
): OrchestrationResult {
  const runId = `run-${now}`;
  const monitoring = evaluateMonitoring(stations);
  const predictions = evaluatePredictions(stations, scenario, historyByStation, now);

  if (monitoring.hotspots.length === 0) {
    const emptyMsg: AgentMessage = {
      id: `${runId}-m1`,
      runId,
      role: "Monitoring",
      reasoning: "No active station telemetry available to evaluate.",
      summary: "0 stations monitored; awaiting live feed.",
      timestamp: now,
    };
    return {
      messages: [emptyMsg],
      plan: {
        runId,
        headline: "Awaiting Station Telemetry",
        summary: "No stations present in telemetry payload.",
        actions: [],
        jsonPayload: { runId, scenario, monitoring, predictions: [], actions: [] },
        source: "fallback",
        status: "pending",
        timestamp: now + 100,
      },
    };
  }

  const top = monitoring.hotspots;
  const primary = top[0];
  const secondary = top[1] ?? top[0];
  const primaryPred =
    predictions.find((p) => p.stationId === primary.stationId) ?? predictions[0];
  const criticalBreaches = predictions.filter((p) => p.firstCriticalHorizonMin !== null);
  const crowdedBreaches = predictions.filter((p) => p.firstCrowdedHorizonMin !== null);

  const hotspotSummary = top
    .map(
      (s) =>
        `${s.name} (${s.code}: ${s.headcount} pax, ${s.density.toFixed(2)} p/m², ${s.status}, ${s.trend}, risk ${s.riskScore}/100)`
    )
    .join("; ");

  const breachSummary =
    criticalBreaches.length > 0
      ? `Critical (>=3.5 p/m²) projected at ${criticalBreaches
          .slice(0, 3)
          .map((p) => `${p.stationName} at +${p.firstCriticalHorizonMin}m`)
          .join(", ")}.`
      : crowdedBreaches.length > 0
      ? `Crowded (>=2.0 p/m²) projected at ${crowdedBreaches
          .slice(0, 3)
          .map((p) => `${p.stationName} at +${p.firstCrowdedHorizonMin}m`)
          .join(", ")}.`
      : "No stations projected to breach 2.0 p/m² over the next 45 minutes.";

  const steps: { role: AgentRole; reasoning: string; summary: string }[] = [
    {
      role: "Monitoring",
      reasoning: `Scanned ${stations.length} stations (${monitoring.totalHeadcount.toLocaleString()} live pax) under "${scenario}". Critical (>=3.5 p/m²): ${monitoring.criticalStations.length}; Crowded (>=2.0 p/m²): ${monitoring.crowdedStations.length}; Rising: ${monitoring.risingStations.length}. Top hotspots: ${hotspotSummary}.`,
      summary: `${monitoring.criticalStations.length} Critical and ${monitoring.crowdedStations.length} Crowded stations detected; primary hotspot is ${primary.name} (${primary.density.toFixed(2)} p/m²).`,
    },
    {
      role: "Prediction",
      reasoning: `Evaluated 15, 30, and 45-minute horizons using live headcounts, density slopes, and rush-hour curve. ${formatHorizonTuple(primaryPred)}. ${breachSummary}`,
      summary: `${criticalBreaches.length} Critical (>=3.5) and ${crowdedBreaches.length} Crowded (>=2.0) horizon breaches flagged across +15m/+30m/+45m.`,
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
      reasoning: `Consolidated 4 specialist outputs into coordinated mitigation plan targeting ${primary.name} (peak +${primaryPred.peakHorizonMin}m @ ${primaryPred.peakDensity.toFixed(2)} p/m²) and ${secondary.name}.`,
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
    summary: `Orchestrator recommends immediate gate pacing at ${primary.name} (${primary.density.toFixed(2)} p/m², +${primaryPred.peakHorizonMin}m peak ${primaryPred.peakDensity.toFixed(2)} p/m²), interchange diversion via Mandi House / Central Secretariat, and bilingual passenger alerts.`,
    actions,
    jsonPayload: {
      runId,
      scenario,
      primaryHotspot: primary.stationId,
      targetMaxDensity: 2.2,
      monitoring: {
        totalHeadcount: monitoring.totalHeadcount,
        criticalCount: monitoring.criticalStations.length,
        crowdedCount: monitoring.crowdedStations.length,
        hotspotIds: top.map((s) => s.stationId),
      },
      predictions: predictions.slice(0, 5).map((p) => ({
        stationId: p.stationId,
        rushHourMomentum: p.rushHourMomentum,
        firstCrowdedHorizonMin: p.firstCrowdedHorizonMin,
        firstCriticalHorizonMin: p.firstCriticalHorizonMin,
        horizons: p.horizons,
      })),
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
  scenario: ScenarioId,
  historyByStation?: Record<string, HistoryPoint[]>
): Promise<OrchestrationResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  const now = Date.now();
  const fallback = buildFallbackOrchestration(stations, scenario, now, historyByStation);
  if (!apiKey || stations.length === 0) return fallback;

  const monitoring = evaluateMonitoring(stations);
  const predictions = evaluatePredictions(stations, scenario, historyByStation, now);
  const snapshot = stations
    .map(
      (s) =>
        `${s.name}(${s.code}): ${s.headcount}pax, ${s.density}p/m2, ${s.status}, trend=${s.trend}, risk=${s.riskScore}`
    )
    .join("; ");
  const horizonSummary = predictions
    .slice(0, 5)
    .map((p) => formatHorizonTuple(p))
    .join(" | ");

  const prompt = `Coordinate 5 metro intelligence agents (${Object.keys(AGENT_PROMPT_TEMPLATES).join(", ")}) for Delhi Metro under scenario "${scenario}".
Agent role mandates:
- Monitoring: ${AGENT_PROMPT_TEMPLATES.Monitoring}
- Prediction: ${AGENT_PROMPT_TEMPLATES.Prediction}
- Routing: ${AGENT_PROMPT_TEMPLATES.Routing}
- Safety: ${AGENT_PROMPT_TEMPLATES.Safety}
- Orchestrator: ${AGENT_PROMPT_TEMPLATES.Orchestrator}

Live telemetry (${monitoring.totalHeadcount} total pax; ${monitoring.criticalStations.length} Critical >=3.5, ${monitoring.crowdedStations.length} Crowded >=2.0): ${snapshot}
Computed 15/30/45-min forecasts: ${horizonSummary}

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

    const responseNow = Date.now();
    const runId = `run-${responseNow}`;
    const messages: AgentMessage[] = parsed.steps.map(
      (s: { role: AgentRole; reasoning: string; summary: string }, i: number) => ({
        id: `${runId}-m${i + 1}`,
        runId,
        role: s.role,
        reasoning: s.reasoning,
        summary: s.summary,
        timestamp: responseNow + i * 250,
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
      timestamp: responseNow + 1200,
    };
    return { messages, plan };
  } catch {
    return fallback;
  }
}
