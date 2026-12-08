# RailPulse AI — Real-Time Metro Crowd Intelligence

Real-time crowd monitoring, 15–45 minute congestion forecasting, computer-vision headcount detection, Gemini multi-agent mitigation planning, and crowd-aware passenger routing for Delhi Metro (12 stations across Blue, Yellow, and Red lines).

## Architecture

```mermaid
flowchart LR
  Sim["3s Simulator / CCTV COCO-SSD"] --> Store["Unified Realtime Store (Firestore + Local Fallback)"]
  Store --> Ops["Operator Control Room (/)"]
  Store --> Vision["Vision & Platform Intelligence (/vision)"]
  Store --> Forecast["Prediction Engine (/forecast)"]
  Store --> Passenger["Public Passenger App (/passenger)"]
  Store --> Analytics["Analytics & BigQuery (/analytics)"]
  Forecast --> Vertex["Vertex AI Endpoint / Seasonality Fallback"]
  Ops --> Agents["Server API: /api/agents (Gemini Multi-Agent Orchestrator)"]
  Ops --> Announce["Server API: /api/announce (EN/HI PA Generator)"]
  Store --> BQ["BigQuery Telemetry & Cloud Functions"]
```

## Quick Start

1. Copy `.env.example` to `.env.local` and populate any optional keys (`GEMINI_API_KEY`, `NEXT_PUBLIC_FIREBASE_*`, `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`, `VERTEX_AI_ENDPOINT`).
   - When API keys are omitted, RailPulse AI runs seamlessly in **Simulated data** mode with a visible badge.
2. Install and run:
   ```bash
   npm install
   npm run dev
   ```
3. Run checks:
   ```bash
   npm run lint
   npx tsc --noEmit
   npm test
   ```

## Gemini Multi-Agent Prompt Templates

Defined in [`src/lib/agents.ts`](src/lib/agents.ts):

- **Monitoring Agent**: Inspects live headcounts, platform density (`p/m²`), and risk scores (`0–100`) to isolate top 3 congestion hotspots.
- **Prediction Agent**: Evaluates 15–45 min crowd momentum and rush-hour curve to forecast `Crowded` (`>= 2.0 p/m²`) or `Critical` (`>= 3.5 p/m²`) breaches.
- **Routing Agent**: Proposes interchange diversions (e.g., Mandi House ↔ Central Secretariat bypassing Rajiv Chowk).
- **Safety Agent**: Recommends AFC gate pacing, escalator holds, marshal deployment, and bilingual EN/HI announcements for stations above risk `65`.
- **Orchestrator**: Synthesizes specialist outputs into a plain-language plan and structured JSON action payload.

## BigQuery Schemas & Queries

- Schemas: [`bigquery/schema.sql`](bigquery/schema.sql) (`station_readings`, `crowd_predictions`, `ai_interventions` partitioned by date)
- Queries: [`bigquery/sample_queries.sql`](bigquery/sample_queries.sql) (7-day station congestion ranking, IST hour × day rush matrix, before/after AI intervention density delta)

## 2-Minute Demo Script

1. **0:00–0:25 — Control Room Login & Live Telemetry (`/`)**: Click **Enter as Demo Operator**. Highlight the 4 KPI cards, `Live` + `Simulated data` badges, and 3-second updating station table.
2. **0:25–0:50 — Scenario Simulator & Multi-Agent Console (`/`)**: Trigger **Morning Rush** or **Platform Emergency** in the Scenario Simulator. Watch Rajiv Chowk spike, critical alerts appear, click **Approve**, then click **Run Agents** to stream all 5 Gemini agents and inspect both Plain and JSON plans. Generate a bilingual **English / Hindi** announcement.
3. **0:50–1:15 — Vision & Platform Intelligence (`/vision`)**: Show live COCO-SSD person bounding boxes, adjust **Platform Area (m²)** to watch density and status dynamically shift, and inspect per-platform risk & ETA cards.
4. **1:15–1:40 — Forecasting & Analytics (`/forecast`, `/analytics`)**: Inspect 15/30/45-min confidence bands, `Next peak in X min`, the hour × day heatmap, and Before vs. After AI Intervention impact (`-38%` peak load).
5. **1:40–2:00 — Mobile Passenger App (`/passenger`)**: Switch to a mobile viewport, plan a trip from **Hauz Khas → Noida City Centre**, compare **Fastest** vs. **Least-crowded** bypass routes on the live map, and highlight crowd-aware travel tips.
