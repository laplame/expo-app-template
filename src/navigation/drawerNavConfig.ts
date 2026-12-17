import type { RootStackParamList } from '../navigation/AppNavigator';
import type { AuthPermission } from '../types/authRoles';
import { FEATURE_CRYPTO } from '../features';

export type DrawerNavItem = {
  id: string;
  titleEn: string;
  titleEs: string;
  screen: keyof RootStackParamList;
  params?: RootStackParamList[keyof RootStackParamList];
  icon?: string;
  /** Permiso requerido; omitir = visible para todos (incl. invitados). */
  permission?: AuthPermission;
  /** Si true, solo visible con sesión JWT. */
  requiresAuth?: boolean;
  /**
   * `influencer`: visible solo cuando hay un perfil vinculado en Influencers y votar.
   * Sigue aplicando el permiso del ítem.
   */
  audience?: 'coupons' | 'influencer';
  /** true = pantalla de wallet/cripto; oculta en el build de Play (features.FEATURE_CRYPTO). */
  requiresCrypto?: boolean;
};

export const DRAWER_NAV_ITEMS: DrawerNavItem[] = [
  // 'dash-user' (Panel usuario → UserDashboard) se quitó del menú: solo eran 2 tarjetas
  // (saldo LUXAE, estado KYC) ya visibles en Home/NYC, y 4 botones a pantallas que ya están
  // listadas por separado en este mismo drawer (Home, NYC, Rewards, InfluencersList). La
  // pantalla y la ruta siguen en el código por si se quiere reusar más adelante.
  { id: '1', titleEn: 'Home', titleEs: 'Inicio', screen: 'Home', icon: '🏠', permission: 'home' },
  { id: '1b', titleEn: 'Coupons', titleEs: 'Cupones', screen: 'Home', params: { scrollToPromotions: true }, icon: '🎟️', permission: 'home' },
  { id: '1c', titleEn: 'Get promo code', titleEs: 'Pedir código de promo', screen: 'RequestPromoCode', icon: '📸', permission: 'home' },
  { id: '2', titleEn: 'Mall & Order', titleEs: 'Tienda · Pedir', screen: 'MallOrder', icon: '🛒', permission: 'home' },
  // Antes había dos entradas ("Tus puntos" → Wallet y "Recompensas" → Rewards) que mostraban
  // exactamente la misma información (mismo saldo, mismo historial). Se dejó solo esta, visible
  // en todos los builds (sin el gate de cripto que tenía "Tus puntos").
  { id: '3b', titleEn: 'Rewards', titleEs: 'Recompensas', screen: 'Rewards', icon: '🏆', permission: 'wallet' },
  { id: '4', titleEn: 'Defi.Deal', titleEs: 'Defi.Deal', screen: 'DefiDeal', icon: '📖', permission: 'home', audience: 'influencer', requiresCrypto: true },
  { id: '5', titleEn: 'Promotions geocaching', titleEs: 'Geocaching de promociones', screen: 'PromotionsMap', icon: '📍', permission: 'promotions_map' },
  {
    id: '5b',
    titleEn: 'Challenges and routes',
    titleEs: 'Retos y rutas',
    screen: 'ChallengesUpload',
    icon: '🗺️',
    permission: 'home',
    audience: 'influencer',
  },
  { id: '6', titleEn: 'Sign up', titleEs: 'Darse de alta', screen: 'NYC', icon: '🆔', permission: 'kyc' },
  { id: '7', titleEn: 'Upload promotion', titleEs: 'Subir promoción', screen: 'UploadPromotions', icon: '📤', permission: 'upload_promotions', audience: 'influencer' },
  {
    id: '7cm',
    titleEn: 'CryptoMarketing',
    titleEs: 'CryptoMarketing',
    screen: 'CryptoMarketingUpload',
    icon: '📣',
    permission: 'home',
    audience: 'influencer',
    requiresCrypto: true,
  },
  { id: '8', titleEn: 'Influencers & Vote', titleEs: 'Influencers y votar', screen: 'InfluencersList', icon: '⭐', permission: 'influencers_feed' },
  {
    id: '8profile',
    titleEn: 'My profile',
    titleEs: 'Mi perfil',
    screen: 'InfluencerMyProfile',
    icon: '👤',
    permission: 'home',
    audience: 'influencer',
  },
  {
    id: '8live',
    titleEn: 'Live redemptions',
    titleEs: 'Redenciones en vivo',
    screen: 'LiveRedemptions',
    icon: '🟢',
    permission: 'home',
    audience: 'influencer',
  },
  {
    id: '8mkt',
    titleEn: 'Promotions to apply',
    titleEs: 'Promociones para aplicar',
    screen: 'InfluencerMarketplace',
    icon: '🛍️',
    permission: 'home',
    audience: 'influencer',
  },
  {
    id: '8inf',
    titleEn: 'Influencer panel',
    titleEs: 'Panel influencer',
    screen: 'InfluencerDashboard',
    icon: '🎬',
    permission: 'influencer_dashboard',
    audience: 'influencer',
  },
  {
    id: '8biz',
    titleEn: 'Business panel',
    titleEs: 'Panel negocio',
    screen: 'BusinessDashboard',
    icon: '🏪',
    // kyb (no upload_promotions): los influencers también suben promociones, pero el panel
    // de negocio es solo para negocio/superusuario.
    permission: 'kyb',
    audience: 'influencer',
  },
  {
    id: '8dh',
    titleEn: 'Deal hunter panel',
    titleEs: 'Panel cazador de ofertas',
    screen: 'DealHunterDashboard',
    icon: '🧭',
    permission: 'deal_hunter_dashboard',
  },
  {
    id: '8dhup',
    titleEn: 'Add store & coupon',
    titleEs: 'Agregar tienda y cupón',
    screen: 'DealHunterUpload',
    icon: '🏷️',
    permission: 'deal_hunter_dashboard',
  },
  {
    id: '8admin',
    titleEn: 'Superuser panel',
    titleEs: 'Panel superusuario',
    screen: 'SuperuserDashboard',
    icon: '🛡️',
    permission: 'admin_crm',
    audience: 'influencer',
  },
  {
    id: '8b',
    titleEn: 'Monetization',
    titleEs: 'Monetización',
    screen: 'Monetization',
    icon: '💰',
    // Visible desde el principio, incluso sin perfil de influencer vinculado:
    // MonetizationScreen ya resuelve internamente (hasPermission('influencer_dashboard'))
    // si muestra el panel de influencer o la pantalla de onboarding para vincular el perfil.
    permission: 'home',
  },
  { id: '8p2p', titleEn: 'Social Layer', titleEs: 'Social Layer', screen: 'NetworkP2P', icon: '📡', permission: 'home' },
  { id: '9', titleEn: 'Settings', titleEs: 'Configuración', screen: 'Settings', icon: '⚙️', permission: 'settings' },
];

export function filterDrawerItems(
  items: DrawerNavItem[],
  opts: {
    hasPermission: (p: AuthPermission) => boolean;
    isAuthenticated: boolean;
    influencerMode: boolean;
  }
): DrawerNavItem[] {
  return items.filter((item) => {
    if (item.requiresCrypto && !FEATURE_CRYPTO) return false;
    if (item.audience === 'influencer' && !opts.influencerMode) return false;
    if (item.requiresAuth && !opts.isAuthenticated) return false;
    if (item.permission && !opts.hasPermission(item.permission)) return false;
    return true;
  });
}
