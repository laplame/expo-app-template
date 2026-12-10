import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithCredential,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  updateProfile,
  type Auth,
} from 'firebase/auth';

const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
};

/** Mismo proyecto Firebase que el sitio web link4deal (ver sites/link4deal/src/lib/firebase.ts). */
export function isFirebaseAuthConfigured(): boolean {
  return Boolean(
    firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId && firebaseConfig.appId
  );
}

export function isGoogleSignInConfigured(): boolean {
  return Boolean(isFirebaseAuthConfigured() && process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID);
}

let app: FirebaseApp | null = null;
let auth: Auth | null = null;

function firebaseAuth(): Auth {
  if (!auth) {
    if (!app) app = initializeApp(firebaseConfig);
    auth = getAuth(app);
  }
  return auth;
}

/** Intercambia el idToken de Google (expo-auth-session) por un ID token de Firebase. */
export async function firebaseIdTokenFromGoogle(googleIdToken: string): Promise<string> {
  const credential = GoogleAuthProvider.credential(googleIdToken);
  const signedIn = await signInWithCredential(firebaseAuth(), credential);
  return signedIn.user.getIdToken();
}

/** Crea la cuenta de Firebase (alta nueva por email) y devuelve su ID token. */
export async function signUpWithEmailIdToken(
  email: string,
  password: string,
  displayName?: string
): Promise<string> {
  const credential = await createUserWithEmailAndPassword(firebaseAuth(), email, password);
  if (displayName) await updateProfile(credential.user, { displayName });
  return credential.user.getIdToken();
}

/** Inicio de sesión por email+password ya existente en Firebase. */
export async function signInWithEmailIdToken(email: string, password: string): Promise<string> {
  const credential = await signInWithEmailAndPassword(firebaseAuth(), email, password);
  return credential.user.getIdToken();
}
