import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { authGoogleHandoff, googleAuthStartUrl, type AuthUser } from './authApi';
import { getKycForm, getUserName, setKycForm, setUserName } from './storage';

WebBrowser.maybeCompleteAuthSession();

export type GoogleSignInSession = {
  token: string;
  refreshToken?: string;
  user?: AuthUser;
  created: boolean;
  displayName: string;
};

function queryValue(value: unknown): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value) && typeof value[0] === 'string') return value[0];
  return '';
}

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
 * Abre Google con el mismo flujo que BizneAI (el servidor tiene el cliente OAuth) y
 * devuelve la sesión de DameCodigo. Crear la cuenta no completa el KYC.
 */
export async function beginGoogleSignIn(): Promise<
  { ok: true; session: GoogleSignInSession } | { ok: false; cancelled?: boolean; error: string }
> {
  const redirect = Linking.createURL('google-sign-in');
  const session = await WebBrowser.openAuthSessionAsync(googleAuthStartUrl(redirect), redirect);
  if (session.type !== 'success' || !('url' in session) || !session.url) {
    return { ok: false, cancelled: true, error: '' };
  }

  const parsed = Linking.parse(session.url);
  const errorCode = queryValue(parsed.queryParams?.error);
  if (errorCode === 'not_configured') {
    return { ok: false, error: 'El inicio con Google no está configurado en el servidor.' };
  }
  if (errorCode === 'access_denied') {
    return { ok: false, cancelled: true, error: '' };
  }
  if (errorCode) {
    return { ok: false, error: 'No se pudo iniciar sesión con Google.' };
  }

  const code = queryValue(parsed.queryParams?.code);
  if (!code) return { ok: false, error: 'No se pudo iniciar sesión con Google.' };

  const exchanged = await authGoogleHandoff(code);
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
      created: exchanged.created === true,
      displayName,
    },
  };
}
