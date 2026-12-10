-- RailPulse AI BigQuery telemetry schema (Delhi Metro crowd analytics)
CREATE SCHEMA IF NOT EXISTS `metro_telemetry`
OPTIONS (
  location = 'asia-south1',
  description = 'Real-time crowd telemetry, forecasts, AI interventions, and hourly rollups'
);

-- Raw per-platform crowd telemetry (3-second interval readings, 30-day partition retention)
CREATE TABLE IF NOT EXISTS `metro_telemetry.station_readings` (
  reading_id STRING NOT NULL,
  station_id STRING NOT NULL,
  station_name STRING NOT NULL,
  line STRING NOT NULL,
  platform_number INT64 NOT NULL,
  headcount INT64 NOT NULL,
  density_p_sqm FLOAT64 NOT NULL,
  crowd_status STRING NOT NULL,
  trend STRING,
  risk_score INT64 NOT NULL,
  scenario_id STRING,
  recorded_at TIMESTAMP NOT NULL
)
PARTITION BY DATE(recorded_at)
CLUSTER BY station_id, crowd_status
OPTIONS (
  partition_expiration_days = 30
);

-- 15, 30, and 45-minute congestion forecasts (Vertex AI and seasonality fallback)
CREATE TABLE IF NOT EXISTS `metro_telemetry.crowd_predictions` (
  prediction_id STRING NOT NULL,
  station_id STRING NOT NULL,
  horizon_min INT64 NOT NULL,
  predicted_density FLOAT64 NOT NULL,
  lower_density FLOAT64 NOT NULL,
  upper_density FLOAT64 NOT NULL,
  confidence FLOAT64,
  model_source STRING NOT NULL,
  predicted_at TIMESTAMP NOT NULL
)
PARTITION BY DATE(predicted_at)
CLUSTER BY station_id, horizon_min
OPTIONS (
  partition_expiration_days = 90
);

-- Multi-agent intervention logs and before/after density impact tracking
CREATE TABLE IF NOT EXISTS `metro_telemetry.ai_interventions` (
  intervention_id STRING NOT NULL,
  run_id STRING NOT NULL,
  station_id STRING NOT NULL,
  recommended_action STRING NOT NULL,
  operator_status STRING NOT NULL,
  density_before FLOAT64 NOT NULL,
  density_after FLOAT64,
  created_at TIMESTAMP NOT NULL
)
PARTITION BY DATE(created_at)
CLUSTER BY station_id, operator_status
OPTIONS (
  partition_expiration_days = 180
);

-- Pre-aggregated hourly rollups used by Analytics dashboards without scanning raw readings
CREATE TABLE IF NOT EXISTS `metro_telemetry.station_rollups_hourly` (
  station_id STRING NOT NULL,
  hour_bucket TIMESTAMP NOT NULL,
  avg_density FLOAT64 NOT NULL,
  peak_density FLOAT64 NOT NULL,
  avg_headcount INT64 NOT NULL
)
PARTITION BY DATE(hour_bucket)
CLUSTER BY station_id
OPTIONS (
  partition_expiration_days = 90
);
