import {
  GoogleSignin,
  isErrorWithCode,
  statusCodes,
} from '@react-native-google-signin/google-signin';
import { firebaseIdTokenFromGoogle, isGoogleSignInConfigured } from '../lib/firebase';
import { authLoginWithFirebase, type AuthUser } from './authApi';
import { getKycForm, getUserName, setKycForm, setUserName } from './storage';

let googleConfigured = false;

function ensureGoogleConfigured(): void {
  if (googleConfigured) return;
  GoogleSignin.configure({
    webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
  });
  googleConfigured = true;
}

export type GoogleSignInSession = {
  token: string;
  refreshToken?: string;
  user?: AuthUser;
  created: boolean;
  displayName: string;
};

/** Nombre visible. Si Google solo dio un nombre, el apellido repetido no se muestra. */
export function displayNameFromAuthUser(user?: AuthUser | null): string {
  const first = typeof user?.firstName === 'string' ? user.firstName.trim() : '';
  const last = typeof user?.lastName === 'string' ? user.lastName.trim() : '';
  if (first && last && last.toLowerCase() !== first.toLowerCase()) return `${first} ${last}`;
  if (first) return first;
  return typeof user?.displayName === 'string' ? user.displayName.trim() : '';
}

/**
 * Deja el nombre y el correo en el borrador local del KYC. No marca el KYC como completo:
 * el alta con Google ocurre antes.
 */
export async function rememberGoogleProfileLocally(user?: AuthUser | null): Promise<string> {
  const displayName = displayNameFromAuthUser(user);
  const email = typeof user?.email === 'string' ? user.email.trim() : '';
  if (displayName) {
    const current = await getUserName();
    if (!current?.trim()) await setUserName(displayName);
  }
  const form = await getKycForm();
  const next = { ...form };
  let changed = false;
  if (displayName && !(next.fullName ?? '').trim()) {
    next.fullName = displayName;
    changed = true;
  }
  if (email && !(next.email ?? '').trim()) {
    next.email = email;
    changed = true;
  }
  if (changed) await setKycForm(next);
  return displayName;
}

/**
 * Google entra por el selector nativo (Play Services) y Firebase (proyecto link4deal-eadc7).
 * No abre Chrome ni usa un esquema de URI personalizado. El id token de Google se cambia
 * por uno de Firebase y el servidor lo verifica en POST /api/auth/firebase.
 * Crear la cuenta no completa el KYC.
 */
export async function beginGoogleSignIn(): Promise<
  { ok: true; session: GoogleSignInSession } | { ok: false; cancelled?: boolean; error: string }
> {
  if (!isGoogleSignInConfigured()) {
    return { ok: false, error: 'El inicio con Google no está configurado en la app.' };
  }
  ensureGoogleConfigured();

  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  } catch {
    return { ok: false, error: 'Google Play Services no está disponible en este dispositivo.' };
  }

  let googleIdToken = '';
  try {
    const result = await GoogleSignin.signIn();
    if (result.type !== 'success') {
      return { ok: false, cancelled: true, error: '' };
    }
    googleIdToken = result.data.idToken ?? '';
  } catch (err) {
    if (isErrorWithCode(err) && err.code === statusCodes.SIGN_IN_CANCELLED) {
      return { ok: false, cancelled: true, error: '' };
    }
    const message = err instanceof Error ? err.message : '';
    return { ok: false, error: message || 'No se pudo iniciar sesión con Google.' };
  }
  if (!googleIdToken) return { ok: false, error: 'No se pudo iniciar sesión con Google.' };

  let firebaseToken = '';
  try {
    firebaseToken = await firebaseIdTokenFromGoogle(googleIdToken);
  } catch {
    return { ok: false, error: 'Firebase no aceptó la cuenta de Google.' };
  }

  const exchanged = await authLoginWithFirebase(firebaseToken);
  if (!exchanged.ok || !exchanged.token) {
    return { ok: false, error: exchanged.error || 'No se pudo iniciar sesión con Google.' };
  }
  const displayName = displayNameFromAuthUser(exchanged.user);
  return {
    ok: true,
    session: {
      token: exchanged.token,
      refreshToken: exchanged.refreshToken,
      user: exchanged.user,
      created: false,
      displayName,
    },
  };
}

/** Cierra la sesión de Google en el teléfono. No falla si no había ninguna. */
export async function signOutGoogleOnDevice(): Promise<void> {
  try {
    ensureGoogleConfigured();
    await GoogleSignin.signOut();
  } catch {
    // Sin sesión de Google en este dispositivo.
  }
}
