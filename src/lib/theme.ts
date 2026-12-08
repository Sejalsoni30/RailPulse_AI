"use client";

import { useIsMounted } from "@/lib/store";
import type { AgentRole, CrowdStatus } from "@/types/metro";
import {
  AlertCircle,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Compass,
  Eye,
  OctagonAlert,
  ShieldAlert,
  TrendingUp,
} from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";

export type ThemePreference = "light" | "dark" | "system";

interface UiSettings {
  themePreference: ThemePreference;
  focusMode: boolean;
  controlRoomMode: boolean;
}

let uiState: UiSettings = {
  themePreference: "dark",
  focusMode: false,
  controlRoomMode: false,
};

const uiListeners = new Set<() => void>();
let initialized = false;

function emitUi() {
  uiListeners.forEach((l) => l());
}

export function resolveIsDark(pref: ThemePreference, pathname?: string): boolean {
  if (typeof window === "undefined") return pathname !== "/passenger";
  const stored = window.localStorage.getItem("railpulse-theme-mode") as ThemePreference | null;
  const effective = stored ?? (pathname === "/passenger" ? "light" : pref);
  if (effective === "dark") return true;
  if (effective === "light") return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function initUiSettings(pathname?: string) {
  if (typeof window === "undefined") return;
  if (!initialized) {
    initialized = true;
    const storedTheme = window.localStorage.getItem("railpulse-theme-mode") as ThemePreference | null;
    const storedControl = window.localStorage.getItem("railpulse-control-room") === "true";
    const storedFocus = window.localStorage.getItem("railpulse-focus-mode") === "true";
    uiState = {
      themePreference: storedTheme ?? (pathname === "/passenger" ? "light" : "dark"),
      focusMode: storedFocus,
      controlRoomMode: storedControl,
    };
  }
  const dark = resolveIsDark(uiState.themePreference, pathname);
  document.documentElement.classList.toggle("dark", dark);
  document.documentElement.setAttribute(
    "data-control-room",
    uiState.controlRoomMode ? "true" : "false"
  );
}

export function setThemePreference(pref: ThemePreference) {
  uiState = { ...uiState, themePreference: pref };
  if (typeof window !== "undefined") {
    window.localStorage.setItem("railpulse-theme-mode", pref);
    document.documentElement.classList.toggle("dark", resolveIsDark(pref));
  }
  emitUi();
}

export function toggleFocusMode() {
  const next = !uiState.focusMode;
  uiState = { ...uiState, focusMode: next };
  if (typeof window !== "undefined") {
    window.localStorage.setItem("railpulse-focus-mode", String(next));
  }
  emitUi();
}

export function toggleControlRoomMode() {
  const next = !uiState.controlRoomMode;
  uiState = { ...uiState, controlRoomMode: next };
  if (typeof window !== "undefined") {
    window.localStorage.setItem("railpulse-control-room", String(next));
    document.documentElement.setAttribute("data-control-room", next ? "true" : "false");
  }
  emitUi();
}

function subscribeMedia(cb: () => void) {
  if (typeof window === "undefined") return () => {};
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  media.addEventListener("change", cb);
  return () => media.removeEventListener("change", cb);
}

export function useUiSettings(pathname?: string) {
  const mounted = useIsMounted();
  const settings = useSyncExternalStore(
    (cb) => {
      uiListeners.add(cb);
      return () => uiListeners.delete(cb);
    },
    () => uiState,
    () => uiState
  );

  const systemDark = useSyncExternalStore(
    subscribeMedia,
    () => window.matchMedia("(prefers-color-scheme: dark)").matches,
    () => true
  );

  useEffect(() => {
    initUiSettings(pathname);
  }, [pathname, settings.themePreference, settings.controlRoomMode, systemDark]);

  const stored =
    mounted && typeof window !== "undefined"
      ? (window.localStorage.getItem("railpulse-theme-mode") as ThemePreference | null)
      : null;
  const effectivePreference =
    mounted && !stored && pathname === "/passenger"
      ? "light"
      : settings.themePreference;

  const resolvedDark =
    effectivePreference === "dark" ||
    (effectivePreference === "system" && systemDark);

  return { ...settings, themePreference: effectivePreference, resolvedDark };
}

export function readCssVar(name: string): string {
  if (typeof window === "undefined") return "";
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

export const STATUS_META: Record<
  CrowdStatus,
  {
    label: string;
    icon: typeof CheckCircle2;
    dotVar: string;
    badgeStyle: { backgroundColor: string; borderColor: string; color: string };
  }
> = {
  Safe: {
    label: "Safe",
    icon: CheckCircle2,
    dotVar: "var(--status-safe)",
    badgeStyle: {
      backgroundColor: "var(--status-safe-bg)",
      borderColor: "var(--status-safe-border)",
      color: "var(--status-safe-fg)",
    },
  },
  Moderate: {
    label: "Moderate",
    icon: AlertCircle,
    dotVar: "var(--status-moderate)",
    badgeStyle: {
      backgroundColor: "var(--status-moderate-bg)",
      borderColor: "var(--status-moderate-border)",
      color: "var(--status-moderate-fg)",
    },
  },
  Crowded: {
    label: "Crowded",
    icon: AlertTriangle,
    dotVar: "var(--status-crowded)",
    badgeStyle: {
      backgroundColor: "var(--status-crowded-bg)",
      borderColor: "var(--status-crowded-border)",
      color: "var(--status-crowded-fg)",
    },
  },
  Critical: {
    label: "Critical",
    icon: OctagonAlert,
    dotVar: "var(--status-critical)",
    badgeStyle: {
      backgroundColor: "var(--status-critical-bg)",
      borderColor: "var(--status-critical-border)",
      color: "var(--status-critical-fg)",
    },
  },
};

export const AGENT_ROLE_META: Record<
  AgentRole,
  {
    icon: typeof Bot;
    style: { backgroundColor: string; borderColor: string; color: string };
  }
> = {
  Monitoring: {
    icon: Eye,
    style: {
      backgroundColor: "var(--bg-surface)",
      borderColor: "var(--border-strong)",
      color: "var(--text-primary)",
    },
  },
  Prediction: {
    icon: TrendingUp,
    style: {
      backgroundColor: "var(--bg-surface)",
      borderColor: "var(--border-strong)",
      color: "var(--text-primary)",
    },
  },
  Routing: {
    icon: Compass,
    style: {
      backgroundColor: "var(--bg-surface)",
      borderColor: "var(--border-strong)",
      color: "var(--text-primary)",
    },
  },
  Safety: {
    icon: ShieldAlert,
    style: {
      backgroundColor: "var(--bg-surface)",
      borderColor: "var(--border-strong)",
      color: "var(--text-primary)",
    },
  },
  Orchestrator: {
    icon: Bot,
    style: {
      backgroundColor: "var(--btn-primary-bg)",
      borderColor: "var(--btn-primary-bg)",
      color: "var(--btn-primary-fg)",
    },
  },
};

export function getGoogleMapStyles() {
  const bg = readCssVar("--bg-base");
  const surface = readCssVar("--bg-surface");
  const water = readCssVar("--map-water");
  const road = readCssVar("--map-road");
  const label = readCssVar("--map-label");
  return [
    { elementType: "geometry", stylers: [{ color: bg }] },
    { elementType: "labels.text.fill", stylers: [{ color: label }] },
    { elementType: "labels.text.stroke", stylers: [{ color: bg }] },
    { featureType: "water", elementType: "geometry", stylers: [{ color: water }] },
    { featureType: "road", elementType: "geometry", stylers: [{ color: road }] },
    { featureType: "poi", elementType: "geometry", stylers: [{ color: surface }] },
    { featureType: "transit.station", elementType: "labels", stylers: [{ visibility: "off" }] },
  ];
}
