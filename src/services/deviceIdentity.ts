import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Application from 'expo-application';
import * as Crypto from 'expo-crypto';
import { Dimensions, Platform } from 'react-native';

/** Lo que se guarda en el cupón para ver, en redenciones, desde qué aparato se pidió. */
export type CouponDeviceType = {
  os: string;
  form: 'phone' | 'tablet' | 'desktop' | 'tv' | 'unknown';
  brand: string;
  model: string;
  osVersion: string;
};

function clip(value: unknown, max: number): string {
  if (value == null) return '';
  return String(value).trim().slice(0, max);
}

/** iOS, Android o web, más marca y modelo cuando el sistema los da. No pide permisos. */
export function getCouponDeviceType(): CouponDeviceType {
  const os = clip(Platform.OS, 20).toLowerCase() || 'unknown';
  const constants = (Platform.constants ?? {}) as Record<string, unknown>;
  if (os === 'android') {
    const { width, height } = Dimensions.get('window');
    const shortSide = Math.min(width, height);
    const uiMode = clip(constants.uiMode, 20).toLowerCase();
    const form: CouponDeviceType['form'] =
      uiMode === 'tv' || uiMode === 'television' ? 'tv' : shortSide >= 600 ? 'tablet' : 'phone';
    return {
      os,
      form,
      brand: clip(constants.Brand, 40),
      model: clip(constants.Model, 60),
      osVersion: clip(constants.Release, 20) || clip(Platform.Version, 20),
    };
  }
  if (os === 'ios') {
    const idiom = clip(constants.interfaceIdiom, 20).toLowerCase();
    const form: CouponDeviceType['form'] =
      idiom === 'pad' ? 'tablet' : idiom === 'tv' ? 'tv' : idiom === 'mac' ? 'desktop' : 'phone';
    const model = idiom === 'pad' ? 'iPad' : idiom === 'phone' || idiom === '' ? 'iPhone' : '';
    return {
      os,
      form,
      brand: 'Apple',
      model,
      osVersion: clip(constants.osVersion, 20) || clip(Platform.Version, 20),
    };
  }
  if (os === 'web') {
    return { os: 'web', form: 'desktop', brand: '', model: '', osVersion: '' };
  }
  return { os, form: 'unknown', brand: '', model: '', osVersion: clip(Platform.Version, 20) };
}

const DEVICE_ID_KEY = '@link4deal/device_id';

async function getNativeDeviceSource(): Promise<string> {
  try {
    if (Platform.OS === 'android') {
      return Application.getAndroidId() ?? '';
    }
    if (Platform.OS === 'ios') {
      const iosId = await Application.getIosIdForVendorAsync();
      return iosId ?? '';
    }
    return `${Platform.OS}-device`;
  } catch {
    return `${Platform.OS}-device`;
  }
}

// Prefijo `id_` (no `dev_`): este valor viaja cifrado dentro del QR de identificación y
// BizneAI lo usa como alias de cliente (kind: 'device') para el programa de lealtad — no debe
// parecer un artefacto de desarrollo. No regenerar el prefijo de ids ya emitidos: romperia la
// continuidad de lealtad de clientes existentes.
export async function getOrCreateDeviceId(): Promise<string> {
  try {
    const existing = await AsyncStorage.getItem(DEVICE_ID_KEY);
    if (existing && existing.trim().length > 0) return existing;

    const nativeSource = await getNativeDeviceSource();
    const seed = `${nativeSource}|${Date.now()}|${Math.random()}`;
    const hash = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, seed);
    const generated = `id_${hash.slice(0, 24)}`;
    await AsyncStorage.setItem(DEVICE_ID_KEY, generated);
    return generated;
  } catch {
    const fallback = `id_${Date.now().toString(36)}`;
    try {
      await AsyncStorage.setItem(DEVICE_ID_KEY, fallback);
    } catch {
      // ignore
    }
    return fallback;
  }
}
