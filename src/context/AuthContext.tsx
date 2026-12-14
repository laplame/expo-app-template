import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { AppState } from 'react-native';
import {
  authLogin,
  authLoginWithFirebase,
  authLogout,
  authMe,
  authRefresh,
  authRegisterFromKyc,
  type AuthUser,
} from '../services/authApi';
import {
  firebaseIdTokenFromGoogle,
  isFirebaseAuthConfigured,
  signInWithEmailIdToken,
  signUpWithEmailIdToken,
} from '../lib/firebase';
import {
  clearAuthTokens,
  getAuthAccessToken,
  getAuthRefreshToken,
  setAuthTokens,
  setUserId,
  isKycComplete,
  getKycForm,
} from '../services/storage';
import { beginGoogleSignIn, rememberGoogleProfileLocally } from '../services/googleSignInService';
import {
  persistWalletAfterGoogleSignup,
  resetGoogleAccountBalanceCache,
} from '../services/persistWalletAfterGoogleSignup';
import {
  devTokenForTestUser,
  findTestUserByLogin,
  isAuthDevModeEnabled,
  testUserToAuthUser,
} from '../config/authTestUsers';
import { pullAndMergeIdentityOnLogin } from '../services/identitySync';
import {
  resolveEffectiveRole,
  resolvePrimaryRole,
  type AppEffectiveRole,
  type AppPrimaryRole,
  userHasPermission,
  type AuthPermission,
} from '../types/authRoles';

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

type AuthContextValue = {
  status: AuthStatus;
  user: AuthUser | null;
  accessToken: string | null;
  effectiveRole: AppEffectiveRole;
  primaryRole: AppPrimaryRole;
  isDevSession: boolean;
  error: string | null;
  hasPermission: (permission: AuthPermission) => boolean;
  login: (login: string, password: string) => Promise<{
    ok: boolean;
    error?: string;
    effectiveRole?: AppEffectiveRole;
  }>;
  /** Intercambia un idToken de Google (expo-auth-session) por la sesión del backend, vía Firebase. */
  loginWithGoogleIdToken: (googleIdToken: string) => Promise<{
    ok: boolean;
    error?: string;
    effectiveRole?: AppEffectiveRole;
  }>;
  /**
   * Alta o inicio con el OAuth de Google que ya usa BizneAI. Crea la cuenta antes del KYC
   * (el KYC sigue siendo el paso siguiente). `created` es true solo en el alta nueva.
   */
  loginWithGoogle: () => Promise<{
    ok: boolean;
    cancelled?: boolean;
    error?: string;
    effectiveRole?: AppEffectiveRole;
    displayName?: string;
    created?: boolean;
  }>;
  /**
   * Alta real disparada por completar el KYC mínimo (unifica "dar de alta" con "pasar el
   * KYC"). Si ya hay sesión no hace nada. Un 409 (ALREADY_REGISTERED) es normal — ese
   * teléfono/email ya tiene cuenta en otro lado — y se resuelve como `ok: false` sin
   * lanzar, para que el caller lo trate como no-fatal (el onboarding local sigue igual).
   */
  registerFromKyc: (params: {
    firstName: string;
    lastName?: string;
    phone?: string;
    email?: string;
    dateOfBirth?: string;
  }) => Promise<{ ok: boolean; error?: string; code?: string }>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function isDevToken(token: string | null | undefined): boolean {
  return !!token?.startsWith('dev.');
}

async function restoreDevUser(token: string): Promise<AuthUser | null> {
  const parts = token.split('.');
  if (parts.length < 3 || parts[0] !== 'dev') return null;
  const userId = parts.slice(1, -1).join('.');
  const { AUTH_TEST_USERS, testUserToAuthUser: toUser } = await import('../config/authTestUsers');
  const match = AUTH_TEST_USERS.find((u) => u.id === userId);
  return match ? toUser(match) : null;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isDevSession, setIsDevSession] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const effectiveRole = useMemo(() => resolveEffectiveRole(user), [user]);
  const primaryRole = useMemo(() => resolvePrimaryRole(user), [user]);

  const hasPermission = useCallback(
    (permission: AuthPermission) => userHasPermission(user, permission),
    [user]
  );

  const applySession = useCallback(
    async (token: string | null, nextUser: AuthUser | null, dev: boolean) => {
      setAccessToken(token);
      setUser(nextUser);
      setIsDevSession(dev);
      setStatus(nextUser && token ? 'authenticated' : 'unauthenticated');
      if (nextUser?.id) await setUserId(String(nextUser.id));
    },
    []
  );

  const refreshSession = useCallback(async () => {
    setError(null);
    const token = await getAuthAccessToken();
    if (!token) {
      await applySession(null, null, false);
      return;
    }

    if (isDevToken(token)) {
      const devUser = await restoreDevUser(token);
      if (devUser) {
        await applySession(token, devUser, true);
        return;
      }
      await clearAuthTokens();
      await applySession(null, null, false);
      return;
    }

    const me = await authMe(token);
    if (me.ok && me.user) {
      if (me.user.googleLinked) await persistWalletAfterGoogleSignup();
      await applySession(token, me.user, false);
      return;
    }

    const refresh = await getAuthRefreshToken();
    if (refresh) {
      const refreshed = await authRefresh(refresh);
      if (refreshed.ok && refreshed.token) {
        await setAuthTokens(refreshed.token, refreshed.refreshToken ?? refresh);
        const me2 = refreshed.user ?? (await authMe(refreshed.token)).user;
        if (me2) {
          if (me2.googleLinked) await persistWalletAfterGoogleSignup();
          await applySession(refreshed.token, me2, false);
          return;
        }
      }
    }

    await clearAuthTokens();
    await applySession(null, null, false);
    setError(me.error ?? 'Sesión expirada');
  }, [applySession]);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshSession();
    });
    return () => sub.remove();
  }, [refreshSession]);

  const login = useCallback(
    async (loginValue: string, password: string) => {
      setError(null);

      if (isAuthDevModeEnabled()) {
        const test = findTestUserByLogin(loginValue, password);
        if (test) {
          const token = devTokenForTestUser(test);
          const authUser = testUserToAuthUser(test);
          await setAuthTokens(token, null);
          await applySession(token, authUser, true);
          return { ok: true, effectiveRole: resolveEffectiveRole(authUser) };
        }
      }

      const trimmedLogin = loginValue.trim();
      // Cuentas por email ya migradas a Firebase: ruta normal.
      if (trimmedLogin.includes('@') && isFirebaseAuthConfigured()) {
        try {
          const idToken = await signInWithEmailIdToken(trimmedLogin, password);
          const fbRes = await authLoginWithFirebase(idToken);
          if (fbRes.ok && fbRes.token) {
            await setAuthTokens(fbRes.token, fbRes.refreshToken ?? null);
            const meUser = fbRes.user ?? (await authMe(fbRes.token)).user;
            if (meUser) {
              await applySession(fbRes.token, meUser, false);
              void pullAndMergeIdentityOnLogin();
              return { ok: true, effectiveRole: resolveEffectiveRole(meUser) };
            }
          }
        } catch {
          // No existe en Firebase (cuenta anterior a la migración) o sin conexión:
          // se intenta con el login clásico (bcrypt) sin interrumpir al usuario.
        }
      }

      const res = await authLogin({ login: trimmedLogin, password });
      if (!res.ok || !res.token) {
        const msg = res.error ?? 'Error de inicio de sesión';
        setError(msg);
        return { ok: false, error: msg };
      }
      await setAuthTokens(res.token, res.refreshToken ?? null);
      const meUser = res.user ?? (await authMe(res.token)).user;
      if (!meUser) {
        await clearAuthTokens();
        const msg = 'No se pudo obtener el perfil del usuario';
        setError(msg);
        return { ok: false, error: msg };
      }
      await applySession(res.token, meUser, false);
      // Fusiona wallets locales con las del backend (unión por dirección) — best-effort,
      // nunca bloquea el login. Ver src/services/identitySync.ts.
      void pullAndMergeIdentityOnLogin();

      // Migración perezosa: con la contraseña en claro se crea la cuenta de Firebase
      // equivalente en segundo plano, para que la próxima vez entre por ahí (queda
      // enlazada por email en el backend, ver POST /api/auth/firebase).
      if (trimmedLogin.includes('@') && isFirebaseAuthConfigured()) {
        signUpWithEmailIdToken(trimmedLogin, password)
          .then((idToken) => authLoginWithFirebase(idToken))
          .catch(() => {});
      }

      return { ok: true, effectiveRole: resolveEffectiveRole(meUser) };
    },
    [applySession]
  );

  const loginWithGoogleIdToken = useCallback(
    async (googleIdToken: string) => {
      setError(null);
      try {
        const idToken = await firebaseIdTokenFromGoogle(googleIdToken);
        const res = await authLoginWithFirebase(idToken);
        if (!res.ok || !res.token) {
          const msg = res.error ?? 'Error de inicio de sesión con Google';
          setError(msg);
          return { ok: false, error: msg };
        }
        await setAuthTokens(res.token, res.refreshToken ?? null);
        const meUser = res.user ?? (await authMe(res.token)).user;
        if (!meUser) {
          await clearAuthTokens();
          const msg = 'No se pudo obtener el perfil del usuario';
          setError(msg);
          return { ok: false, error: msg };
        }
        await applySession(res.token, meUser, false);
        void pullAndMergeIdentityOnLogin();
        return { ok: true, effectiveRole: resolveEffectiveRole(meUser) };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Error de inicio de sesión con Google';
        setError(msg);
        return { ok: false, error: msg };
      }
    },
    [applySession]
  );

  const loginWithGoogle = useCallback(async () => {
    setError(null);
    const started = await beginGoogleSignIn();
    if (!started.ok) {
      if (!started.cancelled && started.error) setError(started.error);
      return { ok: false as const, cancelled: started.cancelled, error: started.error };
    }
    const { token, refreshToken, user, created, displayName } = started.session;
    await setAuthTokens(token, refreshToken ?? null);
    const meUser = user ?? (await authMe(token)).user;
    if (!meUser) {
      await clearAuthTokens();
      const msg = 'No se pudo obtener el perfil del usuario';
      setError(msg);
      return { ok: false as const, error: msg };
    }
    const shownName = (await rememberGoogleProfileLocally(meUser)) || displayName;
    await persistWalletAfterGoogleSignup();
    await applySession(token, meUser, false);
    void pullAndMergeIdentityOnLogin();
    return {
      ok: true as const,
      effectiveRole: resolveEffectiveRole(meUser),
      displayName: shownName || undefined,
      created,
    };
  }, [applySession]);

  const registerFromKyc = useCallback(
    async (params: { firstName: string; lastName?: string; phone?: string; email?: string; dateOfBirth?: string }) => {
      if (status === 'authenticated') return { ok: false, error: 'Ya hay sesión activa' };
      const res = await authRegisterFromKyc(params);
      if (!res.ok || !res.token) {
        return { ok: false, error: res.error, code: res.code };
      }
      await setAuthTokens(res.token, res.refreshToken ?? null);
      const meUser = res.user ?? (await authMe(res.token)).user;
      if (!meUser) {
        await clearAuthTokens();
        return { ok: false, error: 'No se pudo obtener el perfil del usuario' };
      }
      await applySession(res.token, meUser, false);
      void pullAndMergeIdentityOnLogin();
      return { ok: true };
    },
    [applySession, status]
  );

  // Migración en silencio: instalaciones que ya tenían KYC local completo antes de que
  // existiera el alta unificada quedan sin cuenta real — al confirmar que no hay sesión,
  // si el KYC local ya está completo, se registran con esos mismos datos sin pedir nada
  // al usuario. Idempotente vía el 409 ALREADY_REGISTERED del backend (ver registerFromKyc).
  useEffect(() => {
    if (status !== 'unauthenticated') return;
    (async () => {
      const complete = await isKycComplete();
      if (!complete) return;
      const form = await getKycForm();
      const fullName = form.fullName?.trim() || '';
      if (!fullName) return;
      const [firstName, ...rest] = fullName.split(/\s+/).filter(Boolean);
      await registerFromKyc({
        firstName: firstName || fullName,
        lastName: rest.join(' ') || undefined,
        phone: form.phone?.trim() || undefined,
        dateOfBirth: form.dateOfBirth?.trim() || undefined,
      });
    })();
  }, [status, registerFromKyc]);

  const logout = useCallback(async () => {
    setError(null);
    const refresh = await getAuthRefreshToken();
    if (refresh && !isDevSession) {
      await authLogout(refresh);
    }
    resetGoogleAccountBalanceCache();
    await clearAuthTokens();
    await applySession(null, null, false);
  }, [applySession, isDevSession]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      accessToken,
      effectiveRole,
      primaryRole,
      isDevSession,
      error,
      hasPermission,
      login,
      loginWithGoogleIdToken,
      loginWithGoogle,
      registerFromKyc,
      logout,
      refreshSession,
    }),
    [
      status,
      user,
      accessToken,
      effectiveRole,
      primaryRole,
      isDevSession,
      error,
      hasPermission,
      login,
      loginWithGoogleIdToken,
      loginWithGoogle,
      registerFromKyc,
      logout,
      refreshSession,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
