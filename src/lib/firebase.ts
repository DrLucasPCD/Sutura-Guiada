import { getApp, getApps, initializeApp } from "firebase/app";
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  type DocumentData,
} from "firebase/firestore";
import type { CalibrationProfile } from "./motionAnalysis";
import type { SutureTechniqueId } from "./sutureTechniques";

const firebaseConfig = {
  apiKey: "AIzaSyDw5cXpjLmb8lgvjrPM_H3IIUU5Sr33aoU",
  authDomain: "sutura-guiada.firebaseapp.com",
  projectId: "sutura-guiada",
  storageBucket: "sutura-guiada.firebasestorage.app",
  messagingSenderId: "340086592382",
  appId: "1:340086592382:web:9ff715981f843fc2a1192f",
  measurementId: "G-SLCKYCTC6C",
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
auth.useDeviceLanguage();

export type AuthUser = User;

export type SessionSummary = {
  calibrationId?: string;
  measurementVersion?: number;
  overlap?: number;
  completionTrackingVersion?: number;
  id?: string;
  techniqueId: SutureTechniqueId;
  durationSeconds: number;
  averageSteadiness: number | null;
  handVisibility: number | null;
  averageSpeed: number | null;
  feedbackCount: number;
  trajectorySource: "needle" | "hand";
  detectionConfidence: number | null;
  completedPointCount?: number;
  confirmedPointTimesSeconds?: number[];
  completedPassageCount?: number;
  confirmedPassageTimesSeconds?: number[];
  createdAt?: string;
};

export function observeAuth(
  callback: (user: AuthUser | null) => void,
): () => void {
  return onAuthStateChanged(auth, callback);
}

export async function signInWithGoogle(): Promise<AuthUser> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  const result = await signInWithPopup(auth, provider);
  return result.user;
}

export async function signOutGoogle(): Promise<void> {
  await signOut(auth);
}

export async function saveMovementProfile(
  userId: string,
  profile: CalibrationProfile,
): Promise<void> {
  await setDoc(
    doc(db, "users", userId, "private", "movementProfile"),
    {
      ...profile,
      updatedAt: serverTimestamp(),
      schemaVersion: 1,
    },
    { merge: true },
  );
}

export async function loadMovementProfile(
  userId: string,
): Promise<CalibrationProfile | null> {
  const snapshot = await getDoc(
    doc(db, "users", userId, "private", "movementProfile"),
  );
  if (!snapshot.exists()) return null;
  const data = snapshot.data();
  if (
    typeof data.createdAt !== "string" ||
    typeof data.medianSpeed !== "number" ||
    typeof data.comfortableSpeed !== "number"
  ) {
    return null;
  }
  return {
    createdAt: data.createdAt,
    ...(data.trackingMethod === "grip-v1" ? { trackingMethod: "grip-v1" as const } : {}),
    dominantHand: data.dominantHand === "Left" ? "Left" : "Right",
    medianSpeed: data.medianSpeed,
    comfortableSpeed: data.comfortableSpeed,
    sampleCount: Number(data.sampleCount) || 0,
    speedVariability: Number(data.speedVariability) || 0,
    pauseRatio: Number(data.pauseRatio) || 0,
    movementAmplitude: Number(data.movementAmplitude) || 0,
  };
}

export async function saveSessionSummary(
  userId: string,
  summary: SessionSummary,
): Promise<void> {
  await addDoc(collection(db, "users", userId, "sessions"), {
    ...summary,
    createdAt: serverTimestamp(),
    schemaVersion: 1,
  });
}

function mapSession(id: string, data: DocumentData): SessionSummary | null {
  if (
    typeof data.techniqueId !== "string" ||
    typeof data.durationSeconds !== "number"
  ) {
    return null;
  }
  return {
    id,
    ...(typeof data.calibrationId === "string" ? { calibrationId: data.calibrationId } : {}),
    ...(typeof data.measurementVersion === "number" ? { measurementVersion: data.measurementVersion } : {}),
    ...(typeof data.completionTrackingVersion === "number"
      ? { completionTrackingVersion: data.completionTrackingVersion }
      : {}),
    techniqueId: data.techniqueId as SutureTechniqueId,
    durationSeconds: data.durationSeconds,
    ...(typeof data.overlap === "number" ? { overlap: data.overlap } : {}),
    averageSteadiness:
      typeof data.averageSteadiness === "number" ? data.averageSteadiness : null,
    handVisibility:
      typeof data.handVisibility === "number" ? data.handVisibility : null,
    averageSpeed: typeof data.averageSpeed === "number" ? data.averageSpeed : null,
    feedbackCount: Number(data.feedbackCount) || 0,
    trajectorySource: data.trajectorySource === "needle" ? "needle" : "hand",
    detectionConfidence:
      typeof data.detectionConfidence === "number"
        ? data.detectionConfidence
        : null,
    ...(typeof data.completedPointCount === "number"
      ? { completedPointCount: Math.max(0, Math.floor(data.completedPointCount)) }
      : {}),
    ...(Array.isArray(data.confirmedPointTimesSeconds)
      ? {
          confirmedPointTimesSeconds: data.confirmedPointTimesSeconds.filter(
            (value: unknown): value is number =>
              typeof value === "number" && Number.isFinite(value) && value >= 0,
          ),
        }
      : {}),
    ...(typeof data.completedPassageCount === "number"
      ? { completedPassageCount: Math.max(0, Math.floor(data.completedPassageCount)) }
      : {}),
    ...(Array.isArray(data.confirmedPassageTimesSeconds)
      ? {
          confirmedPassageTimesSeconds: data.confirmedPassageTimesSeconds.filter(
            (value: unknown): value is number =>
              typeof value === "number" && Number.isFinite(value) && value >= 0,
          ),
        }
      : {}),
    createdAt: data.createdAt?.toDate?.().toISOString?.(),
  };
}

export async function loadSessionHistory(
  userId: string,
  maximum = 30,
  afterId?: string,
): Promise<SessionSummary[]> {
  const cursor = afterId ? await getDoc(doc(db, "users", userId, "sessions", afterId)) : null;
  const sessionsQuery = query(
    collection(db, "users", userId, "sessions"),
    orderBy("createdAt", "desc"),
    ...(cursor?.exists() ? [startAfter(cursor)] : []),
    limit(maximum),
  );
  const snapshot = await getDocs(sessionsQuery);
  return snapshot.docs
    .map((item) => mapSession(item.id, item.data()))
    .filter((item): item is SessionSummary => item !== null);
}
