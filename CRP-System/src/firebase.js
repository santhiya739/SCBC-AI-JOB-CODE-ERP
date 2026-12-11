import { initializeApp, getApps, getApp } from "firebase/app";
import {
  initializeFirestore,
  getFirestore
} from "firebase/firestore";
import { getStorage } from "firebase/storage";
import { isFirebaseConfigured } from "./utils/firestoreSync";

const clean = (value) =>
  String(value ?? "").trim().replace(/^["']+|["']+$/g, "");

const firebaseConfig = {
  apiKey: clean(import.meta.env.VITE_FB_API_KEY),
  authDomain: clean(import.meta.env.VITE_FB_AUTH_DOMAIN),
  projectId: clean(import.meta.env.VITE_FB_PROJECT_ID),
  storageBucket: clean(import.meta.env.VITE_FB_STORAGE_BUCKET),
  messagingSenderId: clean(import.meta.env.VITE_FB_SENDER_ID),
  appId: clean(import.meta.env.VITE_FB_APP_ID),
};

let app = null;
let db = null;
let storage = null;

if (isFirebaseConfigured()) {
  app = getApps().length
    ? getApp()
    : initializeApp(firebaseConfig);

  try {
    db = initializeFirestore(app, {
      experimentalAutoDetectLongPolling: true,
    });
  } catch (error) {
    if (error.code === "failed-precondition" ||
        error.code === "already-initialized") {
      db = getFirestore(app);
    } else {
      throw error;
    }
  }

  storage = getStorage(app);
}

export { db, storage };