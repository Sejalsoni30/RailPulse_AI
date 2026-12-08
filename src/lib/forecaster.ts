import { DELHI_STATIONS } from "@/data/delhi-metro";
import { classifyCrowdStatus } from "@/lib/metrics";
import type { HistoryPoint } from "@/lib/simulator";
import type { ForecastPoint, ScenarioId, StationForecast, StationState } from "@/types/metro";

const HORIZONS: (15 | 30 | 45)[] = [15, 30, 45];

function seasonalityMultiplier(hourFloat: number): number {
  const morning = Math.exp(-Math.pow((hourFloat - 9.25) / 1.8, 2)) * 0.72;
  const evening = Math.exp(-Math.pow((hourFloat - 18.25) / 2.0, 2)) * 0.8;
  const base = hourFloat >= 6 && hourFloat <= 23 ? 0.55 : 0.18;
  return base + morning + evening;
}

export function forecastStationLocal(
  station: StationState,
  history: HistoryPoint[],
  scenario: ScenarioId,
  now = Date.now()
): StationForecast {
  const meta = DELHI_STATIONS.find((s) => s.id === station.stationId);
  const area = meta?.platformAreaSqm ?? 800;
  const recent = history.slice(-10);
  const movingAvgDensity =
    recent.length > 0
      ? recent.reduce((sum, p) => sum + p.density, 0) / recent.length
      : station.density;

  const slope =
    recent.length >= 2
      ? (recent[recent.length - 1].density - recent[0].density) / Math.max(1, recent.length - 1)
      : 0;

  const nowDate = new Date(now);
  const currentHour = nowDate.getHours() + nowDate.getMinutes() / 60;
  const currentSeason = Math.max(0.2, seasonalityMultiplier(currentHour));
  const scenarioPressure = scenario === "normal" ? 0 : 0.18;

  const points: ForecastPoint[] = HORIZONS.map((horizonMin, idx) => {
    const futureHour = (currentHour + horizonMin / 60) % 24;
    const seasonRatio = seasonalityMultiplier(futureHour) / currentSeason;
    const trendDelta = slope * (idx + 1) * 1.4;
    const baseProjected =
      movingAvgDensity * 0.55 + station.density * 0.45 * seasonRatio + trendDelta + scenarioPressure;
    const predictedDensity = Math.max(0.15, Math.round(baseProjected * 100) / 100);
    const band = Math.round((0.16 + idx * 0.11) * Math.max(0.8, predictedDensity) * 100) / 100;
    const lowerDensity = Math.max(0.05, Math.round((predictedDensity - band) * 100) / 100);
    const upperDensity = Math.round((predictedDensity + band) * 100) / 100;

    return {
      horizonMin,
      predictedHeadcount: Math.round(predictedDensity * area),
      predictedDensity,
      lowerDensity,
      upperDensity,
      status: classifyCrowdStatus(predictedDensity),
      confidence: Math.max(0.72, Math.round((0.94 - idx * 0.06) * 100) / 100),
    };
  });

  let nextPeakInMin: number | null = null;
  for (let m = 5; m <= 180; m += 5) {
    const futureHour = (currentHour + m / 60) % 24;
    const mult = seasonalityMultiplier(futureHour);
    if (mult >= 1.15 || (scenario !== "normal" && m <= 25)) {
      nextPeakInMin = m;
      break;
    }
  }
  if (nextPeakInMin === null) {
    const peakPt = points.reduce((best, p) =>
      p.predictedDensity > best.predictedDensity ? p : best
    );
    nextPeakInMin = peakPt.horizonMin;
  }

  const peakDensity = Math.max(station.density, ...points.map((p) => p.predictedDensity));

  return {
    stationId: station.stationId,
    stationName: station.name,
    currentDensity: station.density,
    points,
    nextPeakInMin,
    peakDensity: Math.round(peakDensity * 100) / 100,
    source: "local-fallback",
    timestamp: now,
  };
}

export async function forecastWithVertexOrFallback(
  station: StationState,
  history: HistoryPoint[],
  scenario: ScenarioId
): Promise<StationForecast> {
  const endpoint = process.env.VERTEX_AI_ENDPOINT;
  const token = process.env.VERTEX_AI_ACCESS_TOKEN;

  if (endpoint && token) {
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          instances: [
            {
              stationId: station.stationId,
              currentDensity: station.density,
              history: history.slice(-12).map((h) => h.density),
              scenario,
            },
          ],
        }),
      });

      if (res.ok) {
        const data = await res.json();
        const pred = data?.predictions?.[0];
        if (Array.isArray(pred?.points) && pred.points.length >= 3) {
          return {
            ...forecastStationLocal(station, history, scenario),
            points: pred.points,
            source: "vertex-ai",
          };
        }
      }
    } catch {}
  }

  return forecastStationLocal(station, history, scenario);
}

export interface HeatmapCell {
  day: string;
  hour: number;
  density: number;
}

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function buildRushHourHeatmap(stationMultiplier = 1): HeatmapCell[] {
  const cells: HeatmapCell[] = [];
  for (let dIdx = 0; dIdx < DAYS.length; dIdx++) {
    const isWeekend = dIdx >= 5;
    const dayScale = isWeekend ? 0.72 : dIdx === 0 || dIdx === 4 ? 1.08 : 1.0;
    for (let hour = 6; hour <= 23; hour++) {
      const base = seasonalityMultiplier(hour) * dayScale * stationMultiplier * 2.1;
      const density = Math.round(Math.min(4.4, Math.max(0.25, base)) * 100) / 100;
      cells.push({ day: DAYS[dIdx], hour, density });
    }
  }
  return cells;
}
