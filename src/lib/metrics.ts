import type { CrowdStatus, TrendDirection } from "../types/metro";

export function calculateDensity(headcount: number, areaSqm: number): number {
  if (!Number.isFinite(headcount) || !Number.isFinite(areaSqm) || areaSqm <= 0) {
    return 0;
  }
  const safeCount = Math.max(0, headcount);
  return Math.round((safeCount / areaSqm) * 100) / 100;
}

export function classifyCrowdStatus(density: number): CrowdStatus {
  if (density >= 3.5) return "Critical";
  if (density >= 2.0) return "Crowded";
  if (density >= 1.0) return "Moderate";
  return "Safe";
}

export function calculateRiskScore(
  density: number,
  trend: TrendDirection,
  nextTrainEtaMin: number
): number {
  const safeDensity = Math.max(0, density);
  const densityComponent = Math.min(70, (safeDensity / 4.2) * 70);
  const trendComponent = trend === "rising" ? 15 : trend === "steady" ? 6 : 0;
  const safeEta = Math.max(0, nextTrainEtaMin);
  const etaComponent = Math.min(15, (safeEta / 10) * 15);
  return Math.max(0, Math.min(100, Math.round(densityComponent + trendComponent + etaComponent)));
}

export function calculateComfortScore(avgDensity: number): number {
  const normalized = Math.max(0, Math.min(4.5, avgDensity)) / 4.5;
  return Math.max(5, Math.min(100, Math.round((1 - normalized * 0.92) * 100)));
}

export function recommendPlatformAction(
  status: CrowdStatus,
  trend: TrendDirection,
  nextTrainEtaMin: number
): string {
  if (status === "Critical") {
    return nextTrainEtaMin > 4
      ? "Throttle entry gates immediately & deploy express empty rake"
      : "Activate platform crowd marshals & hold escalators";
  }
  if (status === "Crowded") {
    return trend === "rising"
      ? "Open secondary concourse gates & broadcast carriage distribution"
      : "Maintain staff monitoring & guide passengers toward end coaches";
  }
  if (status === "Moderate" && trend === "rising") {
    return "Pre-stage platform announcements ahead of peak arrival";
  }
  return "Normal headway & automated gate flow";
}

export function getStatusColorVar(status: CrowdStatus): string {
  switch (status) {
    case "Critical":
      return "var(--status-critical)";
    case "Crowded":
      return "var(--status-crowded)";
    case "Moderate":
      return "var(--status-moderate)";
    case "Safe":
      return "var(--status-safe)";
  }
}
