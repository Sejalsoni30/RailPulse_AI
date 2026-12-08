"use client";

import { DELHI_EDGES, DELHI_STATIONS } from "@/data/delhi-metro";
import { getClientEnvStatus } from "@/lib/env";
import { getStatusColorVar } from "@/lib/metrics";
import { setExternalStatus } from "@/lib/store";
import { getGoogleMapStyles, readCssVar, STATUS_META, useUiSettings } from "@/lib/theme";
import type { CrowdStatus, RouteOption, Station, StationState } from "@/types/metro";
import { memo, useEffect, useMemo, useRef, useState } from "react";

interface GoogleMapApi {
  maps: {
    Map: new (el: HTMLElement, opts: Record<string, unknown>) => unknown;
    Marker: new (opts: Record<string, unknown>) => {
      setMap: (m: unknown) => void;
      setIcon: (icon: unknown) => void;
      setTitle: (t: string) => void;
    };
    Polyline: new (opts: Record<string, unknown>) => {
      setMap: (m: unknown) => void;
      setPath: (p: { lat: number; lng: number }[]) => void;
    };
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

const PROJECTED_STATIONS = DELHI_STATIONS.map((s) => ({
  station: s,
  pos: projectToSvg(s.lat, s.lng),
}));

const StationSvgNode = memo(function StationSvgNode({
  station,
  pos,
  status,
  isHighlighted,
  dimmed,
  onSelect,
}: {
  station: Station;
  pos: { x: number; y: number };
  status: CrowdStatus;
  isHighlighted: boolean;
  dimmed: boolean;
  onSelect?: (id: string) => void;
}) {
  const fillVar = getStatusColorVar(status);
  const isUrgent = status === "Critical" || status === "Crowded";
  return (
    <g
      onClick={() => onSelect?.(station.id)}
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
        r={station.isInterchange ? 8 : 6}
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
        {station.code}
      </text>
    </g>
  );
});

export const MetroMap = memo(function MetroMap({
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
  const mapInstanceRef = useRef<unknown>(null);
  const markersRef = useRef<Map<string, { setIcon: (i: unknown) => void; setTitle: (t: string) => void }>>(
    new Map()
  );
  const polyRef = useRef<{ setPath: (p: { lat: number; lng: number }[]) => void } | null>(null);
  const { mapsConfigured, mapsApiKey } = getClientEnvStatus();
  const [googleReady, setGoogleReady] = useState(false);
  const { resolvedDark, focusMode } = useUiSettings();

  const stateById = useMemo(
    () => new Map(stations.map((s) => [s.stationId, s])),
    [stations]
  );
  const highlightedIds = useMemo(
    () => new Set(highlightedRoute?.stationIds ?? []),
    [highlightedRoute]
  );

  useEffect(() => {
    if (!mapsConfigured || !mapsApiKey || !mapContainerRef.current) return;
    const win = window as unknown as { google?: GoogleMapApi };
    const scriptId = "google-maps-js";

    const updateGoogleMap = () => {
      if (!win.google?.maps || !mapContainerRef.current) return;
      const g = win.google.maps;
      if (!mapInstanceRef.current) {
        mapInstanceRef.current = new g.Map(mapContainerRef.current, {
          center: { lat: 28.6328, lng: 77.2197 },
          zoom: 11,
          disableDefaultUI: true,
          styles: getGoogleMapStyles(),
        });
      }

      const strokeCol = readCssVar("--bg-base");
      const routeCol = readCssVar("--route-highlight");

      DELHI_STATIONS.forEach((st) => {
        const live = stateById.get(st.id);
        const status: CrowdStatus = live?.status ?? "Safe";
        const color = readCssVar(statusToCssVarName(status));
        const dimmed =
          focusMode &&
          status !== "Critical" &&
          status !== "Crowded" &&
          !highlightedIds.has(st.id);

        const icon = {
          path: g.SymbolPath.CIRCLE,
          scale: highlightedIds.has(st.id) ? 10 : 7,
          fillColor: color,
          fillOpacity: dimmed ? 0.25 : 0.95,
          strokeColor: strokeCol,
          strokeWeight: 2,
        };
        const title = `${st.name} (${live?.density.toFixed(2) ?? "--"} p/m²)`;

        const existing = markersRef.current.get(st.id);
        if (existing) {
          existing.setIcon(icon);
          existing.setTitle(title);
        } else {
          const marker = new g.Marker({
            position: { lat: st.lat, lng: st.lng },
            map: mapInstanceRef.current,
            title,
            icon,
          });
          markersRef.current.set(st.id, marker);
        }
      });

      const path =
        highlightedRoute && highlightedRoute.stationIds.length >= 2
          ? highlightedRoute.stationIds
              .map((id) => DELHI_STATIONS.find((s) => s.id === id))
              .filter(Boolean)
              .map((s) => ({ lat: s!.lat, lng: s!.lng }))
          : [];

      if (polyRef.current) {
        polyRef.current.setPath(path);
      } else if (path.length >= 2) {
        polyRef.current = new g.Polyline({
          path,
          map: mapInstanceRef.current,
          strokeColor: routeCol,
          strokeOpacity: 0.95,
          strokeWeight: 4,
        });
      }

      setExternalStatus({ mapsLoaded: true });
      setGoogleReady(true);
    };

    if (win.google?.maps) {
      updateGoogleMap();
      return;
    }

    if (!document.getElementById(scriptId)) {
      const script = document.createElement("script");
      script.id = scriptId;
      script.src = `https://maps.googleapis.com/maps/api/js?key=${mapsApiKey}`;
      script.async = true;
      script.onload = updateGoogleMap;
      document.head.appendChild(script);
    }
  }, [mapsConfigured, mapsApiKey, highlightedRoute, stateById, highlightedIds, resolvedDark, focusMode]);

  const statuses: CrowdStatus[] = ["Safe", "Moderate", "Crowded", "Critical"];

  return (
    <div className="rounded-xl border border-border-subtle bg-bg-surface p-4 min-h-[360px]">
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
              const fromSt = PROJECTED_STATIONS.find((s) => s.station.id === edge.from);
              const toSt = PROJECTED_STATIONS.find((s) => s.station.id === edge.to);
              if (!fromSt || !toSt) return null;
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
                  x1={fromSt.pos.x}
                  y1={fromSt.pos.y}
                  x2={toSt.pos.x}
                  y2={toSt.pos.y}
                  stroke={stroke}
                  strokeWidth={isRouteEdge ? 4.5 : 2}
                  strokeDasharray={edge.line === "Interchange" && !isRouteEdge ? "4 4" : undefined}
                  opacity={focusMode && !isRouteEdge ? 0.3 : highlightedRoute && !isRouteEdge ? 0.35 : 0.9}
                />
              );
            })}

            {PROJECTED_STATIONS.map(({ station, pos }) => {
              const live = stateById.get(station.id);
              const status: CrowdStatus = live?.status ?? "Safe";
              const isHighlighted =
                highlightedIds.has(station.id) || selectedStationId === station.id;
              const isUrgent = status === "Critical" || status === "Crowded";
              const dimmed = focusMode && !isUrgent && !isHighlighted;

              return (
                <StationSvgNode
                  key={station.id}
                  station={station}
                  pos={pos}
                  status={status}
                  isHighlighted={isHighlighted}
                  dimmed={dimmed}
                  onSelect={onSelectStation}
                />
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
});
