import React, { useEffect, useMemo, useState } from 'react';
import { Box, Text, VStack } from '@gluestack-ui/themed';
import FormComponent, { FormField } from './FormComponent';
import { useSettings } from '../context/SettingsContext';
import { useAuth } from '../context/AuthContext';
import { useWalletBalance } from '../context/WalletBalanceContext';
import { getKycForm, setKycForm } from '../services/storage';
import { pushKycCompleteToBackend } from '../services/identitySync';

/** KYC parcial: nombre, teléfono y fecha de nacimiento. No incluye el resto del formulario. */
export function partialKycComplete(form: Record<string, string> | null | undefined): boolean {
  if (!form) return false;
  return Boolean(
    (form.fullName ?? '').trim() && (form.phone ?? '').trim() && (form.dateOfBirth ?? '').trim()
  );
}

/**
 * Pide los tres datos con los que la app ya funcionaba. El KYC largo (documento,
 * dirección, biometría) sigue aparte y no bloquea este paso.
 */
export default function PartialKycForm({
  refreshKey = 0,
  onDone,
}: {
  refreshKey?: number;
  onDone?: () => void;
}) {
  const { language, setUserName } = useSettings();
  const { status, registerFromKyc } = useAuth();
  const { grantThreeFieldsBonus, grantWelcomeBonus } = useWalletBalance();
  const [initial, setInitial] = useState<Record<string, string> | null>(null);

  useEffect(() => {
    let cancelled = false;
    getKycForm().then((data) => {
      if (!cancelled) setInitial(data);
    });
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  const copy =
    language === 'es'
      ? {
          title: 'Tus datos',
          hint: 'Nombre, teléfono y fecha de nacimiento.',
          fullName: 'Nombre completo',
          dateOfBirth: 'Fecha de nacimiento',
          phone: 'Teléfono',
          dobPlaceholder: 'DD/MM/AAAA',
          submit: 'Guardar y continuar',
        }
      : {
          title: 'Your details',
          hint: 'Name, phone and date of birth.',
          fullName: 'Full name',
          dateOfBirth: 'Date of birth',
          phone: 'Phone',
          dobPlaceholder: 'MM/DD/YYYY',
          submit: 'Save and continue',
        };

  const fields: FormField[] = useMemo(
    () => [
      { name: 'fullName', label: copy.fullName, placeholder: copy.fullName, type: 'text', required: true },
      {
        name: 'dateOfBirth',
        label: copy.dateOfBirth,
        placeholder: copy.dobPlaceholder,
        type: 'date',
        required: true,
      },
      { name: 'phone', label: copy.phone, placeholder: copy.phone, type: 'text', required: true },
    ],
    [copy.fullName, copy.dateOfBirth, copy.phone, copy.dobPlaceholder]
  );

  const handleSubmit = async (data: Record<string, string>) => {
    const fullName = data.fullName?.trim() || '';
    const phone = data.phone?.trim() || '';
    const dateOfBirth = data.dateOfBirth?.trim() || '';
    if (!fullName || !phone || !dateOfBirth) return;
    const next = { ...(initial ?? {}), ...data, fullName, phone, dateOfBirth };
    await setKycForm(next);
    setUserName(fullName);
    await grantThreeFieldsBonus();
    await grantWelcomeBonus();
    if (status === 'authenticated') {
      await pushKycCompleteToBackend(true);
    } else {
      const [firstName, ...rest] = fullName.split(/\s+/).filter(Boolean);
      await registerFromKyc({
        firstName: firstName || fullName,
        lastName: rest.join(' ') || undefined,
        phone,
        dateOfBirth,
      });
    }
    onDone?.();
  };

  if (initial === null) return null;

  return (
    <Box width="100%" bg="$white" borderRadius="$lg" borderWidth={1} borderColor="$borderLight200">
      <VStack px="$4" pt="$4" space="xs">
        <Text fontSize="$lg" fontWeight="$bold" color="$textLight900">
          {copy.title}
        </Text>
        <Text fontSize="$sm" color="$textLight600">
          {copy.hint}
        </Text>
      </VStack>
      <FormComponent
        key={`${refreshKey}-${initial.fullName ?? ''}-${initial.phone ?? ''}-${initial.dateOfBirth ?? ''}`}
        fields={fields}
        submitLabel={copy.submit}
        initialValues={initial}
        onSubmit={(data) => {
          void handleSubmit(data);
        }}
      />
    </Box>
  );
}
