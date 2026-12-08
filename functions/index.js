import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { onDocumentWritten } from "firebase-functions/v2/firestore";

initializeApp();
const db = getFirestore();

export const onStationTelemetryWrite = onDocumentWritten(
  "stations/{stationId}",
  async (event) => {
    const after = event.data?.after?.data();
    if (!after) return;

    if (after.status === "Critical" || after.status === "Crowded") {
      await db.collection("alerts").add({
        stationId: after.stationId,
        stationName: after.name,
        severity: after.status === "Critical" ? "Critical" : "Warning",
        title: `${after.status} Density at ${after.name}`,
        message: `${after.headcount} passengers (${after.density} p/m2)`,
        status: "pending",
        timestamp: Date.now(),
      });
    }
  }
);
