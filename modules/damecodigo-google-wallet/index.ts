import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

export type SavePassResult = 'saved' | 'canceled';

interface DameCodigoGoogleWalletNative {
  isAvailable(): Promise<boolean>;
  savePassesJwt(jwt: string): Promise<SavePassResult>;
}

/**
 * Null en iOS, en web y en builds de Android que todavía no incluyen el módulo nativo
 * (por ejemplo Expo Go): en ese caso la app usa el link de guardado como respaldo.
 */
const NativeModule: DameCodigoGoogleWalletNative | null =
  Platform.OS === 'android' ? requireOptionalNativeModule<DameCodigoGoogleWalletNative>('DameCodigoGoogleWallet') : null;

export function hasNativeGoogleWallet(): boolean {
  return NativeModule != null;
}

export async function isGoogleWalletAvailable(): Promise<boolean> {
  if (!NativeModule) return false;
  try {
    return await NativeModule.isAvailable();
  } catch {
    return false;
  }
}

export function savePassesJwt(jwt: string): Promise<SavePassResult> {
  if (!NativeModule) return Promise.reject(new Error('Google Wallet nativo no disponible'));
  return NativeModule.savePassesJwt(jwt);
}
