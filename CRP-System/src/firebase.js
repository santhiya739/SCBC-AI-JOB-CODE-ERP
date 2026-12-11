import { initializeApp, getApps, getApp } from "firebase/app";
import {
  initializeFirestore,
  getFirestore,
  setLogLevel
} from "firebase/firestore";
import { getStorage } from "firebase/storage";
import { isFirebaseConfigured } from "./utils/firestoreSync";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FB_API_KEY,
  authDomain: import.meta.env.VITE_FB_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FB_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FB_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FB_SENDER_ID,
  appId: import.meta.env.VITE_FB_APP_ID,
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

  // TEMPORARY: remove after debugging
  setLogLevel("debug");

  storage = getStorage(app);
}

export { db, storage };