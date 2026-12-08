"use client";

import { getClientEnvStatus } from "@/lib/env";
import { setExternalStatus } from "@/lib/store";
import type { AlertItem, StationState } from "@/types/metro";
import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { getAuth, signInWithEmailAndPassword, signOut, type Auth } from "firebase/auth";
import {
  collection,
  doc,
  getFirestore,
  onSnapshot,
  setDoc,
  type Firestore,
} from "firebase/firestore";

let cached: { app: FirebaseApp; auth: Auth; db: Firestore } | null = null;

export function getFirebaseServices() {
  const { firebaseConfigured } = getClientEnvStatus();
  if (!firebaseConfigured || typeof window === "undefined") return null;
  if (cached) return cached;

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
  cached = { app, auth, db };
  return cached;
}

export async function loginOperator(
  email: string,
  password: string
): Promise<{ email: string; name: string; mode: "firebase" | "demo" }> {
  const services = getFirebaseServices();
  if (services) {
    const cred = await signInWithEmailAndPassword(services.auth, email, password);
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
  const services = getFirebaseServices();
  if (services) {
    await signOut(services.auth);
  }
}

export function attachFirestoreListeners(): () => void {
  const services = getFirebaseServices();
  if (!services) {
    setExternalStatus({ firebaseConnected: false, listenerActive: true });
    return () => {};
  }

  const unsubStations = onSnapshot(
    collection(services.db, "stations"),
    () => {
      setExternalStatus({ firebaseConnected: true, listenerActive: true });
    },
    () => {
      setExternalStatus({ firebaseConnected: false });
    }
  );

  const unsubAlerts = onSnapshot(
    collection(services.db, "alerts"),
    () => {
      setExternalStatus({ firebaseConnected: true, listenerActive: true });
    },
    () => {
      setExternalStatus({ firebaseConnected: false });
    }
  );

  return () => {
    unsubStations();
    unsubAlerts();
  };
}

export async function syncStationToFirestore(station: StationState) {
  const services = getFirebaseServices();
  if (!services) return;
  try {
    await setDoc(doc(services.db, "stations", station.stationId), station);
  } catch {}
}

export async function syncAlertToFirestore(alert: AlertItem) {
  const services = getFirebaseServices();
  if (!services) return;
  try {
    await setDoc(doc(services.db, "alerts", alert.id), alert);
  } catch {}
}
