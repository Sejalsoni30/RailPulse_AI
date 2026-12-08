"use client";

import { DELHI_STATIONS } from "@/data/delhi-metro";
import { getClientEnvStatus } from "@/lib/env";
import { batchWriteTelemetryTick } from "@/lib/firebase";
import {
  buildScenarioAlert,
  buildThresholdAlert,
  generateStationTick,
  seedInitialHistory,
  type HistoryPoint,
} from "@/lib/simulator";
import type {
  AgentMessage,
  AgentPlan,
  AlertActionStatus,
  AlertItem,
  ConsoleEntry,
  DevHealth,
  ScenarioId,
  StationState,
} from "@/types/metro";
import { useEffect, useSyncExternalStore } from "react";
import { create } from "zustand";

export interface StoreState {
  stations: StationState[];
  stationsById: Record<string, StationState>;
  stationIds: string[];
  criticalBannerText: string;
  history: Record<string, HistoryPoint[]>;
  alerts: AlertItem[];
  agentMessages: AgentMessage[];
  agentPlans: AgentPlan[];
  scenario: ScenarioId;
  tickCount: number;
  lastTickAt: number | null;
  simulationRunning: boolean;
  listenerActive: boolean;
  firebaseConnected: boolean;
  geminiReachable: boolean;
  mapsLoaded: boolean;
  consoleEntries: ConsoleEntry[];
  writeTimestamps: {
    readings: number[];
    predictions: number[];
    alerts: number[];
    agentMessages: number[];
  };
  operatorUser: { email: string; name: string; mode: "firebase" | "demo" } | null;
}

const FIVE_MIN_MS = 5 * 60 * 1000;
const ONE_MIN_MS = 60 * 1000;
const INITIAL_TS = 1765182600000;
const MAX_LOG_ITEMS = 100;
const MAX_HISTORY_POINTS = 300;
const CACHE_KEY = "railpulse-offline-cache-v1";
const EMPTY_HISTORY: HistoryPoint[] = [];

const tickTimestamps: number[] = [];
let simInterval: ReturnType<typeof setInterval> | null = null;
let consolePatched = false;
let lastUiFlushAt = 0;

function indexStations(list: StationState[]): Record<string, StationState> {
  const map: Record<string, StationState> = {};
  for (const s of list) map[s.stationId] = s;
  return map;
}

function computeCriticalBanner(list: StationState[]): string {
  return list
    .filter((st) => st.status === "Critical")
    .map((st) => `${st.name} (${st.density.toFixed(2)} p/m²)`)
    .join(" · ");
}

export function downsampleHistory(points: HistoryPoint[], maxPoints = MAX_HISTORY_POINTS): HistoryPoint[] {
  if (points.length <= maxPoints) return points;
  const step = points.length / maxPoints;
  const sampled: HistoryPoint[] = [];
  for (let i = 0; i < maxPoints - 1; i++) {
    sampled.push(points[Math.floor(i * step)]);
  }
  sampled.push(points[points.length - 1]);
  return sampled;
}

function pruneWindow(arr: number[], windowMs: number, now: number): number[] {
  const cutoff = now - windowMs;
  return arr.filter((t) => t >= cutoff);
}

function createInitialState(): StoreState {
  const now = INITIAL_TS;
  const initialStations = DELHI_STATIONS.map((station, idx) =>
    generateStationTick(station, idx, 1, "normal", undefined, now)
  );
  const initialAlerts: AlertItem[] = initialStations
    .map((s) => buildThresholdAlert(s, now))
    .filter((a): a is AlertItem => a !== null)
    .slice(0, 4);

  return {
    stations: initialStations,
    stationsById: indexStations(initialStations),
    stationIds: DELHI_STATIONS.map((s) => s.id),
    criticalBannerText: computeCriticalBanner(initialStations),
    history: seedInitialHistory("normal", now),
    alerts: initialAlerts,
    agentMessages: [],
    agentPlans: [],
    scenario: "normal",
    tickCount: 1,
    lastTickAt: now,
    simulationRunning: false,
    listenerActive: true,
    firebaseConnected: false,
    geminiReachable: false,
    mapsLoaded: false,
    consoleEntries: [],
    writeTimestamps: {
      readings: [now],
      predictions: [],
      alerts: initialAlerts.map(() => now),
      agentMessages: [],
    },
    operatorUser: null,
  };
}

export const useMetroZustand = create<StoreState>()(() => createInitialState());

function patchConsoleCapture() {
  if (consolePatched || typeof window === "undefined") return;
  consolePatched = true;
  const origError = console.error.bind(console);
  const origWarn = console.warn.bind(console);

  const pushLog = (level: "error" | "warn", args: unknown[]) => {
    const message = args
      .map((a) => (a instanceof Error ? a.message : typeof a === "string" ? a : JSON.stringify(a)))
      .join(" ")
      .slice(0, 260);
    const entry: ConsoleEntry = {
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      level,
      message,
      timestamp: Date.now(),
    };
    queueMicrotask(() => {
      useMetroZustand.setState((s) => ({
        consoleEntries: [entry, ...s.consoleEntries].slice(0, 20),
      }));
    });
  };

  console.error = (...args: unknown[]) => {
    pushLog("error", args);
    origError(...args);
  };
  console.warn = (...args: unknown[]) => {
    pushLog("warn", args);
    origWarn(...args);
  };
}

function hydrateOfflineCache() {
  if (typeof window === "undefined") return;
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as {
      stations?: StationState[];
      alerts?: AlertItem[];
    };
    if (Array.isArray(parsed.stations) && parsed.stations.length === DELHI_STATIONS.length) {
      useMetroZustand.setState({
        stations: parsed.stations,
        stationsById: indexStations(parsed.stations),
        criticalBannerText: computeCriticalBanner(parsed.stations),
        alerts: Array.isArray(parsed.alerts) ? parsed.alerts.slice(0, MAX_LOG_ITEMS) : [],
      });
    }
  } catch {}
}

export function tickSimulation(force = false) {
  const now = Date.now();
  if (!force && now - lastUiFlushAt < 1000) return;
  lastUiFlushAt = now;

  const state = useMetroZustand.getState();
  const nextTick = state.tickCount + 1;
  const nextStations = DELHI_STATIONS.map((station, idx) =>
    generateStationTick(
      station,
      idx,
      nextTick,
      state.scenario,
      state.stationsById[station.id],
      now
    )
  );

  const nextHistory: Record<string, HistoryPoint[]> = { ...state.history };
  for (const s of nextStations) {
    const prevList = nextHistory[s.stationId] ?? EMPTY_HISTORY;
    nextHistory[s.stationId] = downsampleHistory(
      [...prevList, { timestamp: now, headcount: s.headcount, density: s.density }],
      MAX_HISTORY_POINTS
    );
  }

  let nextAlerts = state.alerts;
  let alertWrites = pruneWindow(state.writeTimestamps.alerts, FIVE_MIN_MS, now);
  const newAlerts: AlertItem[] = [];

  if (nextTick % 4 === 0) {
    const candidates = nextStations
      .filter((s) => s.status === "Critical" || s.status === "Crowded")
      .sort((a, b) => b.density - a.density);
    if (candidates.length > 0) {
      const top = candidates[0];
      const alreadyRecent = state.alerts.some(
        (a) =>
          a.stationId === top.stationId &&
          a.status === "pending" &&
          now - a.timestamp < 25000
      );
      if (!alreadyRecent) {
        const created = buildThresholdAlert(top, now);
        if (created) {
          newAlerts.push(created);
          nextAlerts = [created, ...state.alerts].slice(0, MAX_LOG_ITEMS);
          alertWrites = [...alertWrites, now];
        }
      }
    }
  }

  tickTimestamps.push(now);
  while (tickTimestamps.length > 0 && tickTimestamps[0] < now - ONE_MIN_MS) {
    tickTimestamps.shift();
  }

  const readingWrites = [
    ...pruneWindow(state.writeTimestamps.readings, FIVE_MIN_MS, now),
    now,
  ];

  useMetroZustand.setState({
    stations: nextStations,
    stationsById: indexStations(nextStations),
    criticalBannerText: computeCriticalBanner(nextStations),
    history: nextHistory,
    alerts: nextAlerts,
    tickCount: nextTick,
    lastTickAt: now,
    simulationRunning: true,
    writeTimestamps: {
      ...state.writeTimestamps,
      readings: readingWrites,
      predictions: pruneWindow(state.writeTimestamps.predictions, FIVE_MIN_MS, now),
      alerts: alertWrites,
      agentMessages: pruneWindow(state.writeTimestamps.agentMessages, FIVE_MIN_MS, now),
    },
  });

  if (nextTick % 5 === 0 && typeof window !== "undefined") {
    try {
      window.localStorage.setItem(
        CACHE_KEY,
        JSON.stringify({ stations: nextStations, alerts: nextAlerts.slice(0, 20) })
      );
    } catch {}
  }

  if (state.firebaseConnected) {
    void batchWriteTelemetryTick(nextStations, newAlerts);
  }
}

export function startSimulator() {
  if (typeof window === "undefined") return;
  patchConsoleCapture();
  if (!simInterval) {
    hydrateOfflineCache();
    tickSimulation(true);
    simInterval = setInterval(() => {
      if (!document.hidden) {
        tickSimulation();
      }
    }, 3000);
  }
}

export function applyExternalStations(incoming: StationState[]) {
  if (incoming.length === 0) return;
  const now = Date.now();
  useMetroZustand.setState((s) => {
    const mergedById = { ...s.stationsById };
    for (const st of incoming) mergedById[st.stationId] = st;
    const mergedList = s.stationIds.map((id) => mergedById[id]).filter(Boolean);
    return {
      stationsById: mergedById,
      stations: mergedList,
      criticalBannerText: computeCriticalBanner(mergedList),
      lastTickAt: now,
    };
  });
}

export function applyExternalAlerts(incoming: AlertItem[]) {
  useMetroZustand.setState({
    alerts: incoming.slice(0, MAX_LOG_ITEMS),
  });
}

export function setScenario(scenario: ScenarioId) {
  const now = Date.now();
  const scenarioAlert = buildScenarioAlert(scenario, now);
  useMetroZustand.setState((s) => ({
    scenario,
    alerts: scenarioAlert ? [scenarioAlert, ...s.alerts].slice(0, MAX_LOG_ITEMS) : s.alerts,
    writeTimestamps: scenarioAlert
      ? {
          ...s.writeTimestamps,
          alerts: [...s.writeTimestamps.alerts, now],
        }
      : s.writeTimestamps,
  }));
  tickSimulation(true);
}

export function updateAlertAction(
  alertId: string,
  status: AlertActionStatus,
  operatorNote?: string
) {
  useMetroZustand.setState((s) => ({
    alerts: s.alerts.map((a) =>
      a.id === alertId ? { ...a, status, operatorNote: operatorNote ?? a.operatorNote } : a
    ),
  }));
}

export function recordPredictionWrite() {
  const now = Date.now();
  useMetroZustand.setState((s) => ({
    writeTimestamps: {
      ...s.writeTimestamps,
      predictions: [...pruneWindow(s.writeTimestamps.predictions, FIVE_MIN_MS, now), now],
    },
  }));
}

export function appendAgentMessages(messages: AgentMessage[], plan?: AgentPlan) {
  const now = Date.now();
  useMetroZustand.setState((s) => ({
    agentMessages: [...s.agentMessages, ...messages].slice(-MAX_LOG_ITEMS),
    agentPlans: plan ? [plan, ...s.agentPlans].slice(0, 20) : s.agentPlans,
    writeTimestamps: {
      ...s.writeTimestamps,
      agentMessages: [
        ...pruneWindow(s.writeTimestamps.agentMessages, FIVE_MIN_MS, now),
        ...messages.map(() => now),
      ],
    },
  }));
}

export function updatePlanStatus(runId: string, status: AlertActionStatus) {
  useMetroZustand.setState((s) => ({
    agentPlans: s.agentPlans.map((p) => (p.runId === runId ? { ...p, status } : p)),
  }));
}

export function setExternalStatus(partial: {
  firebaseConnected?: boolean;
  geminiReachable?: boolean;
  mapsLoaded?: boolean;
  listenerActive?: boolean;
}) {
  useMetroZustand.setState(partial);
}

export function setOperatorUser(user: StoreState["operatorUser"]) {
  useMetroZustand.setState({ operatorUser: user });
}

export function getDevHealth(serverCapabilities?: {
  geminiConfigured: boolean;
  geminiReachable: boolean;
  vertexConfigured: boolean;
}): DevHealth {
  const state = useMetroZustand.getState();
  const clientEnv = getClientEnvStatus();
  const now = state.lastTickAt ?? INITIAL_TS;
  const readings = pruneWindow(state.writeTimestamps.readings, FIVE_MIN_MS, now).length;
  const predictions = pruneWindow(state.writeTimestamps.predictions, FIVE_MIN_MS, now).length;
  const alerts = pruneWindow(state.writeTimestamps.alerts, FIVE_MIN_MS, now).length;
  const agentMessages = pruneWindow(state.writeTimestamps.agentMessages, FIVE_MIN_MS, now).length;
  const dataMode =
    clientEnv.firebaseConfigured && state.firebaseConnected ? "live" : "simulated";

  return {
    firebaseConfigured: clientEnv.firebaseConfigured,
    firebaseConnected: state.firebaseConnected,
    geminiConfigured: serverCapabilities?.geminiConfigured ?? false,
    geminiReachable: serverCapabilities?.geminiReachable ?? state.geminiReachable,
    mapsConfigured: clientEnv.mapsConfigured,
    mapsLoaded: state.mapsLoaded,
    vertexConfigured: serverCapabilities?.vertexConfigured ?? false,
    simulationRunning: state.simulationRunning,
    listenerActive: state.listenerActive,
    dataMode,
    lastTickAt: state.lastTickAt,
    ticksPerMinute: tickTimestamps.filter((t) => t >= now - ONE_MIN_MS).length,
    writesLast5Min: {
      readings,
      predictions,
      alerts,
      agentMessages,
    },
  };
}

const emptySubscribe = () => () => {};

export function useIsMounted(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

export function useSimulatorLifecycle() {
  useEffect(() => {
    startSimulator();
  }, []);
}

export function useMetroStore(): StoreState {
  useSimulatorLifecycle();
  return useMetroZustand();
}

export function useStationById(stationId: string): StationState | undefined {
  useSimulatorLifecycle();
  return useMetroZustand((s) => s.stationsById[stationId]);
}

export function useStationHistory(stationId: string): HistoryPoint[] {
  return useMetroZustand((s) => s.history[stationId] ?? EMPTY_HISTORY);
}

export function useStationsList(): StationState[] {
  useSimulatorLifecycle();
  return useMetroZustand((s) => s.stations);
}

export function useAlertsSlice() {
  useSimulatorLifecycle();
  return useMetroZustand((s) => s.alerts);
}

export function useAgentSlice() {
  useSimulatorLifecycle();
  const messages = useMetroZustand((s) => s.agentMessages);
  const plans = useMetroZustand((s) => s.agentPlans);
  const scenario = useMetroZustand((s) => s.scenario);
  return { messages, plans, scenario };
}

export function useShellTelemetry() {
  useSimulatorLifecycle();
  const operatorUser = useMetroZustand((s) => s.operatorUser);
  const criticalBannerText = useMetroZustand((s) => s.criticalBannerText);
  return { operatorUser, criticalBannerText };
}

export function useTickConnection() {
  const lastTickAt = useMetroZustand((s) => s.lastTickAt);
  const listenerActive = useMetroZustand((s) => s.listenerActive);
  const firebaseConnected = useMetroZustand((s) => s.firebaseConnected);
  return { lastTickAt, listenerActive, firebaseConnected };
}
