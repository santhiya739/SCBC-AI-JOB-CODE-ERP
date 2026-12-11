import { initializeApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import {
  getAuth,
  signInAnonymously,
} from 'firebase/auth';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyBmB4QZTDE9Wv49FqQcntIK0oE3Si8libo',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'lpr-system-4f803.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'lpr-system-4f803',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'lpr-system-4f803.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '466469146926',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:466469146926:web:186881e8022810f346eabf',
};

export const isFirebaseConfigured =
  Boolean(firebaseConfig.apiKey) &&
  !firebaseConfig.apiKey.startsWith('YOUR_') &&
  !firebaseConfig.projectId.startsWith('your-');

export const isStorageEnabled =
  import.meta.env.VITE_ENABLE_FIREBASE_STORAGE === 'true';

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);

let anonymousSignInPromise = null;

export async function ensureAnonymousAuth() {
  if (typeof auth.authStateReady === 'function') {
    await auth.authStateReady();
  }

  if (auth.currentUser) {
    return auth.currentUser;
  }

  if (!anonymousSignInPromise) {
    anonymousSignInPromise = signInAnonymously(auth)
      .then((result) => result.user)
      .catch((error) => {
        anonymousSignInPromise = null;
        throw error;
      });
  }

  return anonymousSignInPromise;
}

export default app;