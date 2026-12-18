import { Linking, Platform } from 'react-native';
import {
  hasNativeGoogleWallet,
  isGoogleWalletAvailable,
  savePassesJwt,
} from '../../modules/damecodigo-google-wallet';
import { requestGlobalGoogleWalletPass } from './googleWalletApi';

/**
 * saved: el usuario la guardó desde la hoja nativa de Google Wallet.
 * opened: se abrió el link de guardado (respaldo); no sabemos si la guardó.
 * canceled: cerró la hoja sin guardar.
 * not_available: el servidor todavía no tiene Google Wallet activado.
 * error: cualquier otro fallo.
 */
export type AddToGoogleWalletOutcome = 'saved' | 'opened' | 'canceled' | 'not_available' | 'error';

/** Google Wallet solo existe en Android; en iOS no se muestra el botón. */
export function canShowGoogleWalletButton(): boolean {
  return Platform.OS === 'android';
}

/**
 * Agrega la tarjeta DameCodigo (clase damecodigo_member) a Google Wallet:
 * 1. Pide al servidor el pase (POST /api/google-wallet/member-pass), que devuelve el JWT firmado.
 * 2. En Android con Google Play services: abre la hoja nativa con PayClient.savePassesJwt().
 * 3. Si no hay módulo nativo o Wallet no está disponible: abre el link de guardado de Google.
 */
export async function addDameCodigoCardToGoogleWallet(params: {
  deviceId: string;
  userName?: string;
}): Promise<{ outcome: AddToGoogleWalletOutcome; message?: string }> {
  const pass = await requestGlobalGoogleWalletPass(params);
  if (!pass.ok) {
    return { outcome: pass.error === 'not_available' ? 'not_available' : 'error', message: pass.error };
  }

  if (pass.saveJwt && hasNativeGoogleWallet() && (await isGoogleWalletAvailable())) {
    try {
      const result = await savePassesJwt(pass.saveJwt);
      return { outcome: result === 'saved' ? 'saved' : 'canceled' };
    } catch (e: any) {
      // Si la hoja nativa falla, intentamos con el link antes de rendirnos.
      if (!pass.saveUrl) return { outcome: 'error', message: e?.message };
    }
  }

  if (pass.saveUrl) {
    try {
      await Linking.openURL(pass.saveUrl);
      return { outcome: 'opened' };
    } catch (e: any) {
      return { outcome: 'error', message: e?.message };
    }
  }
  return { outcome: 'error', message: 'missing_save_url' };
}
