export type MetroLine = "Blue" | "Yellow" | "Red";

export type CrowdStatus = "Safe" | "Moderate" | "Crowded" | "Critical";

export type TrendDirection = "rising" | "steady" | "falling";

export type AlertSeverity = "Info" | "Warning" | "Critical";

export type AlertActionStatus = "pending" | "approved" | "modified" | "dismissed";

export type ScenarioId =
  | "normal"
  | "morning_rush"
  | "stadium_exit"
  | "train_breakdown"
  | "festival_crowd"
  | "platform_emergency";

export interface Station {
  id: string;
  name: string;
  code: string;
  lines: MetroLine[];
  lat: number;
  lng: number;
  platformAreaSqm: number;
  platformsCount: number;
  isInterchange: boolean;
  baselinePassengers: number;
}

export interface MetroEdge {
  from: string;
  to: string;
  line: MetroLine | "Interchange";
  travelMin: number;
  distanceKm: number;
}

export interface PlatformReading {
  id: string;
  stationId: string;
  platformNumber: number;
  line: MetroLine;
  headcount: number;
  density: number;
  status: CrowdStatus;
  trend: TrendDirection;
  nextTrainEtaMin: number;
  riskScore: number;
  recommendedAction: string;
  timestamp: number;
}

export interface StationState {
  stationId: string;
  name: string;
  code: string;
  lines: MetroLine[];
  headcount: number;
  density: number;
  status: CrowdStatus;
  trend: TrendDirection;
  riskScore: number;
  platforms: PlatformReading[];
  timestamp: number;
}

export interface ForecastPoint {
  horizonMin: 15 | 30 | 45;
  predictedHeadcount: number;
  predictedDensity: number;
  lowerDensity: number;
  upperDensity: number;
  status: CrowdStatus;
  confidence: number;
}

export interface StationForecast {
  stationId: string;
  stationName: string;
  currentDensity: number;
  points: ForecastPoint[];
  nextPeakInMin: number | null;
  peakDensity: number;
  source: "vertex-ai" | "local-fallback";
  timestamp: number;
}

export interface AlertItem {
  id: string;
  stationId: string;
  stationName: string;
  severity: AlertSeverity;
  title: string;
  message: string;
  recommendedAction: string;
  status: AlertActionStatus;
  operatorNote?: string;
  timestamp: number;
}

export type AgentRole =
  | "Monitoring"
  | "Prediction"
  | "Routing"
  | "Safety"
  | "Orchestrator";

export interface AgentMessage {
  id: string;
  runId: string;
  role: AgentRole;
  reasoning: string;
  summary: string;
  timestamp: number;
}

export interface AgentPlanAction {
  targetStationId: string;
  stationName: string;
  action: string;
  priority: "high" | "medium" | "low";
}

export interface AgentPlan {
  runId: string;
  headline: string;
  summary: string;
  actions: AgentPlanAction[];
  jsonPayload: Record<string, unknown>;
  source: "gemini" | "fallback";
  status: AlertActionStatus;
  timestamp: number;
}

export interface RouteOption {
  type: "Fastest" | "Least-crowded" | "Balanced";
  stationIds: string[];
  stationNames: string[];
  lines: string[];
  travelTimeMin: number;
  comfortScore: number;
  avgDensity: number;
  maxDensity: number;
  reason: string;
}

export interface ConsoleEntry {
  id: string;
  level: "error" | "warn";
  message: string;
  timestamp: number;
}

export interface ScenarioDefinition {
  id: ScenarioId;
  label: string;
  description: string;
  affectedStationIds: string[];
}

export interface DevHealth {
  firebaseConfigured: boolean;
  firebaseConnected: boolean;
  geminiConfigured: boolean;
  geminiReachable: boolean;
  mapsConfigured: boolean;
  mapsLoaded: boolean;
  vertexConfigured: boolean;
  simulationRunning: boolean;
  listenerActive: boolean;
  dataMode: "live" | "simulated";
  lastTickAt: number | null;
  ticksPerMinute: number;
  writesLast5Min: {
    readings: number;
    predictions: number;
    alerts: number;
    agentMessages: number;
  };
}
