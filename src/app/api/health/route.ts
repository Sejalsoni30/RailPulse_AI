import { getServerEnvStatus } from "@/lib/env";
import { NextResponse } from "next/server";

export async function GET() {
  const env = getServerEnvStatus();
  let geminiReachable = false;

  if (env.geminiConfigured && process.env.GEMINI_API_KEY) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${process.env.GEMINI_API_KEY}`,
        { cache: "no-store" }
      );
      geminiReachable = res.ok;
    } catch {
      geminiReachable = false;
    }
  }

  return NextResponse.json({
    ...env,
    geminiReachable,
    timestamp: Date.now(),
  });
}
