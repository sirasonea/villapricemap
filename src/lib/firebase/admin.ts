import "server-only";
import { cert, getApp, getApps, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { requireEnv } from "@/lib/env";

// Pages and API routes are bundled separately, so each gets its own copy of this module, while
// firebase-admin is shared. Keep the instance on globalThis: settings() may run only once.
const shared = globalThis as typeof globalThis & { __vmFirestore?: Firestore };

function adminApp(): App {
  if (getApps().length) return getApp();
  return initializeApp({
    credential: cert({
      projectId: requireEnv("FIREBASE_ADMIN_PROJECT_ID"),
      clientEmail: requireEnv("FIREBASE_ADMIN_CLIENT_EMAIL"),
      // Env vars store the key on one line with literal "\n"; turn them back into newlines.
      privateKey: requireEnv("FIREBASE_ADMIN_PRIVATE_KEY").replace(/\\n/g, "\n"),
    }),
  });
}

/** Firestore through the Admin SDK (bypasses security rules — server only). */
export function adminDb(): Firestore {
  if (!shared.__vmFirestore) {
    const db = getFirestore(adminApp());
    db.settings({ ignoreUndefinedProperties: true });
    shared.__vmFirestore = db;
  }
  return shared.__vmFirestore;
}
