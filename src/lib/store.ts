"use client";

import { DELHI_STATIONS } from "@/data/delhi-metro";
import { getClientEnvStatus } from "@/lib/env";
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

interface StoreState {
  stations: StationState[];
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

let state: StoreState = createInitialState();
const listeners = new Set<() => void>();
const tickTimestamps: number[] = [];
let simInterval: ReturnType<typeof setInterval> | null = null;
let consolePatched = false;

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

function emit() {
  listeners.forEach((listener) => listener());
}

function pruneWindow(arr: number[], windowMs: number, now: number): number[] {
  const cutoff = now - windowMs;
  return arr.filter((t) => t >= cutoff);
}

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
    state = {
      ...state,
      consoleEntries: [entry, ...state.consoleEntries].slice(0, 20),
    };
    queueMicrotask(emit);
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

export function tickSimulation() {
  const now = Date.now();
  const nextTick = state.tickCount + 1;
  const prevById = new Map(state.stations.map((s) => [s.stationId, s]));
  const nextStations = DELHI_STATIONS.map((station, idx) =>
    generateStationTick(
      station,
      idx,
      nextTick,
      state.scenario,
      prevById.get(station.id),
      now
    )
  );

  const nextHistory: Record<string, HistoryPoint[]> = { ...state.history };
  for (const s of nextStations) {
    const prevList = nextHistory[s.stationId] ?? [];
    nextHistory[s.stationId] = [
      ...prevList.slice(-39),
      { timestamp: now, headcount: s.headcount, density: s.density },
    ];
  }

  let nextAlerts = state.alerts;
  let alertWrites = pruneWindow(state.writeTimestamps.alerts, FIVE_MIN_MS, now);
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
          nextAlerts = [created, ...state.alerts].slice(0, 30);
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

  state = {
    ...state,
    stations: nextStations,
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
  };
  emit();
}

export function startSimulator() {
  if (typeof window === "undefined") return;
  patchConsoleCapture();
  if (!simInterval) {
    tickSimulation();
    simInterval = setInterval(() => {
      tickSimulation();
    }, 3000);
  }
}

export function setScenario(scenario: ScenarioId) {
  const now = Date.now();
  state = { ...state, scenario };
  const scenarioAlert = buildScenarioAlert(scenario, now);
  if (scenarioAlert) {
    state = {
      ...state,
      alerts: [scenarioAlert, ...state.alerts].slice(0, 30),
      writeTimestamps: {
        ...state.writeTimestamps,
        alerts: [...state.writeTimestamps.alerts, now],
      },
    };
  }
  tickSimulation();
}

export function updateAlertAction(
  alertId: string,
  status: AlertActionStatus,
  operatorNote?: string
) {
  state = {
    ...state,
    alerts: state.alerts.map((a) =>
      a.id === alertId ? { ...a, status, operatorNote: operatorNote ?? a.operatorNote } : a
    ),
  };
  emit();
}

export function recordPredictionWrite() {
  const now = Date.now();
  state = {
    ...state,
    writeTimestamps: {
      ...state.writeTimestamps,
      predictions: [...pruneWindow(state.writeTimestamps.predictions, FIVE_MIN_MS, now), now],
    },
  };
  emit();
}

export function appendAgentMessages(messages: AgentMessage[], plan?: AgentPlan) {
  const now = Date.now();
  state = {
    ...state,
    agentMessages: [...state.agentMessages, ...messages].slice(-60),
    agentPlans: plan ? [plan, ...state.agentPlans].slice(0, 12) : state.agentPlans,
    writeTimestamps: {
      ...state.writeTimestamps,
      agentMessages: [
        ...pruneWindow(state.writeTimestamps.agentMessages, FIVE_MIN_MS, now),
        ...messages.map(() => now),
      ],
    },
  };
  emit();
}

export function updatePlanStatus(runId: string, status: AlertActionStatus) {
  state = {
    ...state,
    agentPlans: state.agentPlans.map((p) => (p.runId === runId ? { ...p, status } : p)),
  };
  emit();
}

export function setExternalStatus(partial: {
  firebaseConnected?: boolean;
  geminiReachable?: boolean;
  mapsLoaded?: boolean;
  listenerActive?: boolean;
}) {
  state = { ...state, ...partial };
  emit();
}

export function setOperatorUser(user: StoreState["operatorUser"]) {
  state = { ...state, operatorUser: user };
  emit();
}

export function getDevHealth(serverCapabilities?: {
  geminiConfigured: boolean;
  geminiReachable: boolean;
  vertexConfigured: boolean;
}): DevHealth {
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

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot() {
  return state;
}

const emptySubscribe = () => () => {};

export function useIsMounted(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

export function useMetroStore(): StoreState {
  useEffect(() => {
    startSimulator();
  }, []);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
