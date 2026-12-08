"use client";

import { getClientEnvStatus } from "@/lib/env";
import type { AlertItem, StationState } from "@/types/metro";

interface FirebaseServices {
  app: unknown;
  auth: unknown;
  db: unknown;
}

let cachedServices: FirebaseServices | null = null;
let loadingPromise: Promise<FirebaseServices | null> | null = null;

export async function getFirebaseServices(): Promise<FirebaseServices | null> {
  const { firebaseConfigured } = getClientEnvStatus();
  if (!firebaseConfigured || typeof window === "undefined") return null;
  if (cachedServices) return cachedServices;
  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    const [{ getApp, getApps, initializeApp }, { getAuth }, { getFirestore }] =
      await Promise.all([
        import("firebase/app"),
        import("firebase/auth"),
        import("firebase/firestore"),
      ]);

    const config = {
      apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
      authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
      projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
      storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
      messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
      appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
    };

    const app = getApps().length > 0 ? getApp() : initializeApp(config);
    const auth = getAuth(app);
    const db = getFirestore(app);
    cachedServices = { app, auth, db };
    return cachedServices;
  })();

  return loadingPromise;
}

export async function loginOperator(
  email: string,
  password: string
): Promise<{ email: string; name: string; mode: "firebase" | "demo" }> {
  const services = await getFirebaseServices();
  if (services) {
    const { signInWithEmailAndPassword } = await import("firebase/auth");
    const cred = await signInWithEmailAndPassword(
      services.auth as Parameters<typeof signInWithEmailAndPassword>[0],
      email,
      password
    );
    return {
      email: cred.user.email ?? email,
      name: cred.user.displayName ?? "Metro Operator",
      mode: "firebase",
    };
  }
  return {
    email: email || "operator@delhimetro.demo",
    name: "Demo Control Operator",
    mode: "demo",
  };
}

export async function logoutOperator() {
  const services = await getFirebaseServices();
  if (services) {
    const { signOut } = await import("firebase/auth");
    await signOut(services.auth as Parameters<typeof signOut>[0]);
  }
}

export interface ListenerHandlers {
  onStatusChange: (status: { firebaseConnected: boolean; listenerActive: boolean }) => void;
  onStationsSnapshot?: (stations: StationState[]) => void;
  onAlertsSnapshot?: (alerts: AlertItem[]) => void;
}

export function subscribeDashboardRealtime(
  handlers: ListenerHandlers,
  options: { stationId?: string; includeAlerts?: boolean } = {}
): () => void {
  const { firebaseConfigured } = getClientEnvStatus();
  if (!firebaseConfigured || typeof window === "undefined") {
    handlers.onStatusChange({ firebaseConnected: false, listenerActive: true });
    return () => {};
  }

  let disposed = false;
  let backoffMs = 1000;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  const activeUnsubs: (() => void)[] = [];

  const cleanupSubs = () => {
    while (activeUnsubs.length > 0) {
      const fn = activeUnsubs.pop();
      fn?.();
    }
  };

  const connect = async () => {
    if (disposed) return;
    cleanupSubs();
    const services = await getFirebaseServices();
    if (!services || disposed) return;

    const { collection, doc, limit, onSnapshot, orderBy, query } = await import(
      "firebase/firestore"
    );
    const db = services.db as Parameters<typeof collection>[0];

    const scheduleRetry = () => {
      if (disposed) return;
      handlers.onStatusChange({ firebaseConnected: false, listenerActive: false });
      const delay = backoffMs;
      backoffMs = Math.min(30000, backoffMs * 2);
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = setTimeout(() => {
        void connect();
      }, delay);
    };

    if (options.stationId) {
      const ref = doc(db, "latest_state", options.stationId);
      activeUnsubs.push(
        onSnapshot(
          ref,
          (snap) => {
            backoffMs = 1000;
            handlers.onStatusChange({ firebaseConnected: true, listenerActive: true });
            if (snap.exists() && handlers.onStationsSnapshot) {
              handlers.onStationsSnapshot([snap.data() as StationState]);
            }
          },
          scheduleRetry
        )
      );
    } else {
      const qStations = query(collection(db, "latest_state"), limit(12));
      activeUnsubs.push(
        onSnapshot(
          qStations,
          (snap) => {
            backoffMs = 1000;
            handlers.onStatusChange({ firebaseConnected: true, listenerActive: true });
            if (handlers.onStationsSnapshot && !snap.empty) {
              handlers.onStationsSnapshot(snap.docs.map((d) => d.data() as StationState));
            }
          },
          scheduleRetry
        )
      );
    }

    if (options.includeAlerts) {
      const qAlerts = query(
        collection(db, "alerts"),
        orderBy("timestamp", "desc"),
        limit(100)
      );
      activeUnsubs.push(
        onSnapshot(
          qAlerts,
          (snap) => {
            backoffMs = 1000;
            handlers.onStatusChange({ firebaseConnected: true, listenerActive: true });
            if (handlers.onAlertsSnapshot && !snap.empty) {
              handlers.onAlertsSnapshot(snap.docs.map((d) => d.data() as AlertItem));
            }
          },
          scheduleRetry
        )
      );
    }
  };

  void connect();

  const onOnline = () => {
    backoffMs = 1000;
    void connect();
  };
  const onOffline = () => {
    handlers.onStatusChange({ firebaseConnected: false, listenerActive: false });
  };

  window.addEventListener("online", onOnline);
  window.addEventListener("offline", onOffline);

  return () => {
    disposed = true;
    if (retryTimer) clearTimeout(retryTimer);
    cleanupSubs();
    window.removeEventListener("online", onOnline);
    window.removeEventListener("offline", onOffline);
  };
}

export async function batchWriteTelemetryTick(
  stations: StationState[],
  newAlerts: AlertItem[] = []
) {
  const services = await getFirebaseServices();
  if (!services) return;
  try {
    const { doc, writeBatch } = await import("firebase/firestore");
    const db = services.db as Parameters<typeof writeBatch>[0];
    const batch = writeBatch(db);

    for (const station of stations) {
      batch.set(doc(db, "latest_state", station.stationId), station);
      batch.set(
        doc(db, "raw_readings", `${station.stationId}_${station.timestamp}`),
        {
          stationId: station.stationId,
          headcount: station.headcount,
          density: station.density,
          status: station.status,
          riskScore: station.riskScore,
          timestamp: station.timestamp,
          expiresAt: station.timestamp + 24 * 60 * 60 * 1000,
        }
      );
    }

    for (const alert of newAlerts) {
      batch.set(doc(db, "alerts", alert.id), alert);
    }

    await batch.commit();
  } catch {}
}
