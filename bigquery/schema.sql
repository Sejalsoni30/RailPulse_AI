CREATE SCHEMA IF NOT EXISTS `metro_telemetry`;

CREATE TABLE IF NOT EXISTS `metro_telemetry.station_readings` (
  reading_id STRING NOT NULL,
  station_id STRING NOT NULL,
  station_name STRING NOT NULL,
  line STRING NOT NULL,
  platform_number INT64 NOT NULL,
  headcount INT64 NOT NULL,
  density_p_sqm FLOAT64 NOT NULL,
  crowd_status STRING NOT NULL,
  risk_score INT64 NOT NULL,
  scenario_id STRING,
  recorded_at TIMESTAMP NOT NULL
)
PARTITION BY DATE(recorded_at)
CLUSTER BY station_id, crowd_status;

CREATE TABLE IF NOT EXISTS `metro_telemetry.crowd_predictions` (
  prediction_id STRING NOT NULL,
  station_id STRING NOT NULL,
  horizon_min INT64 NOT NULL,
  predicted_density FLOAT64 NOT NULL,
  lower_density FLOAT64 NOT NULL,
  upper_density FLOAT64 NOT NULL,
  model_source STRING NOT NULL,
  predicted_at TIMESTAMP NOT NULL
)
PARTITION BY DATE(predicted_at)
CLUSTER BY station_id;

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
PARTITION BY DATE(created_at);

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
