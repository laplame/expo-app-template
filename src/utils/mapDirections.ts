import { Linking, Platform } from 'react-native';

/** Abre direcciones en Apple Maps (iOS) o Google Maps (Android/resto) hacia lat/lng. */
export function openDirectionsTo(lat: number, lng: number, origin?: { lat: number; lng: number } | null): void {
  const dest = `${lat},${lng}`;
  let url: string;
  if (Platform.OS === 'ios') {
    // Apple Maps: daddr = destino; sin saddr usa ubicación actual.
    url = `maps://app?daddr=${dest}`;
  } else {
    const params = new URLSearchParams({ api: '1', destination: dest, travelmode: 'driving' });
    if (origin) params.set('origin', `${origin.lat},${origin.lng}`);
    url = `https://www.google.com/maps/dir/?${params.toString()}`;
  }
  void Linking.openURL(url);
}
