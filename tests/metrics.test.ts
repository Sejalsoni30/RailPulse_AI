import assert from "node:assert/strict";
import test from "node:test";
import { DELHI_STATIONS } from "../src/data/delhi-metro";
import {
  calculateComfortScore,
  calculateDensity,
  calculateRiskScore,
  classifyCrowdStatus,
} from "../src/lib/metrics";
import { computeSmartRoutes } from "../src/lib/routing";
import { generateStationTick } from "../src/lib/simulator";

test("calculateDensity handles normal, zero-area, and negative headcounts", () => {
  assert.equal(calculateDensity(500, 250), 2);
  assert.equal(calculateDensity(333, 200), 1.67);
  assert.equal(calculateDensity(100, 0), 0);
  assert.equal(calculateDensity(-40, 200), 0);
});

test("classifyCrowdStatus enforces threshold bands", () => {
  assert.equal(classifyCrowdStatus(0.6), "Safe");
  assert.equal(classifyCrowdStatus(1.0), "Moderate");
  assert.equal(classifyCrowdStatus(2.2), "Crowded");
  assert.equal(classifyCrowdStatus(3.5), "Critical");
});

test("calculateRiskScore stays bounded 0-100 and increases with density/trend/ETA", () => {
  const low = calculateRiskScore(0.5, "falling", 1);
  const high = calculateRiskScore(3.9, "rising", 8);
  assert.ok(low >= 0 && low <= 100);
  assert.ok(high >= 0 && high <= 100);
  assert.ok(high > low);
  assert.equal(calculateRiskScore(99, "rising", 99), 100);
});

test("calculateComfortScore inversely tracks density", () => {
  assert.ok(calculateComfortScore(0.4) > calculateComfortScore(3.6));
});

test("computeSmartRoutes offers bypass when Rajiv Chowk is critical", () => {
  const states = DELHI_STATIONS.map((s, idx) =>
    generateStationTick(s, idx, 5, "platform_emergency")
  ).map((st) =>
    st.stationId === "rajiv-chowk" ? { ...st, density: 4.4, status: "Critical" as const } : st
  );

  const routes = computeSmartRoutes("hauz-khas", "noida-cc", states);
  assert.equal(routes.length, 3);
  const leastCrowded = routes.find((r) => r.type === "Least-crowded");
  assert.ok(leastCrowded);
  assert.equal(leastCrowded.stationIds.includes("rajiv-chowk"), false);
});
