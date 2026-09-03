/**
 * Fuente canónica: app/dameCodigo/src/services/offlinePaymentAuthCore.ts
 * Regenerar copias con: node app/dameCodigo/scripts/sync-offline-auth-core.mjs
 *
 * Núcleo de la autorización de pago offline (§3 del diseño de arquitectura,
 * Fase 3): firma EIP-712 del consumidor, verificación local (sin red),
 * co-firma de atestación (consumidor + BizneAI/POS), y las reglas de
 * mitigación de doble gasto (límite de monto, nonce, ventana de sync).
 *
 * Depende directamente de `ethers` (v6) — a diferencia de merkleCore.ts,
 * que inyecta el hash SHA-256 para no depender de ninguna librería, EIP-712
 * ya es un estándar formal con la misma implementación determinística en
 * cualquier plataforma que use `ethers`, así que no hace falta esa
 * indirección aquí. Las 3 plataformas que consumen este archivo (Android,
 * Desktop, DameCodigo) ya tienen `ethers` como dependencia.
 *
 * NO incluye: broadcast on-chain real (depende de que la Fase 2 —
 * BizneAIBlockAnchor — esté desplegada y fondeada), ni wiring a ninguna
 * pantalla de checkout todavía. Ver docs/PHASE_3_STATUS.md.
 */
import {
  getAddress,
  verifyTypedData,
  TypedDataEncoder,
  type TypedDataDomain,
  type TypedDataField,
} from 'ethers';

/** Firma mínima de un signer que puede producir un EIP-712 typed-data signature (ethers Wallet/Signer). */
export interface TypedDataSigner {
  signTypedData(
    domain: TypedDataDomain,
    types: Record<string, TypedDataField[]>,
    value: Record<string, unknown>
  ): Promise<string>;
}

export const OFFLINE_PAYMENT_AUTH_FORMAT_VERSION = 'v1';

// ---------------------------------------------------------------------------
// 1. Autorización del consumidor (EIP-712)
// ---------------------------------------------------------------------------

export interface OfflinePaymentAuthorizationMessage {
  /** Wallet del consumidor que autoriza el pago (checksummed). */
  payer: string;
  /** Dirección de cobro del comercio — hoy la wallet Polygon plana generada
   * por BizneAI para ese shopId; en Fase 4 podría ser una dirección stealth
   * derivada sin que este esquema cambie. */
  merchant: string;
  shopId: string;
  /** Monto en unidades mínimas de `currency`, como string decimal (evita
   * errores de precisión de punto flotante en JSON). */
  amount: string;
  currency: 'USDLXE' | 'MXN' | 'USD';
  /** Nonce único por `payer` — un mismo nonce no puede reutilizarse jamás
   * (ver isNonceUsed). Como string decimal (uint256 en el typed data). */
  nonce: string;
  /** Id del dispositivo POS que va a verificar/atestiguar esta autorización. */
  deviceId: string;
  /** Unix seconds. */
  issuedAt: number;
  /** Unix seconds — ventana de validez; pasado este momento, la
   * autorización ya no puede atestiguarse (ver checkAuthorizationNotExpired). */
  expiresAt: number;
}

const OFFLINE_PAYMENT_AUTH_TYPE = [
  { name: 'payer', type: 'address' },
  { name: 'merchant', type: 'address' },
  { name: 'shopId', type: 'string' },
  { name: 'amount', type: 'uint256' },
  { name: 'currency', type: 'string' },
  { name: 'nonce', type: 'uint256' },
  { name: 'deviceId', type: 'string' },
  { name: 'issuedAt', type: 'uint256' },
  { name: 'expiresAt', type: 'uint256' },
] as const;

/**
 * Dominio EIP-712. Sin `verifyingContract` a propósito: no existe todavía
 * un contrato que verifique estas firmas on-chain (eso es liquidación real,
 * fuera de esta fase) — la verificación hoy es 100% local, off-chain, en el
 * propio POS. Si en el futuro se agrega un contrato verificador, agregar
 * `verifyingContract` aquí sería un cambio de dominio que invalida firmas
 * viejas — igual de "solo hacia adelante" que el versionado de merkleCore.
 */
export function buildOfflinePaymentDomain(chainId: number): TypedDataDomain {
  return {
    name: 'BizneAI Offline Payment',
    version: OFFLINE_PAYMENT_AUTH_FORMAT_VERSION,
    chainId,
  };
}

function authorizationMessageToTypedValue(message: OfflinePaymentAuthorizationMessage): Record<string, unknown> {
  return {
    payer: getAddress(message.payer),
    merchant: getAddress(message.merchant),
    shopId: message.shopId,
    amount: BigInt(message.amount),
    currency: message.currency,
    nonce: BigInt(message.nonce),
    deviceId: message.deviceId,
    issuedAt: BigInt(message.issuedAt),
    expiresAt: BigInt(message.expiresAt),
  };
}

export function buildOfflinePaymentTypedData(chainId: number, message: OfflinePaymentAuthorizationMessage) {
  return {
    domain: buildOfflinePaymentDomain(chainId),
    types: { OfflinePaymentAuthorization: OFFLINE_PAYMENT_AUTH_TYPE as unknown as TypedDataField[] },
    primaryType: 'OfflinePaymentAuthorization' as const,
    message: authorizationMessageToTypedValue(message),
  };
}

/** Firma la autorización — se ejecuta en el dispositivo del consumidor (ver DameCodigo/wallet). */
export async function signOfflinePaymentAuthorization(
  signer: TypedDataSigner,
  chainId: number,
  message: OfflinePaymentAuthorizationMessage
): Promise<string> {
  const typedData = buildOfflinePaymentTypedData(chainId, message);
  return signer.signTypedData(typedData.domain, typedData.types, typedData.message);
}

/**
 * Verifica la firma de forma puramente local (ecrecover, sin red) — esto es
 * lo que hace posible que el POS acepte un pago sin conexión. Se ejecuta en
 * el dispositivo del comercio.
 */
export function verifyOfflinePaymentSignature(
  chainId: number,
  message: OfflinePaymentAuthorizationMessage,
  signature: string
): { valid: boolean; recoveredAddress: string } {
  const typedData = buildOfflinePaymentTypedData(chainId, message);
  const recoveredAddress = verifyTypedData(typedData.domain, typedData.types, typedData.message, signature);
  return {
    valid: recoveredAddress.toLowerCase() === getAddress(message.payer).toLowerCase(),
    recoveredAddress,
  };
}

// ---------------------------------------------------------------------------
// 2. Reglas de mitigación de doble gasto (modelo EMV offline)
// ---------------------------------------------------------------------------

export interface OfflineLimitsConfig {
  /** Monto máximo por autorización offline, en la misma unidad que `amount`. */
  maxAmountPerAuthorization: number;
  /** Máximo de autorizaciones sin sincronizar antes de bloquear pagos offline nuevos. */
  maxPendingAuthorizations: number;
  /** Ventana máxima sin sincronizar (ms) antes de bloquear pagos offline nuevos. */
  maxOfflineWindowMs: number;
}

export function checkAmountWithinLimit(amount: string, limits: OfflineLimitsConfig): boolean {
  const n = Number(amount);
  return Number.isFinite(n) && n > 0 && n <= limits.maxAmountPerAuthorization;
}

/** `nowUnixSeconds` inyectado (no `Date.now()` interno) para que sea determinístico en tests. */
export function checkAuthorizationNotExpired(
  message: Pick<OfflinePaymentAuthorizationMessage, 'issuedAt' | 'expiresAt'>,
  nowUnixSeconds: number
): boolean {
  return nowUnixSeconds >= message.issuedAt && nowUnixSeconds <= message.expiresAt;
}

/** Reutilizable con array u objeto Set — el store real (AsyncStorage/localStorage) es responsabilidad de cada plataforma. */
export function isNonceUsed(usedNonces: Iterable<string>, nonce: string): boolean {
  if (usedNonces instanceof Set) return usedNonces.has(nonce);
  for (const n of usedNonces) {
    if (n === nonce) return true;
  }
  return false;
}

export interface OfflineSyncWindowState {
  pendingCount: number;
  /** `issuedAt` (unix seconds) de la autorización pendiente más antigua, o null si no hay pendientes. */
  oldestPendingIssuedAt: number | null;
}

export type OfflineSyncWindowCheck =
  | { allowed: true }
  | { allowed: false; reason: 'max_pending_count' | 'max_offline_window' };

/**
 * "Ventana de sincronización obligatoria (máx. N transacciones o N horas sin
 * sincronizar)" — ver §3 del diseño. Cuando esto rechaza, el POS ya no debe
 * aceptar autorizaciones offline nuevas hasta reconectar y sincronizar las
 * pendientes.
 */
export function checkSyncWindow(
  state: OfflineSyncWindowState,
  limits: OfflineLimitsConfig,
  nowUnixSeconds: number
): OfflineSyncWindowCheck {
  if (state.pendingCount >= limits.maxPendingAuthorizations) {
    return { allowed: false, reason: 'max_pending_count' };
  }
  if (state.oldestPendingIssuedAt != null) {
    const ageMs = (nowUnixSeconds - state.oldestPendingIssuedAt) * 1000;
    if (ageMs > limits.maxOfflineWindowMs) {
      return { allowed: false, reason: 'max_offline_window' };
    }
  }
  return { allowed: true };
}

// ---------------------------------------------------------------------------
// 3. Atestación (co-firma consumidor + BizneAI/POS)
// ---------------------------------------------------------------------------

export interface OfflinePaymentAttestationInput {
  authorizationMessage: OfflinePaymentAuthorizationMessage;
  /** Firma del consumidor sobre `authorizationMessage` (ya verificada localmente antes de llegar aquí). */
  payerSignature: string;
  result: 'approved' | 'declined';
  declineReason?: string;
  /** Unix seconds, reloj local del POS al atestiguar. */
  attestedAt: number;
  deviceId: string;
}

const OFFLINE_PAYMENT_ATTESTATION_TYPE = [
  { name: 'authorizationMessage', type: 'OfflinePaymentAuthorization' },
  { name: 'payerSignature', type: 'bytes' },
  { name: 'result', type: 'string' },
  { name: 'declineReason', type: 'string' },
  { name: 'attestedAt', type: 'uint256' },
  { name: 'deviceId', type: 'string' },
] as const;

function attestationToTypedValue(input: OfflinePaymentAttestationInput): Record<string, unknown> {
  return {
    authorizationMessage: authorizationMessageToTypedValue(input.authorizationMessage),
    payerSignature: input.payerSignature,
    result: input.result,
    declineReason: input.declineReason ?? '',
    attestedAt: BigInt(input.attestedAt),
    deviceId: input.deviceId,
  };
}

export function buildAttestationTypedData(chainId: number, input: OfflinePaymentAttestationInput) {
  return {
    domain: buildOfflinePaymentDomain(chainId),
    types: {
      OfflinePaymentAuthorization: OFFLINE_PAYMENT_AUTH_TYPE as unknown as TypedDataField[],
      OfflinePaymentAttestation: OFFLINE_PAYMENT_ATTESTATION_TYPE as unknown as TypedDataField[],
    },
    primaryType: 'OfflinePaymentAttestation' as const,
    message: attestationToTypedValue(input),
  };
}

export interface CreatedAttestation {
  attestation: OfflinePaymentAttestationInput;
  deviceSignature: string;
  /**
   * Digest EIP-712 de la atestación completa (dominio + tipos + mensaje) —
   * esto es lo que se pasa como `attestationHash` a
   * merkleCore.ts#buildTransactionPreimage (campo agregado en Fase 1, v3).
   * Cualquiera puede recalcularlo desde `attestation` + este hash coincide
   * si y solo si nadie alteró la atestación después de creada.
   */
  attestationHash: string;
}

/** Se ejecuta en el POS: firma la atestación con la wallet del dispositivo/comercio. */
export async function createAttestation(
  deviceSigner: TypedDataSigner,
  chainId: number,
  input: OfflinePaymentAttestationInput
): Promise<CreatedAttestation> {
  const typedData = buildAttestationTypedData(chainId, input);
  const deviceSignature = await deviceSigner.signTypedData(typedData.domain, typedData.types, typedData.message);
  const attestationHash = TypedDataEncoder.hash(typedData.domain, typedData.types, typedData.message);
  return { attestation: input, deviceSignature, attestationHash };
}

/** Verificación local (sin red) de que `deviceSignature` corresponde a `expectedDeviceAddress`. */
export function verifyAttestation(
  chainId: number,
  input: OfflinePaymentAttestationInput,
  deviceSignature: string,
  expectedDeviceAddress: string
): boolean {
  const typedData = buildAttestationTypedData(chainId, input);
  const recovered = verifyTypedData(typedData.domain, typedData.types, typedData.message, deviceSignature);
  return recovered.toLowerCase() === getAddress(expectedDeviceAddress).toLowerCase();
}

// ---------------------------------------------------------------------------
// 4. Máquina de estados local (pending_local → attested → synced | reversed)
// ---------------------------------------------------------------------------

export type OfflineAuthorizationState = 'pending_local' | 'attested' | 'synced' | 'reversed';

export interface OfflineAuthorizationRecord {
  state: OfflineAuthorizationState;
  authorizationMessage: OfflinePaymentAuthorizationMessage;
  payerSignature: string;
  attestation?: OfflinePaymentAttestationInput;
  deviceSignature?: string;
  attestationHash?: string;
  /** Tx hash de Polygon una vez que Fase 2 esté operativa y esto se liquide on-chain. */
  settledTxHash?: string;
  reversalReason?: string;
}

export function createPendingRecord(
  authorizationMessage: OfflinePaymentAuthorizationMessage,
  payerSignature: string
): OfflineAuthorizationRecord {
  return { state: 'pending_local', authorizationMessage, payerSignature };
}

export function transitionToAttested(
  record: OfflineAuthorizationRecord,
  created: CreatedAttestation
): OfflineAuthorizationRecord {
  if (record.state !== 'pending_local') {
    throw new Error(`transitionToAttested: estado inválido '${record.state}', se esperaba 'pending_local'`);
  }
  return {
    ...record,
    state: 'attested',
    attestation: created.attestation,
    deviceSignature: created.deviceSignature,
    attestationHash: created.attestationHash,
  };
}

/**
 * Reconciliación exitosa al reconectar: el servidor aceptó la venta y (en
 * Fase 2 operativa) el bloque que la contiene se ancló en Polygon.
 * `settledTxHash` queda opcional porque hoy (Fase 2 sin fondear) no hay
 * ningún hash real que pasar todavía.
 */
export function transitionToSynced(
  record: OfflineAuthorizationRecord,
  settledTxHash?: string
): OfflineAuthorizationRecord {
  if (record.state !== 'attested') {
    throw new Error(`transitionToSynced: estado inválido '${record.state}', se esperaba 'attested'`);
  }
  return { ...record, state: 'synced', settledTxHash };
}

/**
 * Reversa de atestación: la reconciliación al reconectar detectó que esta
 * autorización no puede liquidarse (saldo insuficiente al momento real,
 * nonce ya usado en otro dispositivo, etc. — ver §3 "Reconciliación
 * automática al reconectar + reversa de atestación si falla la liquidación
 * on-chain"). Solo válido desde 'attested': una vez 'synced' ya se entregó
 * el bien/servicio confiando en la atestación, revertir requiere un flujo
 * de negocio aparte (contracargo), no este estado.
 */
export function transitionToReversed(
  record: OfflineAuthorizationRecord,
  reason: string
): OfflineAuthorizationRecord {
  if (record.state !== 'attested') {
    throw new Error(`transitionToReversed: estado inválido '${record.state}', se esperaba 'attested'`);
  }
  return { ...record, state: 'reversed', reversalReason: reason };
}
