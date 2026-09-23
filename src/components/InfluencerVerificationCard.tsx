import React, { useState } from 'react';
import { ActivityIndicator, Alert, Image } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Box, Text, VStack, HStack, Button, ButtonText, Input, InputField } from '@gluestack-ui/themed';
import { uploadInfluencerVerificationScreenshot } from '../services/influencersApi';

type Props = {
  language: 'es' | 'en';
  brand: string;
  accessToken: string | null;
  identityVerificationStatus?: 'pending' | 'approved' | 'rejected';
  onSubmitted?: () => void;
};

export default function InfluencerVerificationCard({
  language,
  brand,
  accessToken,
  identityVerificationStatus,
  onSubmitted,
}: Props) {
  const [profileUrl, setProfileUrl] = useState('');
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<'match' | 'no-match' | 'unknown' | null>(null);

  const strings =
    language === 'es'
      ? {
          title: 'Verifica tu identidad',
          hint:
            'Para activar tu panel, comparte la dirección (URL) de tu perfil y una captura donde se vea tu link de DameCodigo en la bio.',
          urlLabel: 'Dirección de tu perfil',
          urlPlaceholder: 'https://www.tiktok.com/@tu_usuario',
          pickImage: 'Elegir captura de pantalla',
          changeImage: 'Cambiar captura',
          example: 'Debe verse tu bio con el link tipo damecodigo.com/influencer/tu-slug',
          submit: 'Enviar para verificación',
          submitting: 'Enviando…',
          galleryPermission: 'Permiso de galería requerido',
          missingUrl: 'Ingresa la dirección de tu perfil',
          missingImage: 'Elige una captura de pantalla',
          matchOk: '✓ Encontramos tu link de DameCodigo en la captura. Tu solicitud quedó en revisión.',
          matchWarn:
            'No pudimos confirmar automáticamente tu link en la imagen. Tu solicitud fue enviada igual — un admin la revisará.',
          matchUnknown: 'Tu solicitud fue enviada a revisión.',
          error: 'No se pudo enviar. Intenta de nuevo.',
          alreadyPending: 'Ya enviaste tu evidencia — está en revisión.',
          rejectedHint: 'Tu verificación anterior fue rechazada. Vuelve a intentarlo con una captura más clara.',
        }
      : {
          title: 'Verify your identity',
          hint:
            'To activate your panel, share your profile address (URL) and a screenshot showing your DameCodigo link in your bio.',
          urlLabel: 'Your profile address',
          urlPlaceholder: 'https://www.tiktok.com/@your_username',
          pickImage: 'Choose screenshot',
          changeImage: 'Change screenshot',
          example: 'Your bio should show a link like damecodigo.com/influencer/your-slug',
          submit: 'Submit for verification',
          submitting: 'Submitting…',
          galleryPermission: 'Gallery permission required',
          missingUrl: 'Enter your profile address',
          missingImage: 'Choose a screenshot',
          matchOk: '✓ We found your DameCodigo link in the screenshot. Your request is under review.',
          matchWarn:
            "We couldn't automatically confirm your link in the image. Your request was submitted anyway — an admin will review it.",
          matchUnknown: 'Your request was submitted for review.',
          error: 'Could not submit. Please try again.',
          alreadyPending: 'You already submitted your evidence — it is under review.',
          rejectedHint: 'Your previous verification was rejected. Try again with a clearer screenshot.',
        };

  if (identityVerificationStatus === 'approved') return null;

  const pickImage = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert(strings.title, strings.galleryPermission);
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: (ImagePicker as any).MediaTypeOptions?.Images ?? ['images'],
      allowsEditing: false,
      quality: 0.8,
    });
    if (!res.canceled && res.assets?.[0]) {
      setImageUri(res.assets[0].uri);
      setResult(null);
    }
  };

  const handleSubmit = async () => {
    const url = profileUrl.trim();
    if (!url) {
      Alert.alert(strings.title, strings.missingUrl);
      return;
    }
    if (!imageUri) {
      Alert.alert(strings.title, strings.missingImage);
      return;
    }
    if (!accessToken) return;

    setSubmitting(true);
    setResult(null);
    const res = await uploadInfluencerVerificationScreenshot(
      { uri: imageUri, name: 'verification.jpg', type: 'image/jpeg' },
      url,
      accessToken
    );
    setSubmitting(false);

    if (!res.ok) {
      Alert.alert(strings.title, res.error ?? strings.error);
      return;
    }
    setResult(res.ocrMatch === true ? 'match' : res.ocrMatch === false ? 'no-match' : 'unknown');
    onSubmitted?.();
  };

  return (
    <Box bg="$white" borderRadius="$xl" p="$4" mb="$4" borderWidth={1} borderColor="$borderLight200">
      <Text fontSize="$md" fontWeight="$bold" color={brand} mb="$1">
        {strings.title}
      </Text>
      <Text fontSize="$sm" color="$textLight600" lineHeight="$md" mb="$3">
        {identityVerificationStatus === 'rejected' ? strings.rejectedHint : strings.hint}
      </Text>

      {identityVerificationStatus === 'pending' ? (
        <Box bg="#fef3c7" borderRadius="$md" p="$3" mb="$3" borderWidth={1} borderColor="#fcd34d">
          <Text fontSize="$sm" color="#92400e">
            {strings.alreadyPending}
          </Text>
        </Box>
      ) : null}

      <VStack space="sm">
        <Text fontSize="$xs" fontWeight="$semibold" color="$textLight700">
          {strings.urlLabel}
        </Text>
        <Input variant="outline" size="md" borderColor="$borderLight300">
          <InputField
            placeholder={strings.urlPlaceholder}
            value={profileUrl}
            onChangeText={setProfileUrl}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
          />
        </Input>

        <Button size="md" variant="outline" borderColor={brand} onPress={pickImage} mt="$2">
          <ButtonText color={brand}>{imageUri ? strings.changeImage : strings.pickImage}</ButtonText>
        </Button>
        <Text fontSize="$2xs" color="$textLight500">
          {strings.example}
        </Text>

        {imageUri ? (
          <Image source={{ uri: imageUri }} style={{ width: '100%', height: 180, borderRadius: 10, marginTop: 4 }} resizeMode="cover" />
        ) : null}

        {result === 'match' ? (
          <Box bg="#dcfce7" borderRadius="$md" p="$3" borderWidth={1} borderColor="#86efac">
            <Text fontSize="$sm" color="#166534">
              {strings.matchOk}
            </Text>
          </Box>
        ) : result === 'no-match' ? (
          <Box bg="#fef3c7" borderRadius="$md" p="$3" borderWidth={1} borderColor="#fcd34d">
            <Text fontSize="$sm" color="#92400e">
              {strings.matchWarn}
            </Text>
          </Box>
        ) : result === 'unknown' ? (
          <Box bg="#e0f2fe" borderRadius="$md" p="$3" borderWidth={1} borderColor="#7dd3fc">
            <Text fontSize="$sm" color="#075985">
              {strings.matchUnknown}
            </Text>
          </Box>
        ) : null}

        <Button size="md" bg={brand} onPress={handleSubmit} isDisabled={submitting} mt="$1">
          {submitting ? (
            <HStack space="sm" alignItems="center">
              <ActivityIndicator color="#fff" size="small" />
              <ButtonText>{strings.submitting}</ButtonText>
            </HStack>
          ) : (
            <ButtonText>{strings.submit}</ButtonText>
          )}
        </Button>
      </VStack>
    </Box>
  );
}
