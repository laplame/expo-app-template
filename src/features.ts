import { DISTRIBUTION } from './distribution.generated';

export type Distribution = 'web' | 'play';

/**
 * 'web' = build completo (todas las funciones, incl. cripto). 'play' = build para Google Play,
 * generado por `./build-apk.sh <flavor> play` — sin wallet, saldos, intercambio, LUXAE/USDLXE,
 * smart contract ni referencias a cadenas. El backend y el sitio web no cambian.
 */
export const distribution: Distribution = DISTRIBUTION === 'play' ? 'play' : 'web';

/** Único punto de verdad: todo guard de UI/red relacionado con cripto debe leer esta constante. */
export const FEATURE_CRYPTO = distribution !== 'play';
