/**
 * Campo "Tienda" con buscador: autocompleta contra /api/brands/search (nombre + sucursales con
 * GPS) y, si no hay match, permite dar de alta la tienda al vuelo con la ubicación actual
 * (POST /api/brands/quick). Usado en CryptoMarketingUploadScreen.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  quickCreateStore,
  searchStores,
  sucursalCoords,
  type StorePickerOption,
} from '../services/brandsApi';

export interface StoreSelection {
  brandId?: string;
  name: string;
  city?: string;
  address?: string;
  lat?: number;
  lng?: number;
  /** Shop ID real de BizneAI — si viene, el backend pide autorización al negocio antes de activar la promo. */
  bizneShopId?: string;
}

function formatOptionLabel(opt: StorePickerOption, es: boolean): string {
  const branch = opt.sucursal?.name || opt.sucursal?.city;
  if (branch) return `${opt.companyName} — ${branch}`;
  return opt.companyName;
}

export default function StoreSearchField({
  value,
  onSelect,
  brand,
  coords,
  influencerId,
  language,
}: {
  value: string;
  onSelect: (selection: StoreSelection) => void;
  brand: string;
  coords: { lat: number; lng: number } | null;
  influencerId?: string;
  language: 'es' | 'en';
}) {
  const es = language === 'es';
  const [query, setQuery] = useState(value);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [options, setOptions] = useState<StorePickerOption[]>([]);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => setQuery(value), [value]);

  const copy = es
    ? {
        placeholder: 'Tienda (buscar o escribir)',
        searching: 'Buscando…',
        noResults: 'Sin resultados',
        useAsNew: (q: string) => `Usar “${q}” como nueva tienda aquí`,
        needGps: 'Obtén el GPS antes de crear una tienda nueva.',
        creating: 'Creando tienda…',
        bizneBadge: 'BizneAI',
        bizneAlertTitle: 'Tienda de BizneAI',
        bizneAlertBody:
          'Esta tienda está registrada en BizneAI. Se le pedirá autorización al negocio desde su app antes de que la promoción quede activa.',
        ok: 'Entendido',
      }
    : {
        placeholder: 'Store (search or type)',
        searching: 'Searching…',
        noResults: 'No results',
        useAsNew: (q: string) => `Use "${q}" as a new store here`,
        needGps: 'Get the GPS before creating a new store.',
        creating: 'Creating store…',
        bizneBadge: 'BizneAI',
        bizneAlertTitle: 'BizneAI store',
        bizneAlertBody:
          'This store is registered on BizneAI. The business will be asked to authorize it from their own app before the promotion goes live.',
        ok: 'Got it',
      };

  const runSearch = (text: string) => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      if (!text.trim() && !coords) {
        setOptions([]);
        return;
      }
      setLoading(true);
      const result = await searchStores(text, coords);
      setLoading(false);
      setOptions(result.ok ? result.data ?? [] : []);
    }, 300);
  };

  const handleChangeText = (text: string) => {
    setQuery(text);
    setOpen(true);
    onSelect({ name: text });
    runSearch(text);
  };

  const pickOption = (opt: StorePickerOption) => {
    const point = sucursalCoords(opt.sucursal);
    setQuery(opt.companyName);
    setOpen(false);
    onSelect({
      brandId: opt.brandId,
      name: opt.companyName,
      city: opt.sucursal?.city,
      address: opt.sucursal?.address,
      lat: point?.lat,
      lng: point?.lng,
      bizneShopId: opt.source === 'bizneai' ? opt.bizneShopId : undefined,
    });
    if (opt.source === 'bizneai') {
      Alert.alert(copy.bizneAlertTitle, copy.bizneAlertBody);
    }
  };

  const createHere = async () => {
    const name = query.trim();
    if (!name) return;
    if (!coords) {
      onSelect({ name });
      setOpen(false);
      return;
    }
    setCreating(true);
    const result = await quickCreateStore({
      companyName: name,
      lat: coords.lat,
      lng: coords.lng,
      influencerId,
    });
    setCreating(false);
    if (result.ok && result.option) {
      pickOption(result.option);
    } else {
      // Sin backend o error de red: deja el nombre escrito a mano, no bloquea el flujo.
      setOpen(false);
    }
  };

  const showCreateRow = query.trim().length >= 2 && !loading;

  return (
    <View style={styles.wrap}>
      <TextInput
        value={query}
        onChangeText={handleChangeText}
        onFocus={() => setOpen(true)}
        placeholder={copy.placeholder}
        placeholderTextColor="#8b9098"
        style={styles.input}
      />
      {open ? (
        <View style={styles.dropdown}>
          {loading ? (
            <View style={styles.row}>
              <ActivityIndicator size="small" color={brand} />
              <Text style={styles.rowText}>{copy.searching}</Text>
            </View>
          ) : (
            <>
              {options.map((opt, idx) => (
                <Pressable
                  key={`${opt.brandId}-${opt.sucursal?._id ?? idx}`}
                  style={styles.row}
                  onPress={() => pickOption(opt)}
                >
                  <Text style={styles.rowText}>{formatOptionLabel(opt, es)}</Text>
                  {opt.source === 'bizneai' ? (
                    <View style={[styles.badge, { borderColor: brand }]}>
                      <Text style={[styles.badgeText, { color: brand }]}>{copy.bizneBadge}</Text>
                    </View>
                  ) : null}
                </Pressable>
              ))}
              {!options.length ? <Text style={styles.empty}>{copy.noResults}</Text> : null}
              {showCreateRow ? (
                <Pressable style={styles.row} onPress={() => void createHere()} disabled={creating}>
                  {creating ? (
                    <ActivityIndicator size="small" color={brand} />
                  ) : (
                    <Text style={[styles.rowText, { color: brand, fontWeight: '600' }]}>
                      {copy.useAsNew(query.trim())}
                    </Text>
                  )}
                </Pressable>
              ) : null}
              {!coords ? <Text style={styles.hint}>{copy.needGps}</Text> : null}
            </>
          )}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 10 },
  input: {
    borderWidth: 1,
    borderColor: '#d5d8de',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: '#141414',
    backgroundColor: '#fafafa',
  },
  dropdown: {
    borderWidth: 1,
    borderColor: '#d5d8de',
    borderRadius: 12,
    marginTop: 4,
    backgroundColor: '#fff',
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#e5e7eb',
  },
  rowText: { fontSize: 14, color: '#141414', flex: 1 },
  empty: { paddingHorizontal: 14, paddingVertical: 10, fontSize: 13, color: '#8b9098' },
  hint: { paddingHorizontal: 14, paddingVertical: 8, fontSize: 12, color: '#b4521c' },
  badge: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  badgeText: { fontSize: 10, fontWeight: '700' },
});
