/**
 * Monetización: panel del influencer cuando la cuenta tiene ese rol.
 */
import React from 'react';
import { Box, Text, Button, ButtonText } from '@gluestack-ui/themed';
import { StatusBar } from 'expo-status-bar';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSettings } from '../context/SettingsContext';
import { useBrandTheme } from '../theme/useBrandTheme';
import { useAuth } from '../context/AuthContext';
import InfluencerIdentityScreen from './InfluencerIdentityScreen';
import RoleGate from '../components/RoleGate';
import type { RootStackParamList } from '../navigation/AppNavigator';

export default function MonetizationScreen() {
  const { language } = useSettings();
  const { brand, colors: themeColors } = useBrandTheme();
  const { status, hasPermission } = useAuth();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const showPanel =
    status === 'authenticated' && hasPermission('influencer_dashboard');

  return (
    <Box flex={1} bg={themeColors.bg}>
      <StatusBar style="dark" />
      {showPanel ? (
        <RoleGate permission="influencer_dashboard" showFallback={false}>
          <InfluencerIdentityScreen embedded />
        </RoleGate>
      ) : (
        <Box flex={1} px="$6" py="$10" justifyContent="center">
          <Text fontSize="$lg" fontWeight="$bold" color="$textLight900" mb="$2">
            {language === 'es' ? 'Modo influencer' : 'Influencer mode'}
          </Text>
          <Text fontSize="$sm" color="$textLight700" lineHeight="$md" mb="$4">
            {language === 'es'
              ? 'Pega el enlace de tu perfil en Influencers y votar. Con eso se activan las promociones y las redenciones.'
              : 'Paste your profile link in Influencers & Vote. That turns on promotions and redemptions.'}
          </Text>
          <Button size="lg" bg={brand} onPress={() => navigation.navigate('InfluencersList')}>
            <ButtonText>{language === 'es' ? 'Influencers y votar' : 'Influencers & Vote'}</ButtonText>
          </Button>
        </Box>
      )}
    </Box>
  );
}
