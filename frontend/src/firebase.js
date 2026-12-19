/**
 * =============================================================================
 * BillBuddy AI — Client-Side Firebase Auth & Firestore Setup Module
 * =============================================================================
 * Feature Overview:
 *   Initializes the client-side Firebase JS SDK for Google Sign-In
 *   (Firebase Authentication) and Firestore (prepared for Step 2 passport
 *   persistence; Step 1 never writes to Firestore). Also exposes a helper to
 *   retrieve fresh Firebase ID tokens for authenticating `/api/extract` calls.
 *
 * Use Cases:
 *   1. Google Sign-In: Authenticates owners using `signInWithPopup` with
 *      `GoogleAuthProvider`, working cleanly inside browser frames and mobile
 *      browsers.
 *   2. Backend API Auth: Supplies `Authorization: Bearer <idToken>` on every
 *      `/api/*` call so the FastAPI backend can cryptographically verify users.
 *   3. Flexible Environment Config: Reads `VITE_FIREBASE_*` environment
 *      variables for standalone / Cloud Run builds and automatically falls back
 *      to the provisioned `firebase-applet-config.json` in AI Studio workspaces.
 *   4. Firestore Readiness & Error Wrapper: Initializes Firestore with the
 *      configured `firestoreDatabaseId`, validates server connectivity on boot,
 *      and exports structured Firestore error helpers for upcoming steps.
 * =============================================================================
 */

import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import { logClientCall, logClientError } from './logger.js';

const optionalAppletConfigs = import.meta.glob('../../firebase-applet-config.json', {
  eager: true,
});
const appletFirebaseConfig =
  Object.values(optionalAppletConfigs)[0]?.default ??
  Object.values(optionalAppletConfigs)[0] ??
  {};

/**
 * Resolve Firebase web SDK configuration from VITE_FIREBASE_* environment
 * variables first, falling back to the provisioned firebase-applet-config.json.
 *
 * @returns {{ config: Record<string, string>, firestoreDatabaseId: string }}
 */
function resolveFirebaseConfig() {
  const envApiKey = import.meta.env?.VITE_FIREBASE_API_KEY;
  if (envApiKey) {
    return {
      config: {
        apiKey: envApiKey,
        authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
        projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
        appId: import.meta.env.VITE_FIREBASE_APP_ID,
      },
      firestoreDatabaseId: import.meta.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID || '(default)',
    };
  }

  return {
    config: {
      apiKey: appletFirebaseConfig.apiKey || '',
      authDomain: appletFirebaseConfig.authDomain || '',
      projectId: appletFirebaseConfig.projectId || '',
      appId: appletFirebaseConfig.appId || '',
      messagingSenderId: appletFirebaseConfig.messagingSenderId || '',
      storageBucket: appletFirebaseConfig.storageBucket || '',
    },
    firestoreDatabaseId: appletFirebaseConfig.firestoreDatabaseId || '(default)',
  };
}

const { config: firebaseConfig, firestoreDatabaseId } = resolveFirebaseConfig();

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app, firestoreDatabaseId);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

/**
 * Run a lightweight startup read against Firestore to detect offline or
 * misconfigured database settings early without writing any documents.
 *
 * @returns {Promise<void>}
 */
async function testConnection() {
  logClientCall('testConnection', { firestoreDatabaseId });
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      logClientError('testConnection', new Error('Firestore client is offline. Check Firebase configuration.'));
    }
  }
}

testConnection();

/**
 * Operation types for structured Firestore error reporting (used in Step 2+).
 */
export const OperationType = Object.freeze({
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
});

/**
 * Wrap Firestore permission or transport errors into a structured JSON error
 * payload containing auth context, operation type, and path.
 *
 * @param {unknown} error - Original Firebase error.
 * @param {string} operationType - OperationType value.
 * @param {string | null} path - Firestore document or collection path.
 * @throws {Error} Always throws with JSON-stringified FirestoreErrorInfo.
 */
export function handleFirestoreError(error, operationType, path) {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

/**
 * Sign the user in with Google via Firebase Auth popup flow.
 *
 * @returns {Promise<import('firebase/auth').User>} Signed-in Firebase user.
 */
export async function signInWithGoogle() {
  logClientCall('signInWithGoogle');
  try {
    const credential = await signInWithPopup(auth, googleProvider);
    logClientCall('signInWithGoogle.success', { uid: credential.user.uid });
    return credential.user;
  } catch (error) {
    const code = error?.code || '';
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      logClientCall('signInWithGoogle.cancelled', { code });
      return null;
    }
    logClientError('signInWithGoogle', error);
    if (code === 'auth/popup-blocked') {
      throw new Error('Popup blocked by browser. Allow popups for this site and retry.');
    }
    throw new Error('Could not sign in with Google. Please try again.');
  }
}

/**
 * Sign the current user out of Firebase Authentication.
 *
 * @returns {Promise<void>}
 */
export async function signOutUser() {
  logClientCall('signOutUser', { uid: auth.currentUser?.uid ?? null });
  try {
    await signOut(auth);
  } catch (error) {
    logClientError('signOutUser', error);
    throw new Error('Could not sign out cleanly. Please refresh and try again.');
  }
}

/**
 * Retrieve a fresh Firebase ID token for the currently authenticated user.
 *
 * @param {boolean} [forceRefresh=false] - Force token refresh if needed.
 * @returns {Promise<string>} Signed Firebase JWT ID token.
 */
export async function getFirebaseIdToken(forceRefresh = false) {
  logClientCall('getFirebaseIdToken', {
    hasUser: Boolean(auth.currentUser),
    forceRefresh,
  });
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Please sign in with Google before extracting document details.');
  }
  try {
    return await currentUser.getIdToken(forceRefresh);
  } catch (error) {
    logClientError('getFirebaseIdToken', error);
    throw new Error('Your sign-in session expired. Please sign in with Google again.');
  }
}

/**
 * Subscribe to Firebase Authentication state changes.
 *
 * @param {(user: import('firebase/auth').User | null) => void} callback - Listener invoked on auth updates.
 * @returns {() => void} Unsubscribe callback.
 */
export function subscribeToAuth(callback) {
  logClientCall('subscribeToAuth');
  return onAuthStateChanged(auth, callback);
}
