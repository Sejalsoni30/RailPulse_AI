"use client";

import { DELHI_EDGES, DELHI_STATIONS } from "@/data/delhi-metro";
import { getClientEnvStatus } from "@/lib/env";
import { getStatusColorVar } from "@/lib/metrics";
import { setExternalStatus } from "@/lib/store";
import { getGoogleMapStyles, readCssVar, STATUS_META, useUiSettings } from "@/lib/theme";
import type { CrowdStatus, RouteOption, StationState } from "@/types/metro";
import { useEffect, useRef, useState } from "react";

interface GoogleMapApi {
  maps: {
    Map: new (el: HTMLElement, opts: Record<string, unknown>) => unknown;
    Marker: new (opts: Record<string, unknown>) => { setMap: (m: unknown) => void };
    Polyline: new (opts: Record<string, unknown>) => { setMap: (m: unknown) => void };
    SymbolPath: { CIRCLE: unknown };
  };
}

function projectToSvg(lat: number, lng: number) {
  const minLat = 28.53;
  const maxLat = 28.735;
  const minLng = 77.04;
  const maxLng = 77.375;
  const x = ((lng - minLng) / (maxLng - minLng)) * 640 + 40;
  const y = 380 - ((lat - minLat) / (maxLat - minLat)) * 320;
  return { x, y };
}

function statusToCssVarName(status: CrowdStatus): string {
  switch (status) {
    case "Critical":
      return "--status-critical";
    case "Crowded":
      return "--status-crowded";
    case "Moderate":
      return "--status-moderate";
    case "Safe":
      return "--status-safe";
  }
}

export function MetroMap({
  stations,
  highlightedRoute,
  onSelectStation,
  selectedStationId,
}: {
  stations: StationState[];
  highlightedRoute?: RouteOption | null;
  onSelectStation?: (stationId: string) => void;
  selectedStationId?: string;
}) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const { mapsConfigured, mapsApiKey } = getClientEnvStatus();
  const [googleReady, setGoogleReady] = useState(false);
  const { resolvedDark, focusMode } = useUiSettings();

  const stateById = new Map(stations.map((s) => [s.stationId, s]));
  const highlightedIds = new Set(highlightedRoute?.stationIds ?? []);

  useEffect(() => {
    if (!mapsConfigured || !mapsApiKey || !mapContainerRef.current) return;
    const win = window as unknown as { google?: GoogleMapApi };
    const scriptId = "google-maps-js";

    const renderMap = () => {
      if (!win.google?.maps || !mapContainerRef.current) return;
      const g = win.google.maps;
      const localStateById = new Map(stations.map((s) => [s.stationId, s]));
      const localHighlightedIds = new Set(highlightedRoute?.stationIds ?? []);
      const map = new g.Map(mapContainerRef.current, {
        center: { lat: 28.6328, lng: 77.2197 },
        zoom: 11,
        disableDefaultUI: true,
        styles: getGoogleMapStyles(),
      });

      const strokeCol = readCssVar("--bg-base");
      const routeCol = readCssVar("--route-highlight");

      DELHI_STATIONS.forEach((st) => {
        const live = localStateById.get(st.id);
        const status: CrowdStatus = live?.status ?? "Safe";
        const color = readCssVar(statusToCssVarName(status));
        const dimmed =
          focusMode &&
          status !== "Critical" &&
          status !== "Crowded" &&
          !localHighlightedIds.has(st.id);

        new g.Marker({
          position: { lat: st.lat, lng: st.lng },
          map,
          title: `${st.name} (${live?.density.toFixed(2) ?? "--"} p/m²)`,
          icon: {
            path: g.SymbolPath.CIRCLE,
            scale: localHighlightedIds.has(st.id) ? 10 : 7,
            fillColor: color,
            fillOpacity: dimmed ? 0.25 : 0.95,
            strokeColor: strokeCol,
            strokeWeight: 2,
          },
        });
      });

      if (highlightedRoute && highlightedRoute.stationIds.length >= 2) {
        const path = highlightedRoute.stationIds
          .map((id) => DELHI_STATIONS.find((s) => s.id === id))
          .filter(Boolean)
          .map((s) => ({ lat: s!.lat, lng: s!.lng }));
        new g.Polyline({
          path,
          map,
          strokeColor: routeCol,
          strokeOpacity: 0.95,
          strokeWeight: 4,
        });
      }

      setExternalStatus({ mapsLoaded: true });
      setGoogleReady(true);
    };

    if (win.google?.maps) {
      renderMap();
      return;
    }

    if (!document.getElementById(scriptId)) {
      const script = document.createElement("script");
      script.id = scriptId;
      script.src = `https://maps.googleapis.com/maps/api/js?key=${mapsApiKey}`;
      script.async = true;
      script.onload = renderMap;
      document.head.appendChild(script);
    }
  }, [mapsConfigured, mapsApiKey, highlightedRoute, stations, resolvedDark, focusMode]);

  const statuses: CrowdStatus[] = ["Safe", "Moderate", "Crowded", "Critical"];

  return (
    <div className="rounded-xl border border-border-subtle bg-bg-surface p-4">
      {mapsConfigured && googleReady ? (
        <div
          ref={mapContainerRef}
          className="h-80 w-full rounded-lg border border-border-subtle"
        />
      ) : (
        <>
          {mapsConfigured && <div ref={mapContainerRef} className="hidden" />}
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-text-secondary">
            <span className="font-medium text-text-primary">
              Delhi Metro Network Map (Blue · Yellow · Red)
            </span>
            <span>{mapsConfigured ? "Loading Google Maps..." : "Interactive Network View"}</span>
          </div>
          <svg
            viewBox="0 0 720 420"
            className="h-72 w-full rounded-lg border border-border-subtle bg-bg-base"
            role="img"
            aria-label="Delhi Metro congestion network map"
          >
            {DELHI_EDGES.map((edge) => {
              const fromSt = DELHI_STATIONS.find((s) => s.id === edge.from);
              const toSt = DELHI_STATIONS.find((s) => s.id === edge.to);
              if (!fromSt || !toSt) return null;
              const p1 = projectToSvg(fromSt.lat, fromSt.lng);
              const p2 = projectToSvg(toSt.lat, toSt.lng);
              const isRouteEdge =
                highlightedRoute &&
                highlightedRoute.stationIds.some(
                  (id, idx) =>
                    (id === edge.from && highlightedRoute.stationIds[idx + 1] === edge.to) ||
                    (id === edge.to && highlightedRoute.stationIds[idx + 1] === edge.from)
                );
              const stroke = isRouteEdge
                ? "var(--route-highlight)"
                : edge.line === "Blue"
                ? "var(--line-blue)"
                : edge.line === "Yellow"
                ? "var(--line-yellow)"
                : edge.line === "Red"
                ? "var(--line-red)"
                : "var(--line-interchange)";
              return (
                <line
                  key={`${edge.from}-${edge.to}`}
                  x1={p1.x}
                  y1={p1.y}
                  x2={p2.x}
                  y2={p2.y}
                  stroke={stroke}
                  strokeWidth={isRouteEdge ? 4.5 : 2}
                  strokeDasharray={edge.line === "Interchange" && !isRouteEdge ? "4 4" : undefined}
                  opacity={focusMode && !isRouteEdge ? 0.3 : highlightedRoute && !isRouteEdge ? 0.35 : 0.9}
                />
              );
            })}

            {DELHI_STATIONS.map((st) => {
              const pos = projectToSvg(st.lat, st.lng);
              const live = stateById.get(st.id);
              const status: CrowdStatus = live?.status ?? "Safe";
              const fillVar = getStatusColorVar(status);
              const isHighlighted = highlightedIds.has(st.id) || selectedStationId === st.id;
              const isUrgent = status === "Critical" || status === "Crowded";
              const dimmed = focusMode && !isUrgent && !isHighlighted;

              return (
                <g
                  key={st.id}
                  onClick={() => onSelectStation?.(st.id)}
                  opacity={dimmed ? 0.28 : 1}
                  className="cursor-pointer"
                >
                  {status === "Critical" && (
                    <circle
                      cx={pos.x}
                      cy={pos.y}
                      r={14}
                      fill="none"
                      stroke="var(--status-critical)"
                      strokeWidth={2}
                      opacity={0.75}
                    />
                  )}
                  {isHighlighted && (
                    <circle
                      cx={pos.x}
                      cy={pos.y}
                      r={12}
                      fill="none"
                      stroke="var(--focus-ring)"
                      strokeWidth={2}
                    />
                  )}
                  <circle
                    cx={pos.x}
                    cy={pos.y}
                    r={st.isInterchange ? 8 : 6}
                    fill={fillVar}
                    stroke="var(--bg-surface)"
                    strokeWidth={2}
                  />
                  <text
                    x={pos.x}
                    y={pos.y - 12}
                    textAnchor="middle"
                    fill="var(--text-primary)"
                    fontSize={10}
                    fontWeight={isHighlighted || isUrgent ? "700" : "500"}
                  >
                    {st.code}
                  </text>
                </g>
              );
            })}
          </svg>
        </>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-4">
          {statuses.map((st) => {
            const meta = STATUS_META[st];
            const Icon = meta.icon;
            return (
              <span key={st} className="inline-flex items-center gap-1 text-text-secondary">
                <Icon className="h-3.5 w-3.5" style={{ color: meta.dotVar }} aria-hidden="true" />
                <span>{meta.label}</span>
              </span>
            );
          })}
        </div>
        {focusMode && (
          <span className="font-medium text-text-primary underline underline-offset-2">
            Focus mode: Crowded & Critical only
          </span>
        )}
      </div>
    </div>
  );
}
