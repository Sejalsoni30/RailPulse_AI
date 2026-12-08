"use client";

import { Skeleton } from "@/components/ui/primitives";
import type { HistoryPoint } from "@/lib/simulator";
import { useIsMounted } from "@/lib/store";
import { readCssVar, useUiSettings } from "@/lib/theme";
import { formatTime } from "@/lib/utils";
import type { StationForecast } from "@/types/metro";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

function useChartPalette() {
  const { resolvedDark } = useUiSettings();
  const mounted = useIsMounted();
  if (!mounted) {
    return {
      actual: "var(--chart-actual)",
      predicted: "var(--chart-predicted)",
      band: "var(--chart-band)",
      barPrimary: "var(--chart-bar-primary)",
      barSecondary: "var(--chart-bar-secondary)",
      barMuted: "var(--chart-bar-muted)",
      peakBand: "var(--peak-band)",
      textSecondary: "var(--text-secondary)",
      textPrimary: "var(--text-primary)",
      surface: "var(--bg-surface)",
      border: "var(--border-strong)",
      resolvedDark,
    };
  }
  return {
    actual: readCssVar("--chart-actual"),
    predicted: readCssVar("--chart-predicted"),
    band: readCssVar("--chart-band"),
    barPrimary: readCssVar("--chart-bar-primary"),
    barSecondary: readCssVar("--chart-bar-secondary"),
    barMuted: readCssVar("--chart-bar-muted"),
    peakBand: readCssVar("--peak-band"),
    textSecondary: readCssVar("--text-secondary"),
    textPrimary: readCssVar("--text-primary"),
    surface: readCssVar("--bg-surface"),
    border: readCssVar("--border-strong"),
    resolvedDark,
  };
}

export function ForecastBandChart({
  history,
  forecast,
}: {
  history: HistoryPoint[];
  forecast: StationForecast | undefined;
}) {
  const mounted = useIsMounted();
  const palette = useChartPalette();
  if (!mounted) return <Skeleton className="h-72 w-full" />;

  const actualData = history.slice(-10).map((pt) => ({
    label: formatTime(pt.timestamp),
    actual: pt.density,
    predicted: null as number | null,
    band: null as [number, number] | null,
  }));

  const futureData =
    forecast?.points.map((pt) => ({
      label: `+${pt.horizonMin}m`,
      actual: null as number | null,
      predicted: pt.predictedDensity,
      band: [pt.lowerDensity, pt.upperDensity] as [number, number],
    })) ?? [];

  const bridge =
    actualData.length > 0 && futureData.length > 0
      ? [
          ...actualData.slice(0, -1),
          {
            ...actualData[actualData.length - 1],
            predicted: actualData[actualData.length - 1].actual,
          },
          ...futureData,
        ]
      : [...actualData, ...futureData];

  const peakHorizons =
    forecast?.points.filter((p) => p.predictedDensity >= 2.0).map((p) => `+${p.horizonMin}m`) ?? [];

  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <AreaChart data={bridge} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={palette.border} />
          <XAxis dataKey="label" tick={{ fontSize: 11, fill: palette.textSecondary }} />
          <YAxis
            domain={[0, 4.5]}
            tick={{ fontSize: 11, fill: palette.textSecondary }}
            unit=" p/m²"
          />
          <Tooltip
            contentStyle={{
              backgroundColor: palette.surface,
              borderColor: palette.border,
              color: palette.textPrimary,
              borderRadius: "8px",
              fontSize: "12px",
            }}
          />
          <Legend />
          {peakHorizons.length > 0 && (
            <ReferenceArea
              x1={peakHorizons[0]}
              x2={peakHorizons[peakHorizons.length - 1]}
              fill={palette.peakBand}
              fillOpacity={1}
            />
          )}
          <Area
            type="monotone"
            dataKey="band"
            name="Confidence Band"
            stroke="none"
            fill={palette.band}
            fillOpacity={1}
          />
          <Line
            type="monotone"
            dataKey="actual"
            name="Actual Density"
            stroke={palette.actual}
            strokeWidth={2.5}
            dot={{ r: 3 }}
            connectNulls={false}
          />
          <Line
            type="monotone"
            dataKey="predicted"
            name="Predicted Density"
            stroke={palette.predicted}
            strokeDasharray="5 4"
            strokeWidth={2}
            dot={{ r: 4 }}
            connectNulls
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function InterventionChart({
  data,
}: {
  data: { time: string; beforeAiDensity: number; afterAiDensity: number }[];
}) {
  const mounted = useIsMounted();
  const palette = useChartPalette();
  if (!mounted) return <Skeleton className="h-64 w-full" />;

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <LineChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke={palette.border} />
          <XAxis dataKey="time" tick={{ fontSize: 11, fill: palette.textSecondary }} />
          <YAxis domain={[0, 4.5]} tick={{ fontSize: 11, fill: palette.textSecondary }} />
          <Tooltip
            contentStyle={{
              backgroundColor: palette.surface,
              borderColor: palette.border,
              color: palette.textPrimary,
              borderRadius: "8px",
              fontSize: "12px",
            }}
          />
          <Legend />
          <ReferenceArea x1="08:45" x2="09:30" fill={palette.peakBand} />
          <Line
            type="monotone"
            dataKey="beforeAiDensity"
            name="Before AI Intervention"
            stroke={palette.predicted}
            strokeDasharray="5 4"
            strokeWidth={2}
          />
          <Line
            type="monotone"
            dataKey="afterAiDensity"
            name="After AI Intervention"
            stroke={palette.actual}
            strokeWidth={2.5}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function BarMetricChart({
  data,
  xKey,
  yKey,
  name,
  tone = "primary",
}: {
  data: Record<string, string | number>[];
  xKey: string;
  yKey: string;
  name: string;
  tone?: "primary" | "safe" | "ai";
}) {
  const mounted = useIsMounted();
  const palette = useChartPalette();
  if (!mounted) return <Skeleton className="h-64 w-full" />;

  const fill =
    tone === "safe"
      ? palette.barSecondary
      : tone === "ai"
      ? palette.barMuted
      : palette.barPrimary;

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <BarChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke={palette.border} />
          <XAxis dataKey={xKey} tick={{ fontSize: 11, fill: palette.textSecondary }} />
          <YAxis tick={{ fontSize: 11, fill: palette.textSecondary }} />
          <Tooltip
            contentStyle={{
              backgroundColor: palette.surface,
              borderColor: palette.border,
              color: palette.textPrimary,
              borderRadius: "8px",
              fontSize: "12px",
            }}
          />
          <Bar dataKey={yKey} name={name} fill={fill} radius={[6, 6, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
