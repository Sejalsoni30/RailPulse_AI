SELECT
  station_id,
  station_name,
  ROUND(AVG(density_p_sqm), 2) AS avg_density,
  MAX(headcount) AS peak_headcount,
  COUNTIF(crowd_status IN ('Crowded', 'Critical')) AS congested_intervals
FROM `metro_telemetry.station_readings`
WHERE recorded_at >= TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 7 DAY)
GROUP BY station_id, station_name
ORDER BY avg_density DESC
LIMIT 12;

SELECT
  EXTRACT(HOUR FROM recorded_at AT TIME ZONE 'Asia/Kolkata') AS hour_ist,
  EXTRACT(DAYOFWEEK FROM recorded_at AT TIME ZONE 'Asia/Kolkata') AS day_of_week,
  ROUND(AVG(density_p_sqm), 2) AS avg_density
FROM `metro_telemetry.station_readings`
WHERE recorded_at >= TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 30 DAY)
GROUP BY hour_ist, day_of_week
ORDER BY day_of_week, hour_ist;

SELECT
  station_id,
  COUNT(*) AS total_interventions,
  ROUND(AVG(density_before), 2) AS avg_density_before,
  ROUND(AVG(density_after), 2) AS avg_density_after,
  ROUND(AVG(density_before - density_after), 2) AS avg_density_reduction
FROM `metro_telemetry.ai_interventions`
WHERE operator_status = 'approved'
  AND density_after IS NOT NULL
GROUP BY station_id
ORDER BY avg_density_reduction DESC;
