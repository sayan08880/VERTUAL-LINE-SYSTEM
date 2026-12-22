/**
 * Firebase Admin / Firestore initialization.
 * Credentials: FIREBASE_CREDENTIALS_JSON (preferred) or serviceAccountKey.json file.
 */

import { readFileSync, existsSync } from "fs";
import { resolve } from "path";
import admin from "firebase-admin";
import { logger } from "../utils/logger.js";

let db = null;

export function getDb() {
  if (db) return db;

  if (admin.apps.length) {
    db = admin.firestore();
    return db;
  }

  let credential;

  const jsonEnv = process.env.FIREBASE_CREDENTIALS_JSON;
  if (jsonEnv && jsonEnv.trim()) {
    try {
      const parsed = JSON.parse(jsonEnv);
      credential = admin.credential.cert(parsed);
    } catch (err) {
      throw new Error(
        "FIREBASE_CREDENTIALS_JSON is not valid JSON. " +
          "Paste the entire contents of serviceAccountKey.json as one line."
      );
    }
  } else {
    const path =
      process.env.FIREBASE_CRED_PATH ||
      resolve(process.cwd(), "serviceAccountKey.json");
    if (!existsSync(path)) {
      throw new Error(
        "Firebase credentials not found.\n\n" +
          "Do ONE of the following:\n" +
          "  1. Put serviceAccountKey.json in the project root, OR\n" +
          "  2. Set FIREBASE_CREDENTIALS_JSON to the full JSON content, OR\n" +
          "  3. Set FIREBASE_CRED_PATH to the file path.\n\n" +
          `Looked for: ${path}`
      );
    }
    const content = readFileSync(path, "utf8");
    credential = admin.credential.cert(JSON.parse(content));
  }

  admin.initializeApp({ credential });
  db = admin.firestore();
  logger.info("Firebase Admin initialized");
  return db;
}

export const APPOINTMENTS_COLLECTION = "appointments";

/** Re-export FieldValue for server timestamps etc. */
export const FieldValue = admin.firestore.FieldValue;
