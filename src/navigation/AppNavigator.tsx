import React from 'react';
import * as Linking from 'expo-linking';
import {
  DrawerActions,
  NavigationContainer,
  type LinkingOptions,
  type NavigatorScreenParams,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createDrawerNavigator } from '@react-navigation/drawer';
import { Pressable, Text } from '@gluestack-ui/themed';
import { useSettings } from '../context/SettingsContext';
import { useAppTheme } from '../theme/useAppTheme';
import HomeScreen from '../screens/HomeScreen';
import RewardsScreen from '../screens/RewardsScreen';
import NYCScreen from '../screens/NYCScreen';
import SettingsScreen from '../screens/SettingsScreen';
import PromotionsMapScreen from '../screens/PromotionsMapScreen';
import UploadPromotionsScreenGate from '../screens/UploadPromotionsScreenGate';
import DealHunterUploadScreenGate from '../screens/DealHunterUploadScreenGate';
import CryptoMarketingUploadScreen from '../screens/CryptoMarketingUploadScreen';
import ChallengesUploadScreen from '../screens/ChallengesUploadScreen';
import QuickRegisterScreen from '../screens/QuickRegisterScreen';
import DefiDealScreen from '../screens/DefiDealScreen';
import MallOrderScreen from '../screens/MallOrderScreen';
import MonetizationScreen from '../screens/MonetizationScreen';
import InfluencerSearchScreen from '../screens/InfluencerSearchScreen';
import InfluencersListScreen from '../screens/InfluencersListScreen';
import LiveRedemptionsScreen from '../screens/LiveRedemptionsScreen';
import InfluencerMarketplaceScreen from '../screens/InfluencerMarketplaceScreen';
import NetworkP2PScreen from '../screens/NetworkP2PScreen';
import EmailDexScreen from '../screens/EmailDexScreen';
import LoginScreen from '../screens/LoginScreen';
import UserDashboardScreen from '../screens/UserDashboardScreen';
import InfluencerDashboardScreen from '../screens/InfluencerDashboardScreen';
import BusinessDashboardScreen from '../screens/BusinessDashboardScreen';
import DealHunterDashboardScreen from '../screens/DealHunterDashboardScreen';
import SuperuserDashboardScreen from '../screens/SuperuserDashboardScreen';
import InfluencerMyProfileScreen from '../screens/InfluencerMyProfileScreen';
import RouteScreen from '../screens/RouteScreen';
import RedemptionSelfValidationScreen from '../screens/RedemptionSelfValidationScreen';
import RequestPromoCodeScreen from '../screens/RequestPromoCodeScreen';
import MyCouponsScreen from '../screens/MyCouponsScreen';
import CustomDrawerContent from '../components/CustomDrawerContent';
import CryptoScreenGate from '../components/CryptoScreenGate';
import type { InfluencerPlatform } from '../services/influencersApi';

export type RootStackParamList = {
  /** scrollToPromotions: al abrir desde el menú “Cupones”, hace scroll al listado de promociones */
  Home: { scrollToPromotions?: boolean; redeemPromotionId?: string } | undefined;
  /** Pantalla de puntos sin contenido cripto; visible en todos los builds (incl. Play). */
  Rewards: undefined;
  NYC: undefined;
  Settings: undefined;
  RequestPromoCode: undefined;
  MyCoupons: undefined;
  PromotionsMap: { focusPromotionId?: string } | undefined;
  /** Fallback sin tienda BizneAI: el cliente autovalida su canje (GPS por ahora). */
  RedemptionSelfValidation: { qrValue: string; promotionTitle?: string | null };
  UploadPromotions: undefined;
  DealHunterUpload: undefined;
  CryptoMarketingUpload: undefined;
  ChallengesUpload: undefined;
  QuickRegister: undefined;
  DefiDeal: undefined;
  MallOrder: undefined;
  Monetization: undefined;
  InfluencerSearch: {
    initialQuery?: string;
    platform?: InfluencerPlatform;
    imageUri?: string;
  };
  InfluencersList: undefined;
  LiveRedemptions: undefined;
  InfluencerMarketplace: undefined;
  NetworkP2P: undefined;
  EmailDex: undefined;
  Login: undefined;
  UserDashboard: undefined;
  InfluencerDashboard: undefined;
  BusinessDashboard: undefined;
  DealHunterDashboard: undefined;
  SuperuserDashboard: undefined;
  InfluencerMyProfile: undefined;
  /** Experience Seeker. ref = código de atribución del influencer (?ref= en el link compartido). */
  Route: { slug: string; ref?: string };
};

const Stack = createNativeStackNavigator<RootStackParamList>();
const Drawer = createDrawerNavigator();

/** El Drawer real solo tiene una pantalla ("MainStack") que envuelve todo el Stack. */
type RootDrawerParamList = {
  MainStack: NavigatorScreenParams<RootStackParamList>;
};

function GatedCryptoMarketingUploadScreen() {
  return (
    <CryptoScreenGate>
      <CryptoMarketingUploadScreen />
    </CryptoScreenGate>
  );
}

function GatedDefiDealScreen() {
  return (
    <CryptoScreenGate>
      <DefiDealScreen />
    </CryptoScreenGate>
  );
}

function StackNavigator() {
  const { language } = useSettings();
  const theme = useAppTheme();
  return (
    <Stack.Navigator
      initialRouteName="Home"
      screenListeners={({ navigation }) => ({
        focus: () => {
          navigation.getParent()?.dispatch(DrawerActions.closeDrawer());
        },
      })}
      screenOptions={({ navigation }) => ({
        headerStyle: {
          backgroundColor: theme.brand,
        },
        headerTintColor: '#fff',  // White text
        headerTitleStyle: {
          fontWeight: 'bold',
        },
        headerLeft: () => (
          <Pressable
            onPress={() => navigation.getParent()?.dispatch(DrawerActions.openDrawer())}
            px="$4"
            py="$2"
            $pressed={{ opacity: 0.7 }}
          >
            <Text color="$white" fontSize="$xl" fontWeight="$bold">
              ☰
            </Text>
          </Pressable>
        ),
      })}
    >
      <Stack.Screen 
        name="Home" 
        component={HomeScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="Rewards"
        component={RewardsScreen}
        options={{ title: language === 'es' ? 'Recompensas' : 'Rewards' }}
      />
      <Stack.Screen
        name="NYC"
        component={NYCScreen}
        options={{ title: 'NYC' }}
      />
      <Stack.Screen
        name="RequestPromoCode"
        component={RequestPromoCodeScreen}
        options={{ title: language === 'es' ? 'Pedir código de promo' : 'Get promo code' }}
      />
      <Stack.Screen
        name="MyCoupons"
        component={MyCouponsScreen}
        options={{ title: language === 'es' ? 'Mis cupones' : 'My coupons' }}
      />
      <Stack.Screen 
        name="Settings" 
        component={SettingsScreen}
        options={{ title: 'Settings' }}
      />
      <Stack.Screen
        name="PromotionsMap"
        component={PromotionsMapScreen}
        options={{ title: 'Coupons & Promotions' }}
      />
      <Stack.Screen
        name="RedemptionSelfValidation"
        component={RedemptionSelfValidationScreen}
        options={{ title: language === 'es' ? 'Validar canje' : 'Validate redemption' }}
      />
      <Stack.Screen
        name="UploadPromotions"
        component={UploadPromotionsScreenGate}
        options={{ title: 'Upload promotion' }}
      />
      <Stack.Screen
        name="DealHunterUpload"
        component={DealHunterUploadScreenGate}
        options={{
          title: language === 'es' ? 'Agregar tienda y cupón' : 'Add store & coupon',
        }}
      />
      <Stack.Screen
        name="CryptoMarketingUpload"
        component={GatedCryptoMarketingUploadScreen}
        options={{
          title: 'CryptoMarketing',
        }}
      />
      <Stack.Screen
        name="ChallengesUpload"
        component={ChallengesUploadScreen}
        options={{
          title: language === 'es' ? 'Retos y rutas' : 'Challenges and routes',
        }}
      />
      <Stack.Screen 
        name="QuickRegister" 
        component={QuickRegisterScreen}
        options={{ title: 'Sign up' }}
      />
      <Stack.Screen
        name="DefiDeal"
        component={GatedDefiDealScreen}
        options={{ title: 'Defi.Deal' }}
      />
      <Stack.Screen 
        name="MallOrder" 
        component={MallOrderScreen}
        options={{ title: language === 'es' ? 'Tiendas' : 'Stores' }}
      />
      <Stack.Screen
        name="Monetization"
        component={MonetizationScreen}
        options={{
          title: language === 'es' ? 'Monetización' : 'Monetization',
        }}
      />
      <Stack.Screen
        name="InfluencerSearch"
        component={InfluencerSearchScreen}
        options={{
          title: language === 'es' ? 'Buscar influencer' : 'Search influencer',
        }}
      />
      <Stack.Screen 
        name="InfluencersList" 
        component={InfluencersListScreen}
        options={{ title: language === 'es' ? 'Influencers' : 'Influencers' }}
      />
      <Stack.Screen
        name="InfluencerMyProfile"
        component={InfluencerMyProfileScreen}
        options={{
          title: language === 'es' ? 'Mi perfil' : 'My profile',
        }}
      />
      <Stack.Screen
        name="LiveRedemptions"
        component={LiveRedemptionsScreen}
        options={{
          title: language === 'es' ? 'Redenciones en vivo' : 'Live redemptions',
        }}
      />
      <Stack.Screen
        name="InfluencerMarketplace"
        component={InfluencerMarketplaceScreen}
        options={{
          title: language === 'es' ? 'Promociones para aplicar' : 'Promotions to apply',
        }}
      />
      <Stack.Screen
        name="NetworkP2P"
        component={NetworkP2PScreen}
        options={{
          headerShown: false,
          title: language === 'es' ? 'Social Layer' : 'Social Layer',
        }}
      />
      <Stack.Screen
        name="EmailDex"
        component={EmailDexScreen}
        options={{
          headerShown: false,
          title: 'E-mailDex',
        }}
      />
      <Stack.Screen
        name="Login"
        component={LoginScreen}
        options={{
          title: language === 'es' ? 'Iniciar sesión' : 'Sign in',
        }}
      />
      <Stack.Screen
        name="UserDashboard"
        component={UserDashboardScreen}
        options={{
          title: language === 'es' ? 'Panel usuario' : 'User panel',
        }}
      />
      <Stack.Screen
        name="InfluencerDashboard"
        component={InfluencerDashboardScreen}
        options={{
          title: language === 'es' ? 'Panel influencer' : 'Influencer panel',
        }}
      />
      <Stack.Screen
        name="BusinessDashboard"
        component={BusinessDashboardScreen}
        options={{
          title: language === 'es' ? 'Panel negocio' : 'Business panel',
        }}
      />
      <Stack.Screen
        name="DealHunterDashboard"
        component={DealHunterDashboardScreen}
        options={{
          title: language === 'es' ? 'Panel cazador de ofertas' : 'Deal hunter panel',
        }}
      />
      <Stack.Screen
        name="SuperuserDashboard"
        component={SuperuserDashboardScreen}
        options={{
          title: language === 'es' ? 'Panel superusuario' : 'Superuser panel',
        }}
      />
      <Stack.Screen
        name="Route"
        component={RouteScreen}
        options={{
          title: language === 'es' ? 'Ruta' : 'Route',
        }}
      />
    </Stack.Navigator>
  );
}

/**
 * Deep linking: damecodigo://ruta/:slug y https://{www.}damecodigo.com/ruta/:slug o
 * https://{www.}link4deal.com/ruta/:slug via App Links/Universal Links. El query ?ref= viaja tal cual a RouteScreen como
 * route.params.ref — es el código de atribución del influencer para esa ruta.
 * Solo se mapea explícitamente Route; el resto de pantallas no participa de deep
 * linking todavía.
 */
const linking: LinkingOptions<RootDrawerParamList> = {
  prefixes: [
    Linking.createURL('/'),
    'https://www.damecodigo.com',
    'https://damecodigo.com',
    'https://www.link4deal.com',
    'https://link4deal.com',
  ],
  config: {
    screens: {
      MainStack: {
        screens: {
          Route: 'ruta/:slug',
        },
      },
    },
  },
};

export default function AppNavigator() {
  return (
    <NavigationContainer linking={linking}>
      <Drawer.Navigator
        drawerContent={(props) => <CustomDrawerContent {...props} />}
        screenOptions={{
          // TODO: MODIFY - Customize drawer behavior
          drawerType: 'front',  // Options: 'front' | 'back' | 'slide' | 'permanent'
          drawerStyle: {
            width: 280,  // TODO: MODIFY - Adjust drawer width (default: 280px)
          },
          headerShown: false,  // TODO: MODIFY - Set to true if you want drawer header
        }}
      >
        <Drawer.Screen 
          name="MainStack" 
          component={StackNavigator}
          options={{ drawerLabel: 'Main' }}
        />
      </Drawer.Navigator>
    </NavigationContainer>
  );
}

