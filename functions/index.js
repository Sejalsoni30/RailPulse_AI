import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";

initializeApp();
const db = getFirestore();

export const onStationTelemetryWrite = onDocumentWritten(
  "latest_state/{stationId}",
  async (event) => {
    const after = event.data?.after?.data();
    if (!after) return;

    if (after.status === "Critical" || after.status === "Crowded") {
      await db.collection("alerts").doc(`auto-${after.stationId}-${after.timestamp}`).set({
        id: `auto-${after.stationId}-${after.timestamp}`,
        stationId: after.stationId,
        stationName: after.name,
        severity: after.status === "Critical" ? "Critical" : "Warning",
        title: `${after.status} Density at ${after.name}`,
        message: `${after.headcount} passengers (${after.density} p/m2)`,
        recommendedAction: after.platforms?.[0]?.recommendedAction || "Throttle entry gates",
        status: "pending",
        timestamp: after.timestamp || Date.now(),
      });
    }
  }
);

export const expireOldReadings = onSchedule("every 60 minutes", async () => {
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  const snap = await db
    .collection("raw_readings")
    .where("timestamp", "<", cutoff)
    .limit(450)
    .get();
  if (snap.empty) return;

  const batch = db.batch();
  snap.docs.forEach((doc) => batch.delete(doc.ref));
  await batch.commit();
});

export const aggregateTelemetryRollups = onSchedule("every 5 minutes", async () => {
  const now = Date.now();
  const minuteBucket = Math.floor(now / 60000) * 60000;
  const hourBucket = Math.floor(now / 3600000) * 3600000;
  const snap = await db.collection("latest_state").limit(12).get();
  if (snap.empty) return;

  const batch = db.batch();
  snap.docs.forEach((d) => {
    const st = d.data();
    batch.set(
      db.collection("telemetry_rollups_1m").doc(`${st.stationId}_${minuteBucket}`),
      {
        stationId: st.stationId,
        bucketTs: minuteBucket,
        density: st.density,
        headcount: st.headcount,
        riskScore: st.riskScore,
      },
      { merge: true }
    );
    batch.set(
      db.collection("telemetry_rollups_1h").doc(`${st.stationId}_${hourBucket}`),
      {
        stationId: st.stationId,
        bucketTs: hourBucket,
        density: st.density,
        headcount: st.headcount,
        riskScore: st.riskScore,
      },
      { merge: true }
    );
  });
  await batch.commit();
});
