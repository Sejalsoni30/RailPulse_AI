import { runMultiAgentWithGemini } from "@/lib/agents";
import type { ScenarioId, StationState } from "@/types/metro";
import { NextRequest } from "next/server";

export async function POST(req: NextRequest) {
  let stations: StationState[] = [];
  let scenario: ScenarioId = "normal";

  try {
    const body = (await req.json()) as {
      stations?: StationState[];
      scenario?: ScenarioId;
    };
    stations = body.stations ?? [];
    scenario = body.scenario ?? "normal";
  } catch {
    return new Response(JSON.stringify({ error: "Invalid request" }), { status: 400 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      try {
        const result = await runMultiAgentWithGemini(stations, scenario);
        for (const msg of result.messages) {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify({ type: "message", payload: msg })}\n\n`)
          );
          await new Promise((r) => setTimeout(r, 220));
        }
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify({ type: "plan", payload: result.plan })}\n\n`)
        );
        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
      } catch (err) {
        controller.enqueue(
          encoder.encode(
            `data: ${JSON.stringify({
              type: "error",
              payload: err instanceof Error ? err.message : "Agent stream failed",
            })}\n\n`
          )
        );
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
