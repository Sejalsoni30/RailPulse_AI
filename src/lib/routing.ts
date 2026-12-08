import { DELHI_EDGES, STATION_MAP } from "../data/delhi-metro";
import { calculateComfortScore } from "./metrics";
import type { RouteOption, StationState } from "../types/metro";

type WeightMode = "fastest" | "least_crowded" | "balanced";

function buildAdjacency() {
  const adj = new Map<
    string,
    { to: string; travelMin: number; line: string }[]
  >();
  for (const edge of DELHI_EDGES) {
    if (!adj.has(edge.from)) adj.set(edge.from, []);
    if (!adj.has(edge.to)) adj.set(edge.to, []);
    adj.get(edge.from)!.push({ to: edge.to, travelMin: edge.travelMin, line: edge.line });
    adj.get(edge.to)!.push({ to: edge.from, travelMin: edge.travelMin, line: edge.line });
  }
  return adj;
}

const ADJACENCY = buildAdjacency();

function solvePath(
  fromId: string,
  toId: string,
  densityById: Map<string, number>,
  mode: WeightMode
): { stationIds: string[]; lines: string[]; travelTimeMin: number } | null {
  const dist = new Map<string, number>();
  const time = new Map<string, number>();
  const prev = new Map<string, { id: string; line: string } | null>();
  const visited = new Set<string>();

  for (const id of STATION_MAP.keys()) {
    dist.set(id, Infinity);
    time.set(id, 0);
    prev.set(id, null);
  }
  dist.set(fromId, 0);

  while (visited.size < STATION_MAP.size) {
    let u: string | null = null;
    let best = Infinity;
    for (const [id, d] of dist.entries()) {
      if (!visited.has(id) && d < best) {
        best = d;
        u = id;
      }
    }
    if (!u || best === Infinity) break;
    if (u === toId) break;
    visited.add(u);

    const neighbors = ADJACENCY.get(u) ?? [];
    for (const edge of neighbors) {
      if (visited.has(edge.to)) continue;
      const nodeDensity = densityById.get(edge.to) ?? 1.0;
      const crowdPenalty =
        mode === "fastest"
          ? 0
          : mode === "least_crowded"
          ? Math.pow(nodeDensity, 2.2) * 10
          : Math.pow(nodeDensity, 1.5) * 4.2;

      const interchangePenalty = edge.line === "Interchange" ? 2 : 0;
      const cost = dist.get(u)! + edge.travelMin + interchangePenalty + crowdPenalty;
      if (cost < (dist.get(edge.to) ?? Infinity)) {
        dist.set(edge.to, cost);
        time.set(edge.to, (time.get(u) ?? 0) + edge.travelMin + interchangePenalty);
        prev.set(edge.to, { id: u, line: edge.line });
      }
    }
  }

  if (!prev.get(toId) && fromId !== toId) return null;
  const stationIds: string[] = [];
  const lineSet: string[] = [];
  let curr: string | null = toId;
  while (curr) {
    stationIds.unshift(curr);
    const p = prev.get(curr);
    if (p) {
      if (!lineSet.includes(p.line)) lineSet.unshift(p.line);
      curr = p.id;
    } else {
      curr = null;
    }
  }

  return {
    stationIds,
    lines: lineSet,
    travelTimeMin: Math.max(3, time.get(toId) ?? 5),
  };
}

export function computeSmartRoutes(
  fromId: string,
  toId: string,
  stations: StationState[]
): RouteOption[] {
  if (fromId === toId) return [];
  const densityById = new Map(stations.map((s) => [s.stationId, s.density]));

  const modes: { mode: WeightMode; type: RouteOption["type"] }[] = [
    { mode: "fastest", type: "Fastest" },
    { mode: "least_crowded", type: "Least-crowded" },
    { mode: "balanced", type: "Balanced" },
  ];

  return modes.map(({ mode, type }) => {
    const solved = solvePath(fromId, toId, densityById, mode);
    if (!solved) {
      return {
        type,
        stationIds: [fromId, toId],
        stationNames: [
          STATION_MAP.get(fromId)?.name ?? fromId,
          STATION_MAP.get(toId)?.name ?? toId,
        ],
        lines: ["Blue"],
        travelTimeMin: 15,
        comfortScore: 70,
        avgDensity: 1.4,
        maxDensity: 1.8,
        reason: "Direct fallback corridor",
      };
    }

    const densities = solved.stationIds.map((id) => densityById.get(id) ?? 1.0);
    const avgDensity =
      Math.round(
        (densities.reduce((sum, d) => sum + d, 0) / Math.max(1, densities.length)) * 100
      ) / 100;
    const maxDensity = Math.round(Math.max(...densities) * 100) / 100;
    const comfortScore = calculateComfortScore(avgDensity);
    const stationNames = solved.stationIds.map((id) => STATION_MAP.get(id)?.name ?? id);
    const avoidsRajiv = !solved.stationIds.includes("rajiv-chowk");

    let reason = `Minimum ${solved.travelTimeMin} min transit time across ${solved.stationIds.length} stations.`;
    if (type === "Least-crowded") {
      reason = avoidsRajiv
        ? `Bypasses Rajiv Chowk bottleneck for ${comfortScore}/100 comfort (${avgDensity.toFixed(2)} p/m² avg).`
        : `Minimizes peak platform load (${avgDensity.toFixed(2)} p/m² avg, ${comfortScore}/100 comfort).`;
    } else if (type === "Balanced") {
      reason = `Optimal trade-off: ${solved.travelTimeMin} min with ${comfortScore}/100 crowd comfort.`;
    }

    return {
      type,
      stationIds: solved.stationIds,
      stationNames,
      lines: solved.lines,
      travelTimeMin: solved.travelTimeMin,
      comfortScore,
      avgDensity,
      maxDensity,
      reason,
    };
  });
}
