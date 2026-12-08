import { DELHI_STATIONS } from "@/data/delhi-metro";
import type { StationState } from "@/types/metro";

export interface HistoricalTrendPoint {
  date: string;
  avgDensity: number;
  peakDensity: number;
  totalPassengersK: number;
}

export interface InterventionPoint {
  time: string;
  beforeAiDensity: number;
  afterAiDensity: number;
}

export function getHistoricalTrends(): HistoricalTrendPoint[] {
  return [
    { date: "Mon", avgDensity: 1.78, peakDensity: 3.45, totalPassengersK: 284 },
    { date: "Tue", avgDensity: 1.85, peakDensity: 3.62, totalPassengersK: 296 },
    { date: "Wed", avgDensity: 1.82, peakDensity: 3.51, totalPassengersK: 291 },
    { date: "Thu", avgDensity: 1.91, peakDensity: 3.74, totalPassengersK: 308 },
    { date: "Fri", avgDensity: 2.04, peakDensity: 3.92, totalPassengersK: 326 },
    { date: "Sat", avgDensity: 1.54, peakDensity: 2.86, totalPassengersK: 238 },
    { date: "Sun", avgDensity: 1.32, peakDensity: 2.41, totalPassengersK: 198 },
  ];
}

export function getPeakHourDistribution() {
  return [
    { hour: "06:00", passengers: 4200, density: 0.68 },
    { hour: "08:00", passengers: 11800, density: 2.15 },
    { hour: "09:00", passengers: 16400, density: 3.38 },
    { hour: "11:00", passengers: 9200, density: 1.48 },
    { hour: "14:00", passengers: 8400, density: 1.32 },
    { hour: "17:00", passengers: 14100, density: 2.74 },
    { hour: "18:00", passengers: 17900, density: 3.64 },
    { hour: "20:00", passengers: 11200, density: 1.92 },
    { hour: "22:00", passengers: 5100, density: 0.84 },
  ];
}

export function getBeforeAfterIntervention(): InterventionPoint[] {
  return [
    { time: "08:30", beforeAiDensity: 2.45, afterAiDensity: 2.18 },
    { time: "08:45", beforeAiDensity: 3.12, afterAiDensity: 2.34 },
    { time: "09:00", beforeAiDensity: 3.86, afterAiDensity: 2.52 },
    { time: "09:15", beforeAiDensity: 4.12, afterAiDensity: 2.48 },
    { time: "09:30", beforeAiDensity: 3.64, afterAiDensity: 2.19 },
    { time: "09:45", beforeAiDensity: 2.95, afterAiDensity: 1.85 },
  ];
}

export function getBusiestStations(stations: StationState[]) {
  const source =
    stations.length > 0
      ? stations.map((s) => ({
          name: s.name,
          code: s.code,
          headcount: s.headcount,
          density: s.density,
          riskScore: s.riskScore,
        }))
      : DELHI_STATIONS.map((s) => ({
          name: s.name,
          code: s.code,
          headcount: s.baselinePassengers,
          density: Number((s.baselinePassengers / s.platformAreaSqm).toFixed(2)),
          riskScore: 45,
        }));

  return [...source].sort((a, b) => b.headcount - a.headcount).slice(0, 6);
}
