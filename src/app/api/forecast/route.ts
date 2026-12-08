import { forecastWithVertexOrFallback } from "@/lib/forecaster";
import type { HistoryPoint } from "@/lib/simulator";
import type { ScenarioId, StationState } from "@/types/metro";
import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      stations?: StationState[];
      history?: Record<string, HistoryPoint[]>;
      scenario?: ScenarioId;
    };
    const stations = body.stations ?? [];
    const history = body.history ?? {};
    const scenario = body.scenario ?? "normal";

    const forecasts = await Promise.all(
      stations.map((station) =>
        forecastWithVertexOrFallback(station, history[station.stationId] ?? [], scenario)
      )
    );

    return NextResponse.json({
      forecasts,
      timestamp: Date.now(),
    });
  } catch {
    return NextResponse.json({ error: "Failed to compute forecasts" }, { status: 400 });
  }
}
