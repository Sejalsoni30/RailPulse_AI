import assert from "node:assert/strict";
import test from "node:test";
import { DELHI_STATIONS } from "../src/data/delhi-metro";
import {
  AGENT_PROMPT_TEMPLATES,
  CRITICAL_THRESHOLD_DENSITY,
  CROWDED_THRESHOLD_DENSITY,
  buildFallbackOrchestration,
  evaluateMonitoring,
  evaluatePredictions,
} from "../src/lib/agents";
import type { HistoryPoint } from "../src/lib/simulator";
import type { StationState } from "../src/types/metro";

function makeStationState(
  id: string,
  name: string,
  code: string,
  headcount: number,
  density: number,
  trend: StationState["trend"],
  riskScore: number
): StationState {
  const status =
    density >= CRITICAL_THRESHOLD_DENSITY
      ? "Critical"
      : density >= CROWDED_THRESHOLD_DENSITY
      ? "Crowded"
      : density >= 1.0
      ? "Moderate"
      : "Safe";

  return {
    stationId: id,
    name,
    code,
    lines: ["Blue"],
    headcount,
    density,
    status,
    trend,
    riskScore,
    platforms: [
      {
        id: `${id}-p1`,
        stationId: id,
        platformNumber: 1,
        line: "Blue",
        headcount,
        density,
        status,
        trend,
        nextTrainEtaMin: 4,
        riskScore,
        recommendedAction: "Monitor gate flow",
        timestamp: 1765182600000,
      },
    ],
    timestamp: 1765182600000,
  };
}

test("evaluateMonitoring ranks Critical and Crowded hotspots ahead of lower-density stations", () => {
  const stations: StationState[] = [
    makeStationState("dwarka-21", "Dwarka Sector 21", "DWK", 400, 0.51, "steady", 15),
    makeStationState("mandi-house", "Mandi House", "MDH", 1800, 2.37, "rising", 72),
    makeStationState("rajiv-chowk", "Rajiv Chowk", "RJC", 4100, 3.73, "rising", 95),
    makeStationState("new-delhi", "New Delhi", "NDL", 1900, 2.16, "steady", 64),
  ];

  const result = evaluateMonitoring(stations);
  assert.equal(result.totalHeadcount, 8200);
  assert.equal(result.criticalStations.length, 1);
  assert.equal(result.crowdedStations.length, 2);
  assert.equal(result.risingStations.length, 2);
  assert.equal(result.hotspots[0].stationId, "rajiv-chowk");
  assert.equal(result.hotspots[1].stationId, "mandi-house");
  assert.equal(result.hotspots[2].stationId, "new-delhi");
});

test("evaluatePredictions detects +15m/+30m/+45m Crowded (>=2.0) and Critical (>=3.5) breaches from momentum", () => {
  const now = new Date("2026-12-10T09:00:00+05:30").getTime();
  const baseStation = DELHI_STATIONS.find((s) => s.id === "rajiv-chowk")!;
  const nearCritical = makeStationState(
    baseStation.id,
    baseStation.name,
    baseStation.code,
    3650,
    3.32,
    "rising",
    84
  );
  const nearCrowded = makeStationState("karol-bagh", "Karol Bagh", "KRB", 1220, 1.79, "rising", 55);

  const history: Record<string, HistoryPoint[]> = {
    "rajiv-chowk": [
      { timestamp: now - 9000, headcount: 3200, density: 2.91 },
      { timestamp: now - 6000, headcount: 3350, density: 3.05 },
      { timestamp: now - 3000, headcount: 3500, density: 3.18 },
      { timestamp: now, headcount: 3650, density: 3.32 },
    ],
    "karol-bagh": [
      { timestamp: now - 9000, headcount: 980, density: 1.44 },
      { timestamp: now - 6000, headcount: 1060, density: 1.56 },
      { timestamp: now - 3000, headcount: 1140, density: 1.68 },
      { timestamp: now, headcount: 1220, density: 1.79 },
    ],
  };

  const preds = evaluatePredictions([nearCritical, nearCrowded], "morning_rush", history, now);
  const rjc = preds.find((p) => p.stationId === "rajiv-chowk")!;
  const krb = preds.find((p) => p.stationId === "karol-bagh")!;

  assert.deepEqual(
    rjc.horizons.map((h) => h.horizonMin),
    [15, 30, 45]
  );
  assert.equal(rjc.rushHourMomentum, "surging");
  assert.equal(rjc.firstCriticalHorizonMin, 15);
  assert.equal(rjc.horizons[0].breach, "Critical");
  assert.ok(krb.firstCrowdedHorizonMin !== null);
  assert.ok(krb.horizons.some((h) => h.predictedDensity >= CROWDED_THRESHOLD_DENSITY));
});

test("buildFallbackOrchestration integrates Monitoring and 15/30/45-min Prediction payloads and prompts", () => {
  const now = new Date("2026-12-10T18:15:00+05:30").getTime();
  const stations: StationState[] = [
    makeStationState("rajiv-chowk", "Rajiv Chowk", "RJC", 3960, 3.6, "rising", 92),
    makeStationState("kashmere-gate", "Kashmere Gate", "KMG", 2310, 2.2, "rising", 70),
    makeStationState("hauz-khas", "Hauz Khas", "HZK", 720, 0.9, "steady", 25),
  ];

  assert.ok(AGENT_PROMPT_TEMPLATES.Monitoring.includes(">= 3.5"));
  assert.ok(AGENT_PROMPT_TEMPLATES.Prediction.includes("15, 30, and 45-minute"));

  const result = buildFallbackOrchestration(stations, "festival_crowd", now);
  const monitoringMsg = result.messages.find((m) => m.role === "Monitoring")!;
  const predictionMsg = result.messages.find((m) => m.role === "Prediction")!;

  assert.match(monitoringMsg.reasoning, /Critical \(>=3\.5 p\/m²\): 1/);
  assert.match(monitoringMsg.reasoning, /Crowded \(>=2\.0 p\/m²\): 1/);
  assert.match(predictionMsg.reasoning, /\+15m/);
  assert.match(predictionMsg.reasoning, /\+30m/);
  assert.match(predictionMsg.reasoning, /\+45m/);
  assert.equal(result.plan.source, "fallback");
  assert.ok(Array.isArray(result.plan.jsonPayload.predictions));

  const emptyResult = buildFallbackOrchestration([], "normal", now);
  assert.equal(emptyResult.plan.actions.length, 0);
});
