"use client";

import { Badge, Button } from "@/components/ui/primitives";
import { getClientEnvStatus } from "@/lib/env";
import { useIsMounted, useMetroStore } from "@/lib/store";
import {
  setThemePreference,
  toggleControlRoomMode,
  toggleFocusMode,
  useUiSettings,
  type ThemePreference,
} from "@/lib/theme";
import { cn, formatTime } from "@/lib/utils";
import {
  Activity,
  BarChart3,
  Eye,
  Focus,
  LogIn,
  MapPin,
  Monitor,
  Moon,
  OctagonAlert,
  Radio,
  Sun,
  Terminal,
  TrendingUp,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

const NAV_ITEMS = [
  { href: "/", label: "Control Room", icon: Activity },
  { href: "/vision", label: "Vision & Platforms", icon: Eye },
  { href: "/forecast", label: "Forecast", icon: TrendingUp },
  { href: "/passenger", label: "Passenger App", icon: MapPin },
  { href: "/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/dev/status", label: "Dev Status", icon: Terminal },
];

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const store = useMetroStore();
  const mounted = useIsMounted();
  const { themePreference, focusMode, controlRoomMode } = useUiSettings(pathname);
  const [nowMs, setNowMs] = useState(0);
  const { firebaseConfigured } = getClientEnvStatus();
  const isLiveMode = firebaseConfigured && store.firebaseConnected;

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const ageMs =
    mounted && nowMs > 0 && store.lastTickAt ? nowMs - store.lastTickAt : 0;
  const connectionState: "live" | "stale" | "reconnecting" = !store.listenerActive
    ? "reconnecting"
    : ageMs > 10000
    ? "stale"
    : "live";

  const criticalStations = store.stations.filter((s) => s.status === "Critical");

  const themeOptions: { value: ThemePreference; label: string; icon: typeof Sun }[] = [
    { value: "light", label: "Light", icon: Sun },
    { value: "dark", label: "Dark", icon: Moon },
    { value: "system", label: "System", icon: Monitor },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-bg-base text-text-primary">
      <header className="sticky top-0 z-40 border-b border-border-subtle bg-bg-surface">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="flex items-center gap-2 font-semibold tracking-tight rounded-lg text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg-base"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-border-strong bg-bg-raised text-text-primary">
                <Radio className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="text-base sm:text-lg">
                RailPulse <span className="text-text-secondary font-medium">AI</span>
              </span>
            </Link>

            <Badge
              variant={
                connectionState === "live"
                  ? "success"
                  : connectionState === "stale"
                  ? "warning"
                  : "danger"
              }
            >
              <span
                className={cn(
                  "h-2 w-2 rounded-full",
                  connectionState === "live"
                    ? "bg-status-safe animate-pulse"
                    : connectionState === "stale"
                    ? "bg-status-moderate"
                    : "bg-status-critical"
                )}
              />
              {connectionState === "live"
                ? "Live"
                : connectionState === "stale"
                ? "Stale"
                : "Reconnecting"}
            </Badge>

            <Badge variant={isLiveMode ? "default" : "secondary"}>
              {isLiveMode ? "Live data" : "Simulated data"}
            </Badge>
          </div>

          <nav className="flex flex-wrap items-center gap-1" aria-label="Primary navigation">
            {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
              const active = pathname === href;
              return (
                <Link
                  key={href}
                  href={href}
                  className={cn(
                    "inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg-base",
                    active
                      ? "bg-bg-raised text-text-primary border-l-2 border-l-[var(--active-nav-indicator)]"
                      : "text-text-secondary hover:bg-bg-hover hover:text-text-primary"
                  )}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className="hidden lg:inline-block font-mono tabular-nums text-xs text-text-muted"
              suppressHydrationWarning
            >
              Updated {mounted ? formatTime(store.lastTickAt) : "--:--:--"}
            </span>

            <Button
              size="sm"
              variant={focusMode ? "primary" : "secondary"}
              onClick={toggleFocusMode}
              title="Dim non-congested stations"
              aria-pressed={focusMode}
            >
              <Focus className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Focus</span>
            </Button>

            <Button
              size="sm"
              variant={controlRoomMode ? "primary" : "secondary"}
              onClick={toggleControlRoomMode}
              title="Wall-screen display scale & contrast"
              aria-pressed={controlRoomMode}
            >
              <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden xl:inline">Control Room</span>
            </Button>

            <div
              role="group"
              aria-label="Color theme"
              className="inline-flex items-center rounded-lg border border-border-subtle bg-bg-raised p-0.5"
            >
              {themeOptions.map((opt) => {
                const Icon = opt.icon;
                const active = themePreference === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setThemePreference(opt.value)}
                    aria-label={`${opt.label} theme`}
                    aria-pressed={active}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg-base cursor-pointer",
                      active
                        ? "bg-btn-primary-bg text-btn-primary-fg"
                        : "text-text-secondary hover:bg-bg-hover hover:text-text-primary"
                    )}
                  >
                    <Icon className="h-3 w-3" aria-hidden="true" />
                    <span className="hidden md:inline">{opt.label}</span>
                  </button>
                );
              })}
            </div>

            {!store.operatorUser && (
              <Link
                href="/login"
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-btn-secondary-border bg-btn-secondary-bg px-2.5 text-xs font-medium text-link-fg underline underline-offset-2 hover:bg-btn-secondary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg-base"
              >
                <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Operator</span>
              </Link>
            )}
          </div>
        </div>

        {criticalStations.length > 0 && pathname !== "/passenger" && (
          <div
            role="alert"
            className="border-t border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] px-4 py-2 text-xs text-[var(--status-critical-fg)]"
          >
            <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold tabular-nums">
                <OctagonAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  CRITICAL CONGESTION ALERT:{" "}
                  {criticalStations.map((s) => `${s.name} (${s.density.toFixed(2)} p/m²)`).join(" · ")}
                </span>
              </div>
              <Link
                href="/"
                className="font-semibold underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg-base"
              >
                Inspect Control Room →
              </Link>
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6">{children}</main>
    </div>
  );
}
