import { DELHI_STATIONS, SCENARIOS } from "../data/delhi-metro";
import {
  calculateDensity,
  calculateRiskScore,
  classifyCrowdStatus,
  recommendPlatformAction,
} from "./metrics";
import type {
  AlertItem,
  PlatformReading,
  ScenarioId,
  Station,
  StationState,
  TrendDirection,
} from "../types/metro";

export interface HistoryPoint {
  timestamp: number;
  headcount: number;
  density: number;
}

const SCENARIO_MULTIPLIERS: Record<
  ScenarioId,
  { global: number; byStation: Record<string, number>; etaBoostByLine: Record<string, number> }
> = {
  normal: { global: 1.0, byStation: {}, etaBoostByLine: {} },
  morning_rush: {
    global: 1.35,
    byStation: { "rajiv-chowk": 1.65, "kashmere-gate": 1.5, "new-delhi": 1.55, "mandi-house": 1.35 },
    etaBoostByLine: {},
  },
  stadium_exit: {
    global: 1.05,
    byStation: { "mandi-house": 2.35, "central-sec": 1.9, "yamuna-bank": 1.65 },
    etaBoostByLine: {},
  },
  train_breakdown: {
    global: 1.15,
    byStation: { "rajiv-chowk": 1.85, "karol-bagh": 2.1, "dwarka-21": 1.7 },
    etaBoostByLine: { Blue: 6 },
  },
  festival_crowd: {
    global: 1.4,
    byStation: { "kashmere-gate": 1.95, "new-delhi": 1.75, "rajiv-chowk": 1.65, "hauz-khas": 1.55 },
    etaBoostByLine: {},
  },
  platform_emergency: {
    global: 1.2,
    byStation: { "rajiv-chowk": 2.15, "central-sec": 1.7, "new-delhi": 1.65 },
    etaBoostByLine: { Blue: 4, Yellow: 4 },
  },
};

function rushHourFactor(date: Date): number {
  const hour = date.getHours() + date.getMinutes() / 60;
  const morningPeak = Math.exp(-Math.pow((hour - 9.25) / 1.8, 2)) * 0.72;
  const eveningPeak = Math.exp(-Math.pow((hour - 18.25) / 2.0, 2)) * 0.8;
  const middayBase = hour >= 6 && hour <= 23 ? 0.55 : 0.18;
  return middayBase + morningPeak + eveningPeak;
}

function deterministicJitter(stationIdx: number, platformIdx: number, tick: number): number {
  const wave = Math.sin(tick * 0.45 + stationIdx * 1.3 + platformIdx * 2.1);
  return 1 + wave * 0.11;
}

export function generateStationTick(
  station: Station,
  stationIdx: number,
  tick: number,
  scenario: ScenarioId,
  previous?: StationState,
  now = Date.now()
): StationState {
  const profile = SCENARIO_MULTIPLIERS[scenario];
  const hourFactor = rushHourFactor(new Date(now));
  const stationBoost = profile.byStation[station.id] ?? 1.0;
  const totalFactor = hourFactor * profile.global * stationBoost;

  const platforms: PlatformReading[] = [];
  let totalHeadcount = 0;
  const areaPerPlatform = station.platformAreaSqm / station.platformsCount;

  for (let i = 0; i < station.platformsCount; i++) {
    const line = station.lines[i % station.lines.length];
    const basePerPlatform = station.baselinePassengers / station.platformsCount;
    const jitter = deterministicJitter(stationIdx, i, tick);
    const headcount = Math.max(
      25,
      Math.round(basePerPlatform * totalFactor * jitter)
    );
    totalHeadcount += headcount;

    const density = calculateDensity(headcount, areaPerPlatform);
    const prevPlatform = previous?.platforms[i];
    let trend: TrendDirection = "steady";
    if (prevPlatform) {
      const delta = density - prevPlatform.density;
      if (delta > 0.08) trend = "rising";
      else if (delta < -0.08) trend = "falling";
    }

    const baseEta = ((tick + stationIdx + i * 2) % 5) + 1;
    const etaBoost = profile.etaBoostByLine[line] ?? 0;
    const nextTrainEtaMin = baseEta + etaBoost;
    const status = classifyCrowdStatus(density);
    const riskScore = calculateRiskScore(density, trend, nextTrainEtaMin);

    platforms.push({
      id: `${station.id}-p${i + 1}`,
      stationId: station.id,
      platformNumber: i + 1,
      line,
      headcount,
      density,
      status,
      trend,
      nextTrainEtaMin,
      riskScore,
      recommendedAction: recommendPlatformAction(status, trend, nextTrainEtaMin),
      timestamp: now,
    });
  }

  const stationDensity = calculateDensity(totalHeadcount, station.platformAreaSqm);
  let stationTrend: TrendDirection = "steady";
  if (previous) {
    const delta = stationDensity - previous.density;
    if (delta > 0.06) stationTrend = "rising";
    else if (delta < -0.06) stationTrend = "falling";
  }

  const maxRisk = Math.max(...platforms.map((p) => p.riskScore));
  return {
    stationId: station.id,
    name: station.name,
    code: station.code,
    lines: station.lines,
    headcount: totalHeadcount,
    density: stationDensity,
    status: classifyCrowdStatus(stationDensity),
    trend: stationTrend,
    riskScore: maxRisk,
    platforms,
    timestamp: now,
  };
}

export function buildScenarioAlert(scenario: ScenarioId, now = Date.now()): AlertItem | null {
  const def = SCENARIOS.find((s) => s.id === scenario);
  if (!def || scenario === "normal") return null;
  const primaryId = def.affectedStationIds[0] ?? "rajiv-chowk";
  const primary = DELHI_STATIONS.find((s) => s.id === primaryId) ?? DELHI_STATIONS[2];
  const isCritical = scenario === "platform_emergency" || scenario === "train_breakdown";
  return {
    id: `alert-${scenario}-${now}`,
    stationId: primary.id,
    stationName: primary.name,
    severity: isCritical ? "Critical" : "Warning",
    title: `${def.label} Active`,
    message: def.description,
    recommendedAction: isCritical
      ? `Trigger crowd diversion away from ${primary.name} & deploy express shuttle`
      : `Increase headway frequency and open auxiliary gates at ${primary.name}`,
    status: "pending",
    timestamp: now,
  };
}

export function buildThresholdAlert(station: StationState, now = Date.now()): AlertItem | null {
  if (station.status !== "Critical" && station.status !== "Crowded") return null;
  const isCritical = station.status === "Critical";
  return {
    id: `alert-${station.stationId}-${now}`,
    stationId: station.stationId,
    stationName: station.name,
    severity: isCritical ? "Critical" : "Warning",
    title: isCritical
      ? `Critical Platform Density at ${station.name}`
      : `High Congestion Building at ${station.name}`,
    message: `${station.headcount} passengers detected (${station.density.toFixed(2)} p/m², risk ${station.riskScore}/100).`,
    recommendedAction:
      station.platforms[0]?.recommendedAction ?? "Open secondary concourse entry control",
    status: "pending",
    timestamp: now,
  };
}

export function seedInitialHistory(
  scenario: ScenarioId = "normal",
  now = Date.now()
): Record<string, HistoryPoint[]> {
  const history: Record<string, HistoryPoint[]> = {};
  for (let sIdx = 0; sIdx < DELHI_STATIONS.length; sIdx++) {
    const station = DELHI_STATIONS[sIdx];
    const points: HistoryPoint[] = [];
    for (let step = 15; step >= 1; step--) {
      const ts = now - step * 3000;
      const simulated = generateStationTick(station, sIdx, 20 - step, scenario, undefined, ts);
      points.push({
        timestamp: ts,
        headcount: simulated.headcount,
        density: simulated.density,
      });
    }
    history[station.id] = points;
  }
  return history;
}
