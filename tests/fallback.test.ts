import assert from "node:assert/strict";
import test from "node:test";
import { DELHI_STATIONS } from "../src/data/delhi-metro";
import { runMultiAgentWithGemini } from "../src/lib/agents";
import {
  getBeforeAfterIntervention,
  getBusiestStations,
  getHistoricalTrends,
  getPeakHourDistribution,
} from "../src/lib/analytics";
import { getClientEnvStatus, getServerEnvStatus } from "../src/lib/env";
import {
  buildRushHourHeatmap,
  forecastWithVertexOrFallback,
} from "../src/lib/forecaster";
import { computeSmartRoutes } from "../src/lib/routing";
import {
  buildScenarioAlert,
  buildThresholdAlert,
  generateStationTick,
  seedInitialHistory,
} from "../src/lib/simulator";

function withEnv<T>(
  overrides: Record<string, string | undefined>,
  fn: () => T | Promise<T>
): Promise<T> {
  const prev: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(overrides)) {
    prev[key] = process.env[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      for (const [key, value] of Object.entries(prev)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    });
}

test("env helpers report unconfigured state cleanly when optional API keys are omitted", async () => {
  await withEnv(
    {
      NEXT_PUBLIC_FIREBASE_API_KEY: undefined,
      NEXT_PUBLIC_FIREBASE_PROJECT_ID: undefined,
      NEXT_PUBLIC_GOOGLE_MAPS_API_KEY: undefined,
      GEMINI_API_KEY: undefined,
      VERTEX_AI_ENDPOINT: undefined,
      VERTEX_AI_ACCESS_TOKEN: undefined,
      FIREBASE_ADMIN_PROJECT_ID: undefined,
      FIREBASE_ADMIN_CLIENT_EMAIL: undefined,
      FIREBASE_ADMIN_PRIVATE_KEY: undefined,
    },
    () => {
      const client = getClientEnvStatus();
      const server = getServerEnvStatus();
      assert.equal(client.firebaseConfigured, false);
      assert.equal(client.mapsConfigured, false);
      assert.equal(client.mapsApiKey, "");
      assert.equal(server.geminiConfigured, false);
      assert.equal(server.vertexConfigured, false);
      assert.equal(server.firebaseAdminConfigured, false);
    }
  );
});

test("forecastWithVertexOrFallback and runMultiAgentWithGemini fall back to simulated data when API keys are omitted", async () => {
  const now = new Date("2026-12-10T09:15:00+05:30").getTime();
  const stations = DELHI_STATIONS.map((s, idx) =>
    generateStationTick(s, idx, 3, "morning_rush", undefined, now)
  );
  const history = seedInitialHistory("morning_rush", now);

  await withEnv(
    {
      VERTEX_AI_ENDPOINT: undefined,
      VERTEX_AI_ACCESS_TOKEN: undefined,
      GEMINI_API_KEY: undefined,
    },
    async () => {
      const forecast = await forecastWithVertexOrFallback(
        stations[2],
        history[stations[2].stationId],
        "morning_rush"
      );
      assert.equal(forecast.source, "local-fallback");
      assert.equal(forecast.points.length, 3);
      assert.ok(forecast.points.every((p) => p.lowerDensity <= p.predictedDensity && p.predictedDensity <= p.upperDensity));

      const orchestration = await runMultiAgentWithGemini(stations, "morning_rush", history);
      assert.equal(orchestration.plan.source, "fallback");
      assert.equal(orchestration.messages.length, 5);
      assert.ok(orchestration.plan.actions.length > 0);
    }
  );
});

test("simulator generates rush-hour ticks, ETA boosts, scenario alerts, and threshold alerts", () => {
  const now = new Date("2026-12-10T09:00:00+05:30").getTime();
  const blueStation = DELHI_STATIONS.find((s) => s.id === "karol-bagh")!;

  const normalTick = generateStationTick(blueStation, 1, 2, "normal", undefined, now);
  const breakdownTick = generateStationTick(blueStation, 1, 2, "train_breakdown", normalTick, now);

  assert.ok(breakdownTick.density > normalTick.density);
  assert.ok(breakdownTick.platforms[0].nextTrainEtaMin >= normalTick.platforms[0].nextTrainEtaMin + 5);

  assert.equal(buildScenarioAlert("normal", now), null);
  const emergencyAlert = buildScenarioAlert("platform_emergency", now);
  assert.ok(emergencyAlert);
  assert.equal(emergencyAlert.severity, "Critical");

  const safeStation = { ...normalTick, status: "Safe" as const };
  const criticalStation = { ...breakdownTick, density: 3.9, status: "Critical" as const };
  assert.equal(buildThresholdAlert(safeStation, now), null);
  const thresholdAlert = buildThresholdAlert(criticalStation, now);
  assert.ok(thresholdAlert);
  assert.equal(thresholdAlert.severity, "Critical");

  const seeded = seedInitialHistory("normal", now);
  assert.equal(Object.keys(seeded).length, DELHI_STATIONS.length);
  assert.equal(seeded["rajiv-chowk"].length, 15);
});

test("heatmap, analytics, and routing edge cases return valid bounded outputs", () => {
  const heatmap = buildRushHourHeatmap(1.1);
  assert.equal(heatmap.length, 7 * 18);
  assert.ok(heatmap.every((c) => c.density >= 0.25 && c.density <= 4.4));

  const trends = getHistoricalTrends();
  const peaks = getPeakHourDistribution();
  const intervention = getBeforeAfterIntervention();
  const busiest = getBusiestStations([]);

  assert.equal(trends.length, 7);
  assert.equal(peaks.length, 9);
  assert.ok(intervention.every((pt) => pt.afterAiDensity < pt.beforeAiDensity));
  assert.equal(busiest.length, 6);
  assert.ok(busiest[0].headcount >= busiest[1].headcount);

  const states = DELHI_STATIONS.map((s, idx) =>
    generateStationTick(s, idx, 4, "normal")
  );
  assert.deepEqual(computeSmartRoutes("rajiv-chowk", "rajiv-chowk", states), []);
  const crossLine = computeSmartRoutes("rithala", "yamuna-bank", states);
  assert.equal(crossLine.length, 3);
  assert.ok(crossLine.every((r) => r.comfortScore >= 5 && r.comfortScore <= 100));
});
