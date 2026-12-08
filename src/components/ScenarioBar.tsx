"use client";

import { Badge, Button, Card } from "@/components/ui/primitives";
import { SCENARIOS } from "@/data/delhi-metro";
import { setScenario, useMetroZustand } from "@/lib/store";
import type { ScenarioId } from "@/types/metro";
import { Flame, Zap } from "lucide-react";
import { memo, useCallback } from "react";

export const ScenarioBar = memo(function ScenarioBar({
  onScenarioTriggered,
}: {
  onScenarioTriggered?: (id: ScenarioId) => void;
}) {
  const scenario = useMetroZustand((s) => s.scenario);
  const active = SCENARIOS.find((s) => s.id === scenario);

  const handleSelect = useCallback(
    (id: ScenarioId) => {
      setScenario(id);
      onScenarioTriggered?.(id);
    },
    [onScenarioTriggered]
  );

  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <Zap className="h-4 w-4 text-text-primary" aria-hidden="true" />
          <h2 className="text-sm font-semibold">Scenario Simulator</h2>
          {scenario !== "normal" && (
            <Badge variant="danger">
              <Flame className="h-3 w-3" aria-hidden="true" />
              {active?.label}
            </Badge>
          )}
        </div>
        <span className="text-xs text-text-secondary">{active?.description}</span>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {SCENARIOS.map((sc) => {
          const isCurrent = scenario === sc.id;
          return (
            <Button
              key={sc.id}
              size="sm"
              variant={isCurrent ? "primary" : "secondary"}
              onClick={() => handleSelect(sc.id)}
              aria-pressed={isCurrent}
            >
              {sc.label}
            </Button>
          );
        })}
      </div>
    </Card>
  );
});
