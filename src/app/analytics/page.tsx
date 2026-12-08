"use client";

import { Badge, Card, Skeleton } from "@/components/ui/primitives";
import {
  getBeforeAfterIntervention,
  getBusiestStations,
  getHistoricalTrends,
  getPeakHourDistribution,
} from "@/lib/analytics";
import { useStationsList } from "@/lib/store";
import { BarChart3, Database } from "lucide-react";
import dynamic from "next/dynamic";
import { useMemo } from "react";

const InterventionChart = dynamic(
  () => import("@/components/CrowdCharts").then((m) => m.InterventionChart),
  { ssr: false, loading: () => <Skeleton className="h-64 w-full" /> }
);
const BarMetricChart = dynamic(
  () => import("@/components/CrowdCharts").then((m) => m.BarMetricChart),
  { ssr: false, loading: () => <Skeleton className="h-64 w-full" /> }
);

const SAMPLE_SQL_PREVIEW = `SELECT station_name, ROUND(AVG(density_p_sqm), 2) AS avg_density,
  MAX(headcount) AS peak_headcount
FROM \`railpulse.metro_telemetry.station_readings\`
WHERE DATE(recorded_at) >= DATE_SUB(CURRENT_DATE(), INTERVAL 7 DAY)
GROUP BY station_name
ORDER BY avg_density DESC;`;

export default function AnalyticsPage() {
  const stations = useStationsList();
  const weekly = useMemo(() => getHistoricalTrends(), []);
  const peaks = useMemo(() => getPeakHourDistribution(), []);
  const busiest = useMemo(() => getBusiestStations(stations), [stations]);
  const intervention = useMemo(() => getBeforeAfterIntervention(), []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Network Analytics & BigQuery Insights
          </h1>
          <p className="text-xs text-text-secondary">
            Historical ridership trends, peak hours, busiest hubs, and AI intervention impact
          </p>
        </div>
        <Badge variant="secondary">Mocked BigQuery Demo Dataset</Badge>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-4">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Before vs. After AI Intervention (p/m²)</h2>
            <Badge variant="success" className="tabular-nums">-38% Peak Load</Badge>
          </div>
          <InterventionChart data={intervention} />
        </Card>

        <Card className="p-4">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Busiest Stations (Live Headcount)</h2>
            <BarChart3 className="h-4 w-4 text-text-muted" aria-hidden="true" />
          </div>
          <BarMetricChart
            data={busiest}
            xKey="code"
            yKey="headcount"
            name="Passengers"
            tone="primary"
          />
        </Card>

        <Card className="p-4">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Weekly Passenger Volume (Thousands)</h2>
          </div>
          <BarMetricChart
            data={weekly as unknown as Record<string, string | number>[]}
            xKey="date"
            yKey="totalPassengersK"
            name="Daily Riders (k)"
            tone="safe"
          />
        </Card>

        <Card className="p-4">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Peak Hours Distribution</h2>
          </div>
          <BarMetricChart
            data={peaks}
            xKey="hour"
            yKey="passengers"
            name="Hourly Passengers"
            tone="ai"
          />
        </Card>
      </div>

      <Card className="p-4 space-y-2">
        <div className="flex items-center gap-2">
          <Database className="h-4 w-4 text-text-primary" aria-hidden="true" />
          <h2 className="text-sm font-semibold">BigQuery Analytics Query Preview</h2>
        </div>
        <pre className="overflow-x-auto rounded-lg border border-border-subtle bg-bg-base p-4 font-mono text-xs text-text-primary">
          {SAMPLE_SQL_PREVIEW}
        </pre>
      </Card>
    </div>
  );
}
