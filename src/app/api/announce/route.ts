import { NextRequest, NextResponse } from "next/server";

interface AnnounceBody {
  stationName?: string;
  status?: string;
  density?: number;
  action?: string;
  scenario?: string;
}

function buildFallbackAnnouncement(body: AnnounceBody) {
  const station = body.stationName || "Rajiv Chowk";
  const status = body.status || "Crowded";
  const density = typeof body.density === "number" ? body.density.toFixed(2) : "2.40";
  const action = body.action || "use alternate gates and distribute evenly along the platform";

  return {
    english: `Attention passengers at ${station} Metro Station: Platform density is currently ${status} (${density} passengers/m²). For your safety and faster boarding, please ${action.toLowerCase()}.`,
    hindi: `${station} मेट्रो स्टेशन के यात्रियों का ध्यान आकर्षित किया जाता है: प्लेटफॉर्म पर भीड़ वर्तमान में ${status === "Critical" ? "अत्यधिक" : "अधिक"} (${density} यात्री/वर्ग मीटर) है। कृपया सुरक्षित और सुगम यात्रा के लिए वैकल्पिक द्वारों का उपयोग करें तथा प्लेटफॉर्म के दोनों सिरों की ओर बढ़ें।`,
    source: "fallback" as const,
  };
}

export async function POST(req: NextRequest) {
  let body: AnnounceBody = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(buildFallbackAnnouncement(body));
  }

  const prompt = `You are a Delhi Metro station announcer. Generate a concise, calm, passenger-friendly PA announcement in both English and Hindi (Devanagari script) based on:
Station: ${body.stationName || "Rajiv Chowk"}
Crowd Status: ${body.status || "Crowded"}
Density: ${body.density ?? 2.4} passengers/m2
Recommended Action: ${body.action || "Distribute along platform"}
Scenario: ${body.scenario || "normal"}

Return strict JSON with keys "english" and "hindi" only.`;

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json" },
        }),
      }
    );

    if (!res.ok) {
      return NextResponse.json(buildFallbackAnnouncement(body));
    }
    const data = await res.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    const parsed = rawText ? JSON.parse(rawText) : null;
    if (parsed?.english && parsed?.hindi) {
      return NextResponse.json({
        english: String(parsed.english),
        hindi: String(parsed.hindi),
        source: "gemini",
      });
    }
  } catch {}

  return NextResponse.json(buildFallbackAnnouncement(body));
}
