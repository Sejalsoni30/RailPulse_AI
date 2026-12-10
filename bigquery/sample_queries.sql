-- 1. 7-day station congestion ranking (average/peak density, peak headcount, and congestion rate)
SELECT
  station_id,
  ANY_VALUE(station_name) AS station_name,
  ROUND(COALESCE(AVG(density_p_sqm), 0), 2) AS avg_density,
  ROUND(COALESCE(MAX(density_p_sqm), 0), 2) AS peak_density,
  COALESCE(MAX(headcount), 0) AS peak_headcount,
  COUNTIF(crowd_status IN ('Crowded', 'Critical')) AS congested_intervals,
  ROUND(
    COALESCE(SAFE_DIVIDE(COUNTIF(crowd_status IN ('Crowded', 'Critical')), NULLIF(COUNT(*), 0)), 0) * 100,
    1
  ) AS congested_pct
FROM `metro_telemetry.station_readings`
WHERE DATE(recorded_at) >= DATE_SUB(CURRENT_DATE('Asia/Kolkata'), INTERVAL 7 DAY)
  AND recorded_at >= TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 7 DAY)
  AND density_p_sqm IS NOT NULL
  AND density_p_sqm >= 0
GROUP BY station_id
ORDER BY avg_density DESC, congested_pct DESC
LIMIT 12;

-- 2. 30-day IST hour x day rush-hour congestion matrix (Delhi Metro operating hours 06:00-23:00 IST)
SELECT
  EXTRACT(DAYOFWEEK FROM recorded_at AT TIME ZONE 'Asia/Kolkata') AS day_of_week,
  FORMAT_TIMESTAMP('%a', recorded_at, 'Asia/Kolkata') AS day_name,
  EXTRACT(HOUR FROM recorded_at AT TIME ZONE 'Asia/Kolkata') AS hour_ist,
  ROUND(COALESCE(AVG(density_p_sqm), 0), 2) AS avg_density,
  ROUND(COALESCE(MAX(density_p_sqm), 0), 2) AS max_density,
  COUNT(*) AS sample_count
FROM `metro_telemetry.station_readings`
WHERE DATE(recorded_at) >= DATE_SUB(CURRENT_DATE('Asia/Kolkata'), INTERVAL 30 DAY)
  AND recorded_at >= TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 30 DAY)
  AND density_p_sqm IS NOT NULL
  AND EXTRACT(HOUR FROM recorded_at AT TIME ZONE 'Asia/Kolkata') BETWEEN 6 AND 23
GROUP BY day_of_week, day_name, hour_ist
ORDER BY day_of_week, hour_ist;

-- 3. Before vs. after AI intervention density reduction (safe division and null-guarded aggregation)
SELECT
  station_id,
  COUNT(*) AS total_interventions,
  ROUND(COALESCE(AVG(density_before), 0), 2) AS avg_density_before,
  ROUND(COALESCE(AVG(density_after), 0), 2) AS avg_density_after,
  ROUND(COALESCE(AVG(density_before - density_after), 0), 2) AS avg_density_reduction,
  ROUND(
    COALESCE(
      SAFE_DIVIDE(AVG(density_before - density_after), NULLIF(AVG(density_before), 0)),
      0
    ) * 100,
    1
  ) AS pct_density_reduction
FROM `metro_telemetry.ai_interventions`
WHERE operator_status IN ('approved', 'modified')
  AND density_before IS NOT NULL
  AND density_after IS NOT NULL
  AND density_before > 0
GROUP BY station_id
ORDER BY avg_density_reduction DESC;
