import AsyncStorage from '@react-native-async-storage/async-storage';

const KEYS = {
  KYC_FORM: '@link4deal/kyc_form',
  PROMO_SIGNUP_SEEN: '@link4deal/promo_signup_seen',
  USER_NAME: '@link4deal/user_name',
  COFFEE_PUNCHES: '@link4deal/coffee_punches',
  PREFERRED_MALL: '@link4deal/preferred_mall',
  USER_QUICK_PROFILE: '@link4deal/user_quick_profile',
  PROMOTIONS_CACHE: '@link4deal/promotions_cache',
  WALLET_ADDRESSES: '@link4deal/wallet_addresses',
  LUXAE_BALANCE: '@link4deal/luxae_balance',
  WELCOME_BONUS_GRANTED: '@link4deal/welcome_bonus_granted',
  THREE_FIELDS_BONUS_GRANTED: '@link4deal/three_fields_bonus_granted',
  /** Una sola vez, al vincular el perfil con la URL de influencer. */
  INFLUENCER_LINK_BONUS_GRANTED: '@link4deal/influencer_link_bonus_granted',
  USER_ID: '@link4deal/user_id',
  AUTH_ACCESS_TOKEN: '@link4deal/auth_access_token',
  AUTH_REFRESH_TOKEN: '@link4deal/auth_refresh_token',
  DESPENSA_CART: '@link4deal/despensa_cart',
  UTILES_CART: '@link4deal/utiles_cart',
  INFLUENCER_VOTES: '@link4deal/influencer_votes',
  /** Perfil público pegado en Influencers y votar. Activa el modo influencer en esta misma app. */
  LINKED_INFLUENCER_PROFILE: '@link4deal/linked_influencer_profile',
  /** Id de Mongo del perfil vinculado. Copia aparte para recuperarlo si el perfil completo falla. */
  LINKED_INFLUENCER_ID: '@link4deal/linked_influencer_id',
  /** Alertas locales cuando se redime un cupón del perfil vinculado. */
  REDEMPTION_ALERTS: '@link4deal/redemption_alerts',
  /** Ids de promociones activas ya vistas, para avisar solo las nuevas. */
  SEEN_PROMOTION_IDS: '@link4deal/seen_promotion_ids',
  /** Solicitudes enviadas con un clic, por influencerId. */
  APPLIED_PROMOTION_IDS: '@link4deal/applied_promotion_ids',
  /** Contadores locales de “quiero su promoción” por influencer (complementa API). */
  INFLUENCER_VOTE_TALLIES: '@link4deal/influencer_vote_tallies',
  /** Caché del perfil influencer vinculado (GET /me) para el panel en app. */
  INFLUENCER_SESSION_CACHE: '@link4deal/influencer_session_cache',
  /** Historial local de cupones QR emitidos por campaña (panel influencer). */
  INFLUENCER_QR_ISSUE_HISTORY: '@link4deal/influencer_qr_issue_history',
  /** Cupones con plazo (issueMode 'timed') que el cliente final pidió — pantalla "Mis cupones". */
  CUSTOMER_COUPONS: '@link4deal/customer_coupons',
  WALLET_DISCLOSURES_ACK: '@link4deal/wallet_disclosures_ack',
  PAYMENT_LIMIT_LUXAE: '@link4deal/payment_limit_luxae',
  /** Historial local LUXAE (ingresos, pagos, redenciones, fidelidad). */
  WALLET_LEDGER: '@link4deal/wallet_ledger',
  /** Preferencias de UI: sobreviven al cerrar la app (AsyncStorage; no al desinstalar salvo respaldo del SO). */
  SETTINGS_LANGUAGE: '@link4deal/settings_language',
  SETTINGS_CURRENCY: '@link4deal/settings_currency',
  SETTINGS_COLOR_SCHEME: '@link4deal/settings_color_scheme',
  SETTINGS_APP_BACKGROUND_URI: '@link4deal/settings_app_background_uri',
  /** Verificación KYB (negocio) aprobada; permite ver direcciones completas como el KYC. */
  KYB_VERIFIED: '@link4deal/kyb_verified',
  /** Saldo LUXAE nominal confirmado por servidor (canjes de cupón); cache para mostrar sin red. */
  REMOTE_LUXAE_BALANCE_CACHE: '@link4deal/remote_luxae_balance_cache',
  /** Parte del saldo remoto ya retirada en este dispositivo (el servidor no descuenta retiros). */
  POINTS_WITHDRAWAL_OFFSET: '@link4deal/points_withdrawal_offset',
  /** QR de cupón ya emitido por servidor, cacheado por promotionId para mostrarlo sin red. */
  DISCOUNT_QR_CACHE: '@link4deal/discount_qr_cache',
  /** QR de identificación ("Tu identificación") ya emitido por servidor, para mostrarlo sin red. */
  IDENTITY_QR_CACHE: '@link4deal/identity_qr_cache',
} as const;

const WHATSAPP_KYC_REQUIRED = process.env.EXPO_PUBLIC_KYC_WHATSAPP_REQUIRED === 'true';

/** Límite por defecto para un pago en LUXAE (configurable en Ajustes). */
export const DEFAULT_PAYMENT_LIMIT_LUXAE = 20;

export type StoredUiLanguage = 'en' | 'es';
export type StoredUiCurrency = 'USD' | 'MXN';
/** Tema de entorno (colores del sistema en app). */
export type StoredAppTheme =
  | 'gold'
  | 'dark'
  | 'light'
  | 'forest'
  | 'ocean'
  | 'sunset'
  | 'violet'
  | 'midnight';

/** @deprecated Use StoredAppTheme */
export type StoredColorScheme = StoredAppTheme;

export async function getSettingsLanguage(): Promise<StoredUiLanguage | null> {
  try {
    const v = await AsyncStorage.getItem(KEYS.SETTINGS_LANGUAGE);
    if (v === 'en' || v === 'es') return v;
    return null;
  } catch {
    return null;
  }
}

export async function setSettingsLanguage(lang: StoredUiLanguage): Promise<void> {
  try {
    await AsyncStorage.setItem(KEYS.SETTINGS_LANGUAGE, lang);
  } catch {
    // ignore
  }
}

export async function getSettingsCurrency(): Promise<StoredUiCurrency | null> {
  try {
    const v = await AsyncStorage.getItem(KEYS.SETTINGS_CURRENCY);
    if (v === 'USD' || v === 'MXN') return v;
    return null;
  } catch {
    return null;
  }
}

export async function setSettingsCurrency(curr: StoredUiCurrency): Promise<void> {
  try {
    await AsyncStorage.setItem(KEYS.SETTINGS_CURRENCY, curr);
  } catch {
    // ignore
  }
}

export async function getSettingsAppTheme(): Promise<StoredAppTheme | null> {
  try {
    const v = await AsyncStorage.getItem(KEYS.SETTINGS_COLOR_SCHEME);
    const allowed: StoredAppTheme[] = [
      'gold',
      'dark',
      'light',
      'forest',
      'ocean',
      'sunset',
      'violet',
      'midnight',
    ];
    if (v && (allowed as string[]).includes(v)) return v as StoredAppTheme;
    return null;
  } catch {
    return null;
  }
}

export async function setSettingsAppTheme(theme: StoredAppTheme): Promise<void> {
  try {
    await AsyncStorage.setItem(KEYS.SETTINGS_COLOR_SCHEME, theme);
  } catch {
    // ignore
  }
}

/** @deprecated Use getSettingsAppTheme */
export async function getSettingsColorScheme(): Promise<StoredColorScheme | null> {
  return getSettingsAppTheme();
}

/** @deprecated Use setSettingsAppTheme */
export async function setSettingsColorScheme(scheme: StoredColorScheme): Promise<void> {
  return setSettingsAppTheme(scheme);
}

export async function getSettingsAppBackgroundUri(): Promise<string | null> {
  try {
    const v = await AsyncStorage.getItem(KEYS.SETTINGS_APP_BACKGROUND_URI);
    return v && v.trim() ? v.trim() : null;
  } catch {
    return null;
  }
}

export async function setSettingsAppBackgroundUri(uri: string): Promise<void> {
  try {
    await AsyncStorage.setItem(KEYS.SETTINGS_APP_BACKGROUND_URI, uri.trim());
  } catch {
    // ignore
  }
}

export interface DespensaCart {
  storeId: string;
  items: Record<string, number>; // productId -> quantity
}

export type WalletAddressSource = 'metamask' | 'manual' | 'link4deal';

/** ethereum / polygon: misma dirección EVM; polygon para MATIC y tokens en Polygon. */
export type WalletChain =
  | 'ethereum'
  | 'bitcoin'
  | 'polygon'
  | 'bitcoin-cash'
  | 'ripple'
  | 'solana';

export interface WalletAddressItem {
  id: string;
  address: string;
  label?: string;
  source: WalletAddressSource;
  isDefault: boolean;
  addedAt: number;
  /** Red: ethereum (EVM) o bitcoin. Por defecto ethereum para compatibilidad. */
  chain?: WalletChain;
}

export interface PreferredMall {
  id: string;
  name: string;
  nameEs?: string;
  /** Lista mock cercana vs catálogo BizneAI (cafés / programa 10=1). */
  source?: 'nearby_mock' | 'bizneai';
  fullAddress?: string;
  latitude?: number;
  longitude?: number;
  bizneStoreType?: string;
}

export interface QuickProfile {
  name: string;
  age: string;
  phone: string;
}

export async function getKycForm(): Promise<Record<string, string>> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.KYC_FORM);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, string>;
    return typeof parsed === 'object' && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

export async function setKycForm(data: Record<string, string>): Promise<void> {
  try {
    await AsyncStorage.setItem(KEYS.KYC_FORM, JSON.stringify(data));
  } catch {
    // ignore
  }
}

/** KYC completo: datos mínimos; WhatsApp OTP se exige solo cuando hay proveedor configurado. */
export async function isKycComplete(): Promise<boolean> {
  const k = await getKycForm();
  const fullName = (k.fullName ?? '').trim();
  const phone = (k.phone ?? '').trim();
  const dob = (k.dateOfBirth ?? '').trim();
  const hasMinimumKyc = Boolean(fullName && phone && dob);
  if (!WHATSAPP_KYC_REQUIRED) return hasMinimumKyc;
  const whatsappVerified = k.phoneWhatsappVerified === 'true';
  return Boolean(hasMinimumKyc && whatsappVerified);
}

export async function getKybVerified(): Promise<boolean> {
  try {
    const v = await AsyncStorage.getItem(KEYS.KYB_VERIFIED);
    return v === 'true';
  } catch {
    return false;
  }
}

export async function setKybVerified(verified: boolean): Promise<void> {
  try {
    if (verified) {
      await AsyncStorage.setItem(KEYS.KYB_VERIFIED, 'true');
    } else {
      await AsyncStorage.removeItem(KEYS.KYB_VERIFIED);
    }
  } catch {
    // ignore
  }
}

/** Mostrar dirección completa en UI solo tras KYC o KYB. */
export async function canRevealWalletAddresses(): Promise<boolean> {
  if (await getKybVerified()) return true;
  return isKycComplete();
}

export async function getPromoSignupSeen(): Promise<boolean> {
  try {
    const v = await AsyncStorage.getItem(KEYS.PROMO_SIGNUP_SEEN);
    return v === 'true';
  } catch {
    return false;
  }
}

export async function setPromoSignupSeen(): Promise<void> {
  try {
    await AsyncStorage.setItem(KEYS.PROMO_SIGNUP_SEEN, 'true');
  } catch {
    // ignore
  }
}

export async function getUserName(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(KEYS.USER_NAME);
  } catch {
    return null;
  }
}

export async function setUserName(name: string | null): Promise<void> {
  try {
    if (name == null || name.trim() === '') {
      await AsyncStorage.removeItem(KEYS.USER_NAME);
    } else {
      await AsyncStorage.setItem(KEYS.USER_NAME, name.trim());
    }
  } catch {
    // ignore
  }
}

/** ID único del usuario (se asigna al darse de alta / completar KYC). */
export async function getUserId(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(KEYS.USER_ID);
  } catch {
    return null;
  }
}

export async function setUserId(id: string | null): Promise<void> {
  try {
    if (id == null || id.trim() === '') {
      await AsyncStorage.removeItem(KEYS.USER_ID);
    } else {
      await AsyncStorage.setItem(KEYS.USER_ID, id.trim());
    }
  } catch {
    // ignore
  }
}

export async function getCoffeePunches(): Promise<number> {
  try {
    const v = await AsyncStorage.getItem(KEYS.COFFEE_PUNCHES);
    if (v == null) return 4;
    const n = parseInt(v, 10);
    return Number.isNaN(n) ? 4 : Math.max(0, n);
  } catch {
    return 4;
  }
}

export async function setCoffeePunches(punches: number): Promise<void> {
  try {
    await AsyncStorage.setItem(KEYS.COFFEE_PUNCHES, String(Math.max(0, Math.floor(punches))));
  } catch {
    // ignore
  }
}

export async function getPreferredMall(): Promise<PreferredMall | null> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.PREFERRED_MALL);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PreferredMall;
    return parsed?.id && parsed?.name ? parsed : null;
  } catch {
    return null;
  }
}

export async function setPreferredMall(mall: PreferredMall | null): Promise<void> {
  try {
    if (mall == null) await AsyncStorage.removeItem(KEYS.PREFERRED_MALL);
    else await AsyncStorage.setItem(KEYS.PREFERRED_MALL, JSON.stringify(mall));
  } catch {
    // ignore
  }
}

export async function getDespensaCart(storeId: string): Promise<DespensaCart | null> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.DESPENSA_CART);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DespensaCart;
    if (parsed?.storeId === storeId && typeof parsed?.items === 'object') return parsed;
    return null;
  } catch {
    return null;
  }
}

export async function setDespensaCart(cart: DespensaCart): Promise<void> {
  try {
    const hasItems = Object.keys(cart.items).some((k) => cart.items[k] > 0);
    if (!hasItems) await AsyncStorage.removeItem(KEYS.DESPENSA_CART);
    else await AsyncStorage.setItem(KEYS.DESPENSA_CART, JSON.stringify(cart));
  } catch {
    // ignore
  }
}

/** Carrito de Útiles Online (Tiendas → Papelería y Herramientas). Un solo catálogo externo, no
 * depende de un storeId como despensa — por eso guarda nombre/precio/imagen junto a la cantidad
 * (snapshot al agregar) en vez de solo el id, así el carrito se puede pintar sin re-pedir la API. */
export interface UtilesCartItem {
  quantity: number;
  title: string;
  price?: number;
  image?: string;
}

export interface UtilesCart {
  items: Record<string, UtilesCartItem>; // productId -> item
}

export async function getUtilesCart(): Promise<UtilesCart> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.UTILES_CART);
    if (!raw) return { items: {} };
    const parsed = JSON.parse(raw) as UtilesCart;
    return parsed && typeof parsed.items === 'object' ? parsed : { items: {} };
  } catch {
    return { items: {} };
  }
}

export async function setUtilesCart(cart: UtilesCart): Promise<void> {
  try {
    const hasItems = Object.values(cart.items).some((it) => it.quantity > 0);
    if (!hasItems) await AsyncStorage.removeItem(KEYS.UTILES_CART);
    else await AsyncStorage.setItem(KEYS.UTILES_CART, JSON.stringify(cart));
  } catch {
    // ignore
  }
}

/** Total de piezas en el carrito de Útiles Online — usado para el banner "ya estamos procesando tu pedido" en Home. */
export async function getUtilesCartCount(): Promise<number> {
  const cart = await getUtilesCart();
  return Object.values(cart.items).reduce((sum, it) => sum + it.quantity, 0);
}

export async function getQuickProfile(): Promise<QuickProfile | null> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.USER_QUICK_PROFILE);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as QuickProfile;
    return parsed?.name != null ? parsed : null;
  } catch {
    return null;
  }
}

export async function getAuthAccessToken(): Promise<string | null> {
  try {
    const v = await AsyncStorage.getItem(KEYS.AUTH_ACCESS_TOKEN);
    return v?.trim() ? v.trim() : null;
  } catch {
    return null;
  }
}

export async function getAuthRefreshToken(): Promise<string | null> {
  try {
    const v = await AsyncStorage.getItem(KEYS.AUTH_REFRESH_TOKEN);
    return v?.trim() ? v.trim() : null;
  } catch {
    return null;
  }
}

export async function setAuthTokens(accessToken: string | null, refreshToken?: string | null): Promise<void> {
  try {
    if (accessToken?.trim()) {
      await AsyncStorage.setItem(KEYS.AUTH_ACCESS_TOKEN, accessToken.trim());
    } else {
      await AsyncStorage.removeItem(KEYS.AUTH_ACCESS_TOKEN);
    }
    if (refreshToken === undefined) return;
    if (refreshToken?.trim()) {
      await AsyncStorage.setItem(KEYS.AUTH_REFRESH_TOKEN, refreshToken.trim());
    } else {
      await AsyncStorage.removeItem(KEYS.AUTH_REFRESH_TOKEN);
    }
  } catch {
    // ignore
  }
}

export async function clearAuthTokens(): Promise<void> {
  try {
    await AsyncStorage.multiRemove([KEYS.AUTH_ACCESS_TOKEN, KEYS.AUTH_REFRESH_TOKEN]);
  } catch {
    // ignore
  }
}

/** Borra la cuenta y los datos guardados en este dispositivo. No llama al servidor. */
export async function clearDeviceAccountData(): Promise<void> {
  try {
    const keys = await AsyncStorage.getAllKeys();
    const local = keys.filter((key) => key.startsWith('@link4deal/'));
    if (local.length > 0) await AsyncStorage.multiRemove(local);
  } catch {
    // ignore
  }
}

/** true si el usuario tiene registro básico (QuickProfile o KYC) para recompensas en token LUXAE por influencer */
export async function hasBasicRegistration(): Promise<boolean> {
  const quick = await getQuickProfile();
  if (quick?.name?.trim() && quick?.age?.trim() && quick?.phone?.trim()) return true;
  const kyc = await getKycForm();
  const fullName = (kyc.fullName ?? kyc.name ?? kyc.nombre ?? '').trim();
  const phone = (kyc.phone ?? kyc.telefono ?? kyc.teléfono ?? '').trim();
  const dob = (kyc.dateOfBirth ?? kyc.fechaNacimiento ?? kyc.edad ?? '').trim();
  return Boolean(fullName && phone && dob);
}

export async function setQuickProfile(profile: QuickProfile | null): Promise<void> {
  try {
    if (profile == null) await AsyncStorage.removeItem(KEYS.USER_QUICK_PROFILE);
    else await AsyncStorage.setItem(KEYS.USER_QUICK_PROFILE, JSON.stringify(profile));
  } catch {
    // ignore
  }
}

export interface InfluencerVoteTallies {
  [influencerId: string]: number;
}

export type LinkedInfluencerProfile = {
  url: string;
  slug: string;
  influencerId: string;
  displayName: string;
  /** Código corto opaco (ej. "HESMRAUW") — lo que debe viajar en el QR de referido/deals,
   * nunca la URL pública: un lector genérico no debe poder abrir nada solo con escanearlo. */
  profileShortCode?: string;
  /** Puntos de contribución (+10 por cada promoción publicada). Se refresca al sincronizar con el servidor. */
  points?: number;
};

function isLinkedInfluencerProfile(value: unknown): value is LinkedInfluencerProfile {
  if (!value || typeof value !== 'object') return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row.url === 'string' &&
    typeof row.slug === 'string' &&
    typeof row.influencerId === 'string' &&
    /^[a-f0-9]{24}$/i.test(row.influencerId) &&
    typeof row.displayName === 'string'
  );
}

function isInfluencerObjectId(value: string): boolean {
  return /^[a-f0-9]{24}$/i.test(value);
}

export async function getPersistedInfluencerId(): Promise<string | null> {
  try {
    const id = (await AsyncStorage.getItem(KEYS.LINKED_INFLUENCER_ID))?.trim() ?? '';
    return isInfluencerObjectId(id) ? id.toLowerCase() : null;
  } catch {
    return null;
  }
}

export async function getLinkedInfluencerProfile(): Promise<LinkedInfluencerProfile | null> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.LINKED_INFLUENCER_PROFILE);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!isLinkedInfluencerProfile(parsed)) return null;
    return { ...parsed, influencerId: parsed.influencerId.toLowerCase() };
  } catch {
    return null;
  }
}

/**
 * Lee el vínculo guardado. Si el perfil completo no está, recupera solo el id
 * para que la app pueda volver a sincronizarse con el servidor.
 */
export async function loadPersistedInfluencerLink(): Promise<LinkedInfluencerProfile | null> {
  const profile = await getLinkedInfluencerProfile();
  const id = await getPersistedInfluencerId();
  if (profile && (!id || profile.influencerId === id)) return profile;
  if (profile) return profile;
  if (!id) return null;
  return {
    influencerId: id,
    url: '',
    slug: '',
    displayName: '',
  };
}

export async function setLinkedInfluencerProfile(profile: LinkedInfluencerProfile): Promise<void> {
  const influencerId = profile.influencerId.trim().toLowerCase();
  const next: LinkedInfluencerProfile = { ...profile, influencerId };
  await AsyncStorage.multiSet([
    [KEYS.LINKED_INFLUENCER_PROFILE, JSON.stringify(next)],
    [KEYS.LINKED_INFLUENCER_ID, influencerId],
  ]);
}

export async function clearLinkedInfluencerProfile(): Promise<void> {
  try {
    await AsyncStorage.multiRemove([KEYS.LINKED_INFLUENCER_PROFILE, KEYS.LINKED_INFLUENCER_ID]);
  } catch {
    // ignore
  }
}

type RedemptionAlertStore = {
  enabled: boolean;
  byInfluencer: Record<string, { seeded: boolean; keys: string[] }>;
};

const EMPTY_ALERT_STORE: RedemptionAlertStore = { enabled: false, byInfluencer: {} };

async function readRedemptionAlertStore(): Promise<RedemptionAlertStore> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.REDEMPTION_ALERTS);
    if (!raw) return { ...EMPTY_ALERT_STORE, byInfluencer: {} };
    const parsed = JSON.parse(raw) as Partial<RedemptionAlertStore>;
    return {
      enabled: parsed.enabled === true,
      byInfluencer: parsed.byInfluencer && typeof parsed.byInfluencer === 'object' ? parsed.byInfluencer : {},
    };
  } catch {
    return { ...EMPTY_ALERT_STORE, byInfluencer: {} };
  }
}

export async function getRedemptionAlertsEnabled(): Promise<boolean> {
  const store = await readRedemptionAlertStore();
  return store.enabled;
}

export async function setRedemptionAlertsEnabled(enabled: boolean): Promise<void> {
  const store = await readRedemptionAlertStore();
  store.enabled = enabled;
  await AsyncStorage.setItem(KEYS.REDEMPTION_ALERTS, JSON.stringify(store));
}

export async function getSeenRedemptionKeys(
  influencerId: string
): Promise<{ seeded: boolean; keys: string[] }> {
  const store = await readRedemptionAlertStore();
  const row = store.byInfluencer[influencerId];
  if (!row || !Array.isArray(row.keys)) return { seeded: false, keys: [] };
  return { seeded: row.seeded === true, keys: row.keys.filter((key) => typeof key === 'string') };
}

export async function setSeenRedemptionKeys(
  influencerId: string,
  keys: string[],
  seeded: boolean
): Promise<void> {
  const store = await readRedemptionAlertStore();
  store.byInfluencer[influencerId] = { seeded, keys: keys.slice(-400) };
  await AsyncStorage.setItem(KEYS.REDEMPTION_ALERTS, JSON.stringify(store));
}

export async function getSeenPromotionIds(): Promise<{ seeded: boolean; ids: string[] }> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.SEEN_PROMOTION_IDS);
    if (!raw) return { seeded: false, ids: [] };
    const parsed = JSON.parse(raw) as { seeded?: boolean; ids?: unknown };
    const ids = Array.isArray(parsed.ids) ? parsed.ids.filter((id) => typeof id === 'string') : [];
    return { seeded: parsed.seeded === true, ids };
  } catch {
    return { seeded: false, ids: [] };
  }
}

export async function setSeenPromotionIds(ids: string[], seeded: boolean): Promise<void> {
  await AsyncStorage.setItem(
    KEYS.SEEN_PROMOTION_IDS,
    JSON.stringify({ seeded, ids: ids.slice(-400) })
  );
}

export async function getAppliedPromotionIds(influencerId: string): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.APPLIED_PROMOTION_IDS);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const row = parsed[influencerId];
    return Array.isArray(row) ? row.filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export async function addAppliedPromotionId(influencerId: string, promotionId: string): Promise<void> {
  const raw = await AsyncStorage.getItem(KEYS.APPLIED_PROMOTION_IDS);
  const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
  const current = Array.isArray(parsed[influencerId])
    ? (parsed[influencerId] as unknown[]).filter((id) => typeof id === 'string')
    : [];
  if (!current.includes(promotionId)) current.push(promotionId);
  parsed[influencerId] = current.slice(-400);
  await AsyncStorage.setItem(KEYS.APPLIED_PROMOTION_IDS, JSON.stringify(parsed));
}

/** IDs de influencers por los que el usuario votó (quiero promoción de este influencer). */
export async function getInfluencerVotes(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.INFLUENCER_VOTES);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed.filter((id) => typeof id === 'string');
    if (parsed && typeof parsed === 'object' && Array.isArray((parsed as { votedIds?: string[] }).votedIds)) {
      return (parsed as { votedIds: string[] }).votedIds;
    }
    return [];
  } catch {
    return [];
  }
}

/** Contadores guardados en el dispositivo (personas que quieren promoción). */
export async function getInfluencerVoteTallies(): Promise<InfluencerVoteTallies> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.INFLUENCER_VOTE_TALLIES);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as InfluencerVoteTallies;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: InfluencerVoteTallies = {};
    for (const [k, v] of Object.entries(parsed)) {
      const n = typeof v === 'number' ? v : parseInt(String(v), 10);
      if (Number.isFinite(n) && n >= 0) out[k] = n;
    }
    return out;
  } catch {
    return {};
  }
}

async function setInfluencerVoteTallies(tallies: InfluencerVoteTallies): Promise<void> {
  try {
    await AsyncStorage.setItem(KEYS.INFLUENCER_VOTE_TALLIES, JSON.stringify(tallies));
  } catch {
    // ignore
  }
}

/**
 * Registra o quita voto y actualiza contador local.
 * @returns Nuevo total mostrable para ese influencer.
 */
export async function setInfluencerVote(
  influencerId: string,
  voted: boolean,
  options?: { serverBaseline?: number }
): Promise<{ votedIds: string[]; displayCount: number }> {
  const baseline = Math.max(0, options?.serverBaseline ?? 0);
  try {
    const current = await getInfluencerVotes();
    const tallies = await getInfluencerVoteTallies();
    const wasVoted = current.includes(influencerId);
    let count = tallies[influencerId] ?? baseline;

    const nextIds = voted
      ? wasVoted
        ? current
        : [...current, influencerId]
      : current.filter((id) => id !== influencerId);

    if (voted && !wasVoted) {
      count = Math.max(count, baseline) + 1;
    } else if (!voted && wasVoted) {
      count = Math.max(baseline, count - 1);
    }

    tallies[influencerId] = count;
    await AsyncStorage.setItem(KEYS.INFLUENCER_VOTES, JSON.stringify(nextIds));
    await setInfluencerVoteTallies(tallies);
    return { votedIds: nextIds, displayCount: count };
  } catch {
    return { votedIds: await getInfluencerVotes(), displayCount: baseline };
  }
}

/** Sincroniza contadores con datos del API sin bajar totales ya guardados. */
export async function mergeInfluencerVoteTalliesFromServer(
  items: { id: string; serverCount?: number }[]
): Promise<InfluencerVoteTallies> {
  const tallies = await getInfluencerVoteTallies();
  let changed = false;
  for (const { id, serverCount } of items) {
    if (!id) continue;
    const base = Math.max(0, serverCount ?? 0);
    const prev = tallies[id];
    if (prev == null || prev < base) {
      tallies[id] = Math.max(prev ?? 0, base);
      changed = true;
    }
  }
  if (changed) await setInfluencerVoteTallies(tallies);
  return tallies;
}

export interface InfluencerSessionCache {
  savedAt: number;
  influencerId?: string;
  publicSlug?: string;
  displayName?: string;
  dashboardAccess?: boolean;
  identityVerificationStatus?: 'pending' | 'approved' | 'rejected';
  payoutWallet?: string;
  preferredNetwork?: string;
  pendingAmountUsd?: number;
  paidAmountUsd?: number;
}

export async function getInfluencerSessionCache(): Promise<InfluencerSessionCache | null> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.INFLUENCER_SESSION_CACHE);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as InfluencerSessionCache;
    return parsed?.savedAt ? parsed : null;
  } catch {
    return null;
  }
}

export async function setInfluencerSessionCache(cache: InfluencerSessionCache | null): Promise<void> {
  try {
    if (!cache) {
      await AsyncStorage.removeItem(KEYS.INFLUENCER_SESSION_CACHE);
      return;
    }
    await AsyncStorage.setItem(KEYS.INFLUENCER_SESSION_CACHE, JSON.stringify(cache));
  } catch {
    // ignore
  }
}

export interface InfluencerQrIssueRecord {
  id: string;
  shortCode: string;
  campaignTitle?: string;
  qrValue: string;
  referralCode?: string;
  createdAt: number;
}

const INFLUENCER_QR_HISTORY_MAX = 30;

export async function getInfluencerQrIssueHistory(): Promise<InfluencerQrIssueRecord[]> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.INFLUENCER_QR_ISSUE_HISTORY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const rows = parsed.filter((row): row is InfluencerQrIssueRecord => {
      if (!row || typeof row !== 'object') return false;
      const r = row as InfluencerQrIssueRecord;
      return (
        typeof r.id === 'string' &&
        typeof r.shortCode === 'string' &&
        typeof r.qrValue === 'string' &&
        typeof r.createdAt === 'number' &&
        Number.isFinite(r.createdAt)
      );
    });
    rows.sort((a, b) => b.createdAt - a.createdAt);
    return rows;
  } catch {
    return [];
  }
}

export async function appendInfluencerQrIssue(
  entry: Omit<InfluencerQrIssueRecord, 'id' | 'createdAt'> & {
    id?: string;
    createdAt?: number;
  }
): Promise<void> {
  try {
    const prev = await getInfluencerQrIssueHistory();
    const row: InfluencerQrIssueRecord = {
      id: entry.id ?? `qr_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
      shortCode: entry.shortCode.trim().replace(/^#/, ''),
      campaignTitle: entry.campaignTitle?.trim() || undefined,
      qrValue: entry.qrValue,
      referralCode: entry.referralCode?.trim() || undefined,
      createdAt: entry.createdAt ?? Date.now(),
    };
    const next = [row, ...prev.filter((p) => p.id !== row.id)].slice(0, INFLUENCER_QR_HISTORY_MAX);
    await AsyncStorage.setItem(KEYS.INFLUENCER_QR_ISSUE_HISTORY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

/**
 * Cupón con plazo (issueMode 'timed') pedido por el cliente final — "Mis cupones".
 * Activo/vencido se calcula comparando `expiresAt` con la hora actual, nunca se persiste un
 * `status` aparte: así no hay forma de que se desincronice con la realidad.
 */
export interface CustomerCouponRecord {
  id: string;
  shortCode: string;
  promotionId: string;
  title: string;
  brand?: string;
  qrValue: string;
  issuedAt: number;
  /** ISO — igual al que regresó el backend al emitir. */
  expiresAt: string;
}

const CUSTOMER_COUPONS_MAX = 50;

export async function getCustomerCoupons(): Promise<CustomerCouponRecord[]> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.CUSTOMER_COUPONS);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const rows = parsed.filter((row): row is CustomerCouponRecord => {
      if (!row || typeof row !== 'object') return false;
      const r = row as CustomerCouponRecord;
      return (
        typeof r.id === 'string' &&
        typeof r.shortCode === 'string' &&
        typeof r.promotionId === 'string' &&
        typeof r.title === 'string' &&
        typeof r.qrValue === 'string' &&
        typeof r.issuedAt === 'number' &&
        typeof r.expiresAt === 'string'
      );
    });
    rows.sort((a, b) => b.issuedAt - a.issuedAt);
    return rows;
  } catch {
    return [];
  }
}

export async function saveCustomerCoupon(
  entry: Omit<CustomerCouponRecord, 'id' | 'issuedAt'> & { id?: string; issuedAt?: number }
): Promise<void> {
  try {
    const prev = await getCustomerCoupons();
    const row: CustomerCouponRecord = {
      id: entry.id ?? `coupon_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
      shortCode: entry.shortCode.trim().replace(/^#/, ''),
      promotionId: entry.promotionId,
      title: entry.title,
      brand: entry.brand?.trim() || undefined,
      qrValue: entry.qrValue,
      issuedAt: entry.issuedAt ?? Date.now(),
      expiresAt: entry.expiresAt,
    };
    const next = [row, ...prev.filter((p) => p.id !== row.id)].slice(0, CUSTOMER_COUPONS_MAX);
    await AsyncStorage.setItem(KEYS.CUSTOMER_COUPONS, JSON.stringify(next));
  } catch {
    // ignore
  }
}

export function resolveInfluencerDisplayVoteCount(
  influencerId: string,
  tallies: InfluencerVoteTallies,
  serverCount?: number
): number {
  const base = Math.max(0, serverCount ?? 0);
  const local = tallies[influencerId];
  if (local != null) return Math.max(local, base);
  return base;
}

/** Promociones en caché local; se actualizan al abrir la app */
export async function getCachedPromotions(): Promise<unknown[]> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.PROMOTIONS_CACHE);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function setCachedPromotions(docs: unknown[]): Promise<void> {
  try {
    await AsyncStorage.setItem(KEYS.PROMOTIONS_CACHE, JSON.stringify(docs));
  } catch {
    // ignore
  }
}

/** Direcciones de wallet guardadas (EVM, compatible MetaMask) */
export async function getWalletAddresses(): Promise<WalletAddressItem[]> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.WALLET_ADDRESSES);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as WalletAddressItem[]) : [];
  } catch {
    return [];
  }
}

export async function setWalletAddresses(items: WalletAddressItem[]): Promise<void> {
  try {
    await AsyncStorage.setItem(KEYS.WALLET_ADDRESSES, JSON.stringify(items));
  } catch {
    // ignore
  }
}

/** Usuario completó el flujo de advertencias de billetera (riesgos, respaldo, direcciones). */
export async function getWalletDisclosuresAck(): Promise<boolean> {
  try {
    const v = await AsyncStorage.getItem(KEYS.WALLET_DISCLOSURES_ACK);
    return v === 'true';
  } catch {
    return false;
  }
}

export async function setWalletDisclosuresAck(ack: boolean): Promise<void> {
  try {
    if (ack) {
      await AsyncStorage.setItem(KEYS.WALLET_DISCLOSURES_ACK, 'true');
    } else {
      await AsyncStorage.removeItem(KEYS.WALLET_DISCLOSURES_ACK);
    }
  } catch {
    // ignore
  }
}

/** Límite máximo de LUXAE por operación de pago (QR «Pagar»). */
export async function getPaymentLimitLuxae(): Promise<number> {
  try {
    const v = await AsyncStorage.getItem(KEYS.PAYMENT_LIMIT_LUXAE);
    if (v == null) return DEFAULT_PAYMENT_LIMIT_LUXAE;
    const n = parseFloat(v);
    if (!Number.isFinite(n) || n < 1) return DEFAULT_PAYMENT_LIMIT_LUXAE;
    return Math.min(n, 1e9);
  } catch {
    return DEFAULT_PAYMENT_LIMIT_LUXAE;
  }
}

export async function setPaymentLimitLuxae(amount: number): Promise<void> {
  try {
    const n = Math.max(1, Math.min(Math.floor(amount), 999999999));
    await AsyncStorage.setItem(KEYS.PAYMENT_LIMIT_LUXAE, String(n));
  } catch {
    // ignore
  }
}

/** Saldo del token LUXAE en disco (AsyncStorage). Cerrar la app lo conserva; desinstalar lo borra. Con Google, la cuenta lo vuelve a dejar aquí al entrar. */
export async function getLuxaeBalance(): Promise<number> {
  try {
    const v = await AsyncStorage.getItem(KEYS.LUXAE_BALANCE);
    if (v == null) return 0;
    const n = parseFloat(v);
    return Number.isNaN(n) ? 0 : Math.max(0, n);
  } catch {
    return 0;
  }
}

export async function setLuxaeBalance(amount: number): Promise<void> {
  try {
    await AsyncStorage.setItem(KEYS.LUXAE_BALANCE, String(Math.max(0, amount)));
  } catch {
    // ignore
  }
}

/** Último saldo LUXAE nominal confirmado por servidor (canjes de cupón), cacheado para poder mostrarlo sin red. */
export async function getRemoteLuxaeBalanceCache(): Promise<number> {
  try {
    const v = await AsyncStorage.getItem(KEYS.REMOTE_LUXAE_BALANCE_CACHE);
    if (v == null) return 0;
    const n = parseFloat(v);
    return Number.isNaN(n) ? 0 : Math.max(0, n);
  } catch {
    return 0;
  }
}

export async function setRemoteLuxaeBalanceCache(amount: number): Promise<void> {
  try {
    await AsyncStorage.setItem(KEYS.REMOTE_LUXAE_BALANCE_CACHE, String(Math.max(0, amount)));
  } catch {
    // ignore
  }
}

export async function getPointsWithdrawalOffset(): Promise<number> {
  try {
    const v = await AsyncStorage.getItem(KEYS.POINTS_WITHDRAWAL_OFFSET);
    if (v == null) return 0;
    const n = parseFloat(v);
    return Number.isNaN(n) ? 0 : Math.max(0, n);
  } catch {
    return 0;
  }
}

export async function setPointsWithdrawalOffset(amount: number): Promise<void> {
  try {
    await AsyncStorage.setItem(KEYS.POINTS_WITHDRAWAL_OFFSET, String(Math.max(0, amount)));
  } catch {
    // ignore
  }
}

/** Si ya se otorgó el bono de bienvenida (25 unidades LUXAE) por completar KYC. */
export async function getWelcomeBonusGranted(): Promise<boolean> {
  try {
    const v = await AsyncStorage.getItem(KEYS.WELCOME_BONUS_GRANTED);
    return v === 'true';
  } catch {
    return false;
  }
}

export async function setWelcomeBonusGranted(granted: boolean): Promise<void> {
  try {
    if (granted) {
      await AsyncStorage.setItem(KEYS.WELCOME_BONUS_GRANTED, 'true');
    } else {
      await AsyncStorage.removeItem(KEYS.WELCOME_BONUS_GRANTED);
    }
  } catch {
    // ignore
  }
}

/** Si ya se otorgaron 50 unidades LUXAE por tener los 3 primeros datos (nombre, fecha nacimiento, teléfono). */
export async function getThreeFieldsBonusGranted(): Promise<boolean> {
  try {
    const v = await AsyncStorage.getItem(KEYS.THREE_FIELDS_BONUS_GRANTED);
    return v === 'true';
  } catch {
    return false;
  }
}

export async function setThreeFieldsBonusGranted(granted: boolean): Promise<void> {
  try {
    if (granted) {
      await AsyncStorage.setItem(KEYS.THREE_FIELDS_BONUS_GRANTED, 'true');
    } else {
      await AsyncStorage.removeItem(KEYS.THREE_FIELDS_BONUS_GRANTED);
    }
  } catch {
    // ignore
  }
}

/** Si ya se otorgaron los puntos por vincular el perfil con la URL de influencer. */
export async function getInfluencerLinkBonusGranted(): Promise<boolean> {
  try {
    const v = await AsyncStorage.getItem(KEYS.INFLUENCER_LINK_BONUS_GRANTED);
    return v === 'true';
  } catch {
    return false;
  }
}

export async function setInfluencerLinkBonusGranted(granted: boolean): Promise<void> {
  try {
    if (granted) {
      await AsyncStorage.setItem(KEYS.INFLUENCER_LINK_BONUS_GRANTED, 'true');
    } else {
      await AsyncStorage.removeItem(KEYS.INFLUENCER_LINK_BONUS_GRANTED);
    }
  } catch {
    // ignore
  }
}

const WALLET_LEDGER_MAX = 500;

export type WalletLedgerKind = 'income' | 'payment' | 'redemption' | 'loyalty';

export interface WalletLedgerEntry {
  id: string;
  kind: WalletLedgerKind;
  /** LUXAE: positivo ingreso; negativo cargo (pago/redención con coste en token). 0 si solo informativo (p. ej. fidelidad). */
  amountLuxae: number;
  titleEs: string;
  titleEn: string;
  details?: string;
  createdAt: number;
}

export async function getWalletLedger(): Promise<WalletLedgerEntry[]> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.WALLET_LEDGER);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const rows = parsed.filter((row): row is WalletLedgerEntry => {
      if (!row || typeof row !== 'object') return false;
      const r = row as WalletLedgerEntry;
      const k = r.kind;
      return (
        typeof r.id === 'string' &&
        (k === 'income' || k === 'payment' || k === 'redemption' || k === 'loyalty') &&
        typeof r.amountLuxae === 'number' &&
        Number.isFinite(r.amountLuxae) &&
        typeof r.titleEs === 'string' &&
        typeof r.titleEn === 'string' &&
        typeof r.createdAt === 'number' &&
        Number.isFinite(r.createdAt)
      );
    });
    rows.sort((a, b) => b.createdAt - a.createdAt);
    return rows;
  } catch {
    return [];
  }
}

export async function appendWalletLedgerEntry(
  entry: Omit<WalletLedgerEntry, 'id' | 'createdAt'> & { id?: string; createdAt?: number }
): Promise<void> {
  try {
    const prev = await getWalletLedger();
    const row: WalletLedgerEntry = {
      id: entry.id ?? `wl_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
      kind: entry.kind,
      amountLuxae: entry.amountLuxae,
      titleEs: entry.titleEs,
      titleEn: entry.titleEn,
      details: entry.details,
      createdAt: entry.createdAt ?? Date.now(),
    };
    const next = [row, ...prev.filter((p) => p.id !== row.id)].slice(0, WALLET_LEDGER_MAX);
    await AsyncStorage.setItem(KEYS.WALLET_LEDGER, JSON.stringify(next));
  } catch {
    // ignore
  }
}

export interface CachedDiscountQr {
  qrValue: string;
  expiresAtMs: number;
  luxaesRedeemed: number | null;
}

type DiscountQrCacheMap = Record<string, CachedDiscountQr>;

async function readDiscountQrCacheMap(): Promise<DiscountQrCacheMap> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.DISCOUNT_QR_CACHE);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as DiscountQrCacheMap;
  } catch {
    return {};
  }
}

/** QR de cupón ya emitido por servidor (firmado), cacheado para poder mostrarlo sin red hasta que expire. */
export async function getCachedDiscountQr(promotionId: string): Promise<CachedDiscountQr | null> {
  const map = await readDiscountQrCacheMap();
  const entry = map[promotionId];
  if (!entry || typeof entry.qrValue !== 'string' || !entry.qrValue.trim()) return null;
  if (typeof entry.expiresAtMs !== 'number' || !Number.isFinite(entry.expiresAtMs)) return null;
  return entry;
}

export async function setCachedDiscountQr(promotionId: string, entry: CachedDiscountQr): Promise<void> {
  try {
    const map = await readDiscountQrCacheMap();
    map[promotionId] = entry;
    await AsyncStorage.setItem(KEYS.DISCOUNT_QR_CACHE, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export interface CachedIdentityQr {
  qrValue: string;
  expiresAtMs: number;
  /** userId (cuenta) o deviceId (invitado) vigente cuando se emitió — evita mostrar un QR de otra identidad tras iniciar/cerrar sesión. */
  ownerId: string;
  kind: 'account' | 'guest';
}

/** QR de "Tu identificación" ya emitido por servidor, cacheado para poder mostrarlo sin red hasta que expire. */
export async function getCachedIdentityQr(): Promise<CachedIdentityQr | null> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.IDENTITY_QR_CACHE);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const entry = parsed as CachedIdentityQr;
    if (typeof entry.qrValue !== 'string' || !entry.qrValue.trim()) return null;
    if (typeof entry.expiresAtMs !== 'number' || !Number.isFinite(entry.expiresAtMs)) return null;
    if (typeof entry.ownerId !== 'string' || !entry.ownerId) return null;
    if (entry.kind !== 'account' && entry.kind !== 'guest') return null;
    return entry;
  } catch {
    return null;
  }
}

export async function setCachedIdentityQr(entry: CachedIdentityQr): Promise<void> {
  try {
    await AsyncStorage.setItem(KEYS.IDENTITY_QR_CACHE, JSON.stringify(entry));
  } catch {
    // ignore
  }
}

export function isValidEvmAddress(address: string): boolean {
  return /^0x[a-fA-F0-9]{40}$/.test((address || '').trim());
}

/** Dirección Bitcoin: legacy (1...), P2SH (3...), bech32 (bc1...) */
export function isValidBtcAddress(address: string): boolean {
  const t = (address || '').trim();
  if (t.length < 26 || t.length > 62) return false;
  return /^(1|3|bc1)[a-zA-HJ-NP-Z0-9]{25,62}$/.test(t);
}

/** Bitcoin Cash: CashAddr (q/p… o prefijo bitcoincash:) o legacy 1/3 (sin bc1). */
export function isValidBchAddress(address: string): boolean {
  const t = (address || '').trim();
  const lower = t.toLowerCase();
  if (/^bitcoincash:(q|p)[a-z0-9]{41}$/.test(lower)) return true;
  if (/^(q|p)[a-z0-9]{41}$/i.test(t)) return true;
  if (t.length < 26 || t.length > 35) return false;
  return /^(1|3)[a-zA-HJ-NP-Z0-9]{25,34}$/.test(t);
}

/** XRP Ledger: cuenta clásica r… */
export function isValidXrpAddress(address: string): boolean {
  const t = (address || '').trim();
  return /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(t);
}

/** Solana: cuenta base58 (pública típica 32–44 caracteres). */
export function isValidSolanaAddress(address: string): boolean {
  const t = (address || '').trim();
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(t);
}

function isValidAddressForChain(chain: WalletChain, trimmed: string): boolean {
  switch (chain) {
    case 'bitcoin':
      return isValidBtcAddress(trimmed);
    case 'bitcoin-cash':
      return isValidBchAddress(trimmed);
    case 'ripple':
      return isValidXrpAddress(trimmed);
    case 'solana':
      return isValidSolanaAddress(trimmed);
    case 'ethereum':
    case 'polygon':
      return isValidEvmAddress(trimmed);
    default:
      return false;
  }
}

export async function addWalletAddress(
  address: string,
  source: WalletAddressSource,
  label?: string,
  chain: WalletChain = 'ethereum'
): Promise<WalletAddressItem | null> {
  const trimmed = address.trim();
  if (!isValidAddressForChain(chain, trimmed)) return null;
  const list = await getWalletAddresses();
  const sameChain = list.filter((w) => (w.chain ?? 'ethereum') === chain);
  const isDuplicate =
    chain === 'ethereum' || chain === 'polygon'
      ? sameChain.some((w) => w.address.toLowerCase() === trimmed.toLowerCase())
      : sameChain.some((w) => w.address.trim() === trimmed);
  if (isDuplicate) return null;
  const isFirst = list.length === 0;
  const item: WalletAddressItem = {
    id: `wallet_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
    address: trimmed,
    label: label?.trim() || undefined,
    source,
    isDefault: isFirst,
    addedAt: Date.now(),
    chain,
  };
  const next = list.map((w) => ({ ...w, isDefault: false }));
  next.push(item);
  if (isFirst) item.isDefault = true;
  await setWalletAddresses(next);
  return item;
}

export async function removeWalletAddress(id: string): Promise<void> {
  const list = await getWalletAddresses();
  const removed = list.find((w) => w.id === id);
  let next = list.filter((w) => w.id !== id);
  if (removed?.isDefault && next.length > 0) {
    next = next.map((w, i) => ({ ...w, isDefault: i === 0 }));
  }
  await setWalletAddresses(next);
}

export async function setDefaultWalletAddress(id: string): Promise<void> {
  const list = await getWalletAddresses();
  const next = list.map((w) => ({ ...w, isDefault: w.id === id }));
  await setWalletAddresses(next);
}
