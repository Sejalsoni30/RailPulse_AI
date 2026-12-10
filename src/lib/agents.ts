import { STATION_MAP } from "../data/delhi-metro";
import { forecastStationLocal } from "./forecaster";
import { classifyCrowdStatus } from "./metrics";
import { computeSmartRoutes } from "./routing";
import type { HistoryPoint } from "./simulator";
import type {
  AgentMessage,
  AgentPlan,
  AgentRole,
  CrowdStatus,
  RouteOption,
  ScenarioId,
  StationState,
} from "../types/metro";

export const CROWDED_THRESHOLD_DENSITY = 2.0;
export const CRITICAL_THRESHOLD_DENSITY = 3.5;
export const SAFETY_RISK_THRESHOLD = 65;
const AGENT_HORIZONS: (15 | 30 | 45)[] = [15, 30, 45];

export const AGENT_PROMPT_TEMPLATES: Record<AgentRole, string> = {
  Monitoring:
    "You are the RailPulse Monitoring Agent. Inspect live headcounts, platform density (p/m²), trend direction, and risk scores across Delhi Metro stations. Classify Critical (>= 3.5 p/m²) and Crowded (>= 2.0 p/m²) hotspots, rank the top 3 urgent stations, and highlight rising-momentum feeds.",
  Prediction:
    "You are the RailPulse Prediction Agent. Evaluate passenger flow over 15, 30, and 45-minute horizons combining live headcounts, platform density, recent trend slope, and Delhi Metro rush-hour momentum. Identify every station projected to breach Crowded (>= 2.0 p/m²) or Critical (>= 3.5 p/m²) at +15m, +30m, or +45m.",
  Routing:
    "You are the RailPulse Routing Agent. Compute crowd-weighted interchange diversions (e.g., Mandi House <-> Central Secretariat bypassing Rajiv Chowk, or Kashmere Gate <-> Mandi House) comparing Fastest vs Least-crowded comfort scores and travel time deltas.",
  Safety:
    "You are the RailPulse Safety Agent. Evaluate every station with risk score > 65 or density >= 2.0 p/m² and issue concrete actions across AFC gate pacing, escalator control, platform marshal deployment, and bilingual English/Hindi (EN/HI) passenger advisories.",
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

export interface RoutingDiversion {
  corridor: string;
  fromId: string;
  toId: string;
  fastestNames: string[];
  diversionNames: string[];
  bypassedHubs: string[];
  usesMandiCentralBypass: boolean;
  travelDeltaMin: number;
  comfortGain: number;
  recommendedRoute: RouteOption;
}

export interface RoutingEvaluation {
  diversions: RoutingDiversion[];
  usesMandiCentralBypass: boolean;
  bypassedHubNames: string[];
  summary: string;
}

const DIVERSION_CORRIDORS: { fromId: string; toId: string; label: string }[] = [
  { fromId: "hauz-khas", toId: "noida-cc", label: "Hauz Khas -> Noida City Centre" },
  { fromId: "new-delhi", toId: "central-sec", label: "New Delhi -> Central Secretariat" },
  { fromId: "rithala", toId: "yamuna-bank", label: "Rithala -> Yamuna Bank" },
  { fromId: "dwarka-21", toId: "kashmere-gate", label: "Dwarka Sector 21 -> Kashmere Gate" },
];

export function evaluateRouting(
  stations: StationState[],
  overloadedStationIds?: string[]
): RoutingEvaluation {
  if (stations.length === 0) {
    return {
      diversions: [],
      usesMandiCentralBypass: false,
      bypassedHubNames: [],
      summary: "No live stations available to evaluate interchange diversions.",
    };
  }

  const overloaded = new Set(
    overloadedStationIds ??
      stations
        .filter((s) => s.density >= CROWDED_THRESHOLD_DENSITY || s.riskScore > SAFETY_RISK_THRESHOLD)
        .map((s) => s.stationId)
  );

  const diversions: RoutingDiversion[] = [];
  for (const corridor of DIVERSION_CORRIDORS) {
    const options = computeSmartRoutes(corridor.fromId, corridor.toId, stations);
    const fastest = options.find((o) => o.type === "Fastest");
    const leastCrowded = options.find((o) => o.type === "Least-crowded");
    if (!fastest || !leastCrowded) continue;

    const diversionSet = new Set(leastCrowded.stationIds);
    const bypassedIds = fastest.stationIds.filter(
      (id) => !diversionSet.has(id) && (overloaded.has(id) || id === "rajiv-chowk")
    );
    const usesMandiCentralBypass =
      diversionSet.has("mandi-house") &&
      diversionSet.has("central-sec") &&
      !diversionSet.has("rajiv-chowk");

    const comfortGain = leastCrowded.comfortScore - fastest.comfortScore;
    if (bypassedIds.length > 0 || comfortGain > 0 || usesMandiCentralBypass) {
      diversions.push({
        corridor: corridor.label,
        fromId: corridor.fromId,
        toId: corridor.toId,
        fastestNames: fastest.stationNames,
        diversionNames: leastCrowded.stationNames,
        bypassedHubs: bypassedIds.map((id) => STATION_MAP.get(id)?.name ?? id),
        usesMandiCentralBypass,
        travelDeltaMin: leastCrowded.travelTimeMin - fastest.travelTimeMin,
        comfortGain,
        recommendedRoute: leastCrowded,
      });
    }
  }

  diversions.sort((a, b) => b.comfortGain - a.comfortGain);
  const usesMandiCentralBypass = diversions.some((d) => d.usesMandiCentralBypass);
  const bypassedHubNames = [...new Set(diversions.flatMap((d) => d.bypassedHubs))];

  const topDiv = diversions[0];
  const summary = topDiv
    ? `Divert ${topDiv.corridor} via ${topDiv.diversionNames.join(" -> ")} (+${topDiv.comfortGain} comfort, +${Math.max(0, topDiv.travelDeltaMin)} min${
        usesMandiCentralBypass ? "; Mandi House <-> Central Secretariat bypass avoids Rajiv Chowk" : ""
      }).`
    : "Baseline shortest paths remain balanced across all interchanges.";

  return {
    diversions,
    usesMandiCentralBypass,
    bypassedHubNames,
    summary,
  };
}

export interface SafetyDirective {
  stationId: string;
  stationName: string;
  code: string;
  density: number;
  riskScore: number;
  nextTrainEtaMin: number;
  severity: "critical" | "elevated";
  gatePacing: string;
  escalatorControl: string;
  marshalDeployment: string;
  bilingualAdvisory: { en: string; hi: string };
}

export interface SafetyEvaluation {
  requiresIntervention: boolean;
  directives: SafetyDirective[];
  summary: string;
}

export function evaluateSafety(stations: StationState[]): SafetyEvaluation {
  const flagged = [...stations]
    .filter(
      (s) => s.riskScore > SAFETY_RISK_THRESHOLD || s.density >= CROWDED_THRESHOLD_DENSITY
    )
    .sort((a, b) => {
      const riskDiff = b.riskScore - a.riskScore;
      if (riskDiff !== 0) return riskDiff;
      return b.density - a.density;
    });

  const directives: SafetyDirective[] = flagged.map((st) => {
    const isCritical = st.density >= CRITICAL_THRESHOLD_DENSITY || st.riskScore >= 85;
    const nextTrainEtaMin = st.platforms[0]?.nextTrainEtaMin ?? 3;
    const gatePacing = isCritical
      ? `Throttle AFC entry gates by 35% at ${st.name} and close feeder turnstiles until density drops below 3.0 p/m²`
      : `Pace AFC entry gates by 20% at ${st.name} and open auxiliary concourse gates`;
    const escalatorControl = isCritical
      ? `Hold inbound platform escalators at ${st.name} and switch concourse escalators to exit-only`
      : `Slow inbound platform escalators at ${st.name} when next-train ETA exceeds ${Math.max(3, nextTrainEtaMin)} min`;
    const marshalDeployment = isCritical
      ? `Deploy 6 platform marshals at ${st.name} interchange stairs and yellow safety line`
      : `Stage 3 crowd marshals at ${st.name} central stairwells to balance end-coach boarding`;
    const bilingualAdvisory = {
      en: `${st.name} Station (${st.density.toFixed(2)} p/m²): ${
        isCritical
          ? "Critical platform load. Please use alternate interchange gates and wait on concourse."
          : "High platform load. Move toward front or rear coach zones."
      }`,
      hi: `${st.name} स्टेशन (${st.density.toFixed(2)} यात्री/वर्ग मीटर): ${
        isCritical
          ? "प्लेटफॉर्म पर अत्यधिक भीड़ है। कृपया वैकल्पिक इंटरचेंज द्वारों का उपयोग करें और कॉनकोर्स पर प्रतीक्षा करें।"
          : "प्लेटफॉर्म पर भीड़ अधिक है। कृपया आगे या पीछे के कोच की ओर बढ़ें।"
      }`,
    };

    return {
      stationId: st.stationId,
      stationName: st.name,
      code: st.code,
      density: st.density,
      riskScore: st.riskScore,
      nextTrainEtaMin,
      severity: isCritical ? "critical" : "elevated",
      gatePacing,
      escalatorControl,
      marshalDeployment,
      bilingualAdvisory,
    };
  });

  if (directives.length === 0) {
    return {
      requiresIntervention: false,
      directives: [],
      summary: "All stations at or below risk 65 and < 2.0 p/m²; standard gate and escalator flow maintained.",
    };
  }

  const criticalCount = directives.filter((d) => d.severity === "critical").length;
  const lead = directives[0];
  return {
    requiresIntervention: true,
    directives,
    summary: `${directives.length} high-risk/crowded stations (${criticalCount} critical) require gate pacing, escalator control, marshals, and EN/HI PA advisories; lead focus: ${lead.stationName} (risk ${lead.riskScore}/100, ${lead.density.toFixed(2)} p/m²).`,
  };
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
  const overloadedIds = [
    ...new Set([
      ...monitoring.criticalStations.map((s) => s.stationId),
      ...monitoring.crowdedStations.map((s) => s.stationId),
      ...predictions
        .filter((p) => p.firstCrowdedHorizonMin !== null)
        .map((p) => p.stationId),
    ]),
  ];
  const routing = evaluateRouting(stations, overloadedIds);
  const safety = evaluateSafety(stations);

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
        jsonPayload: {
          runId,
          scenario,
          monitoring,
          predictions: [],
          routing,
          safety,
          actions: [],
        },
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

  const leadDiversion = routing.diversions[0];
  const leadSafety = safety.directives[0];

  const routingReasoning = leadDiversion
    ? `Evaluated ${routing.diversions.length} diversion corridors. ${
        routing.usesMandiCentralBypass
          ? "Activated Mandi House <-> Central Secretariat interchange bypass avoiding Rajiv Chowk. "
          : ""
      }${leadDiversion.corridor}: ${leadDiversion.diversionNames.join(" -> ")} boosts comfort by +${leadDiversion.comfortGain} (${leadDiversion.recommendedRoute.comfortScore}/100, +${Math.max(0, leadDiversion.travelDeltaMin)} min).`
    : `Evaluated Delhi Metro graph corridors; no overloaded hubs require diversion at this time.`;

  const safetyReasoning = leadSafety
    ? `Flagged ${safety.directives.length} stations (risk > ${SAFETY_RISK_THRESHOLD} or density >= ${CROWDED_THRESHOLD_DENSITY} p/m²). ${leadSafety.gatePacing}; ${leadSafety.escalatorControl}; ${leadSafety.marshalDeployment}. Bilingual EN/HI advisory queued ("${leadSafety.bilingualAdvisory.en}").`
    : `All ${stations.length} stations remain within risk <= ${SAFETY_RISK_THRESHOLD} and density < ${CROWDED_THRESHOLD_DENSITY} p/m²; standard gate, escalator, and marshal posture maintained.`;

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
      reasoning: routingReasoning,
      summary: routing.summary,
    },
    {
      role: "Safety",
      reasoning: safetyReasoning,
      summary: safety.summary,
    },
    {
      role: "Orchestrator",
      reasoning: `Consolidated 4 specialist outputs into coordinated mitigation plan targeting ${primary.name} (peak +${primaryPred.peakHorizonMin}m @ ${primaryPred.peakDensity.toFixed(2)} p/m²) and ${secondary.name}.`,
      summary: `Execute coordinated crowd relief across AFC gate pacing, escalator/marshal controls, interchange diversions, and EN/HI advisories.`,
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

  const actions: AgentPlan["actions"] = [];
  if (leadSafety) {
    actions.push({
      targetStationId: leadSafety.stationId,
      stationName: leadSafety.stationName,
      action: `${leadSafety.gatePacing}; ${leadSafety.escalatorControl}`,
      priority: leadSafety.severity === "critical" ? "high" : "medium",
    });
  } else {
    actions.push({
      targetStationId: primary.stationId,
      stationName: primary.name,
      action: `Maintain normal gate pacing & pre-stage platform monitoring at ${primary.name}`,
      priority: "low",
    });
  }

  if (leadDiversion) {
    actions.push({
      targetStationId: secondary.stationId,
      stationName: secondary.name,
      action: routing.usesMandiCentralBypass
        ? `Divert ${leadDiversion.corridor} via Mandi House <-> Central Secretariat bypassing Rajiv Chowk (+${leadDiversion.comfortGain} comfort)`
        : `Promote ${leadDiversion.corridor} diversion via ${leadDiversion.diversionNames.join(" -> ")}`,
      priority: routing.usesMandiCentralBypass || leadDiversion.comfortGain >= 10 ? "high" : "medium",
    });
  }

  const tertiarySafety = safety.directives[1] ?? leadSafety;
  if (tertiarySafety) {
    actions.push({
      targetStationId: tertiarySafety.stationId,
      stationName: tertiarySafety.stationName,
      action: `${tertiarySafety.marshalDeployment}; broadcast EN/HI advisory`,
      priority: tertiarySafety.severity === "critical" ? "high" : "medium",
    });
  } else {
    actions.push({
      targetStationId: secondary.stationId,
      stationName: secondary.name,
      action: `Broadcast standard EN/HI carriage distribution advisory at ${secondary.name}`,
      priority: "low",
    });
  }

  const plan: AgentPlan = {
    runId,
    headline: `Mitigate ${primary.status} Congestion at ${primary.name}`,
    summary: `Orchestrator recommends ${leadSafety ? `gate pacing & escalator/marshal controls at ${leadSafety.stationName}` : `baseline monitoring at ${primary.name}`} (+${primaryPred.peakHorizonMin}m peak ${primaryPred.peakDensity.toFixed(2)} p/m²), ${routing.usesMandiCentralBypass ? "Mandi House <-> Central Secretariat diversion bypassing Rajiv Chowk" : "crowd-weighted corridor balancing"}, and bilingual EN/HI passenger alerts.`,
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
      routing: {
        usesMandiCentralBypass: routing.usesMandiCentralBypass,
        bypassedHubNames: routing.bypassedHubNames,
        diversions: routing.diversions.slice(0, 3).map((d) => ({
          corridor: d.corridor,
          diversionNames: d.diversionNames,
          bypassedHubs: d.bypassedHubs,
          travelDeltaMin: d.travelDeltaMin,
          comfortGain: d.comfortGain,
        })),
      },
      safety: {
        requiresIntervention: safety.requiresIntervention,
        directives: safety.directives.slice(0, 4).map((d) => ({
          stationId: d.stationId,
          severity: d.severity,
          riskScore: d.riskScore,
          density: d.density,
          gatePacing: d.gatePacing,
          escalatorControl: d.escalatorControl,
          marshalDeployment: d.marshalDeployment,
          bilingualAdvisory: d.bilingualAdvisory,
        })),
      },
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
  const routing = evaluateRouting(stations);
  const safety = evaluateSafety(stations);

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
  const routingSummary = routing.diversions
    .slice(0, 3)
    .map(
      (d) =>
        `${d.corridor}: ${d.diversionNames.join("->")} (bypass=[${d.bypassedHubs.join(",")}], +${d.comfortGain} comfort, +${d.travelDeltaMin}m)`
    )
    .join(" | ");
  const safetySummary = safety.directives
    .slice(0, 4)
    .map(
      (d) =>
        `${d.stationName}(risk=${d.riskScore}, ${d.density}p/m2, ${d.severity}): ${d.gatePacing}; ${d.escalatorControl}; ${d.marshalDeployment}`
    )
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
Computed diversion routes: ${routingSummary || "None needed"}
Computed safety directives (risk > ${SAFETY_RISK_THRESHOLD} or density >= ${CROWDED_THRESHOLD_DENSITY}): ${safetySummary || "All stations nominal"}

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
