/**
 * Fuente canónica: app/dameCodigo/src/services/financialEventChainCore.ts
 * Regenerar copias con: node app/dameCodigo/scripts/sync-financial-event-chain-core.mjs
 *
 * Fase 0 del rediseño de sync local-first: cadena de hashes por terminal +
 * firma EIP-712 para los hechos financieros (venta, ajuste de inventario,
 * movimiento de caja). A diferencia de offlinePaymentAuthCore.ts (que firma
 * una autorización de pago puntual), esto firma la posición de un evento
 * dentro de la cadena propia de una terminal (`shopId` + `installationId`),
 * de forma que el servidor pueda detectar huecos o manipulación sin
 * necesitar confiar en el reloj de pared del cliente.
 *
 * Dominio EIP-712 propio (`BizneAI Financial Event`), distinto del de
 * `offlinePaymentAuthCore.ts` (`BizneAI Offline Payment`) — mezclar
 * `primaryType`s bajo un mismo dominio no rompe nada técnicamente (ethers
 * distingue por `primaryType` + grafo de tipos), pero separarlos evita que
 * una firma de un tipo se pueda confundir semánticamente con la del otro.
 *
 * Modo de operación en Fase 0: el servidor valida esta cadena en "modo
 * sombra" (clasifica ok/gap/hash_mismatch/signature_invalid, nunca bloquea
 * la escritura) — ver chainValidationService.ts en el backend.
 */
import {
  getAddress,
  verifyTypedData,
  type TypedDataDomain,
  type TypedDataField,
} from 'ethers';

export const FINANCIAL_EVENT_CHAIN_FORMAT_VERSION = 'v1';

export type FinancialEventKind = 'sale' | 'inventory_adjustment' | 'cash_movement';

/**
 * Lo que se firma para cada evento: no el payload completo del negocio (eso
 * puede ser grande y variar por plataforma), sino el "enlace de cadena" —
 * posición + hash del payload + hash del eslabón anterior. El payload real
 * (venta/ajuste/movimiento) se sube por los endpoints REST existentes; este
 * hash es lo que permite detectar después, sin reprocesar el payload, si la
 * cadena de una terminal tiene huecos o fue alterada.
 */
export interface FinancialEventLinkMessage {
  kind: FinancialEventKind;
  shopId: string;
  /** Identidad de la terminal — hoy es el `installationId` ya existente por plataforma. */
  installationId: string;
  /** Posición secuencial local, 0-based, estrictamente creciente por (shopId, installationId). */
  terminalSeq: number;
  /** Hash (hex, sin 0x) del eslabón anterior de esta misma terminal; cadena vacía en el primer evento. */
  prevTerminalEventHash: string;
  /** Hash (hex, sin 0x) del payload de negocio (venta/ajuste/movimiento) que este eslabón ancla. */
  payloadHash: string;
  /** Unix seconds, reloj local de la terminal — informativo, nunca usado para ordenar (ver chainValidationService). */
  issuedAt: number;
}

const FINANCIAL_EVENT_LINK_TYPE = [
  { name: 'kind', type: 'string' },
  { name: 'shopId', type: 'string' },
  { name: 'installationId', type: 'string' },
  { name: 'terminalSeq', type: 'uint256' },
  { name: 'prevTerminalEventHash', type: 'string' },
  { name: 'payloadHash', type: 'string' },
  { name: 'issuedAt', type: 'uint256' },
] as const;

/** Sin `verifyingContract` — misma razón que offlinePaymentAuthCore.ts: no hay verificador on-chain todavía. */
export function buildFinancialEventDomain(chainId: number): TypedDataDomain {
  return {
    name: 'BizneAI Financial Event',
    version: FINANCIAL_EVENT_CHAIN_FORMAT_VERSION,
    chainId,
  };
}

function linkMessageToTypedValue(message: FinancialEventLinkMessage): Record<string, unknown> {
  return {
    kind: message.kind,
    shopId: message.shopId,
    installationId: message.installationId,
    terminalSeq: BigInt(message.terminalSeq),
    prevTerminalEventHash: message.prevTerminalEventHash,
    payloadHash: message.payloadHash,
    issuedAt: BigInt(message.issuedAt),
  };
}

export function buildFinancialEventTypedData(chainId: number, message: FinancialEventLinkMessage) {
  return {
    domain: buildFinancialEventDomain(chainId),
    types: { FinancialEventLink: FINANCIAL_EVENT_LINK_TYPE as unknown as TypedDataField[] },
    primaryType: 'FinancialEventLink' as const,
    message: linkMessageToTypedValue(message),
  };
}

/** Firma mínima de un signer que puede producir un EIP-712 typed-data signature (ethers Wallet/Signer). */
export interface TypedDataSigner {
  signTypedData(
    domain: TypedDataDomain,
    types: Record<string, TypedDataField[]>,
    value: Record<string, unknown>
  ): Promise<string>;
}

/** Se ejecuta en la terminal, justo antes de subir el evento. */
export async function signFinancialEventLink(
  signer: TypedDataSigner,
  chainId: number,
  message: FinancialEventLinkMessage
): Promise<string> {
  const typedData = buildFinancialEventTypedData(chainId, message);
  return signer.signTypedData(typedData.domain, typedData.types, typedData.message);
}

/**
 * Verificación local (ecrecover, sin red) — el servidor la usa en modo
 * sombra (Fase 0): nunca bloquea en base a esto todavía, solo clasifica.
 */
export function verifyFinancialEventLinkSignature(
  chainId: number,
  message: FinancialEventLinkMessage,
  signature: string,
  expectedSignerAddress: string
): { valid: boolean; recoveredAddress: string } {
  const typedData = buildFinancialEventTypedData(chainId, message);
  const recoveredAddress = verifyTypedData(typedData.domain, typedData.types, typedData.message, signature);
  return {
    valid: recoveredAddress.toLowerCase() === getAddress(expectedSignerAddress).toLowerCase(),
    recoveredAddress,
  };
}

// ---------------------------------------------------------------------------
// Cadena local por terminal (read-increment-write) — un solo estado por
// (shopId, installationId), persistido por cada plataforma (AsyncStorage /
// localStorage / etc). Generaliza el patrón ya usado por
// desktop/bizneai_desktop/src/utils/saleId.ts para numeración de tickets.
// ---------------------------------------------------------------------------

export interface TerminalChainLocalState {
  lastSeq: number;
  lastEventHash: string;
}

export interface AppendedChainLink {
  terminalSeq: number;
  prevTerminalEventHash: string;
  eventHash: string;
}

export const EMPTY_CHAIN_HASH = '';

/** Mismo tipo inyectable que merkleCore.ts#Sha256Hex — cada plataforma ya tiene una implementación. */
export type Sha256Hex = (data: string) => Promise<string> | string;

/**
 * Dado el estado actual (o null si es el primer evento de esta terminal) y
 * el hash del payload nuevo, calcula el próximo eslabón. No persiste nada —
 * quien la llama es responsable del read-modify-write atómico sobre su
 * storage (AsyncStorage/localStorage), igual que nextSaleTicketId() en
 * saleId.ts.
 */
export async function appendToChain(
  currentState: TerminalChainLocalState | null,
  sha256hex: Sha256Hex,
  payloadHash: string
): Promise<AppendedChainLink> {
  const prevTerminalEventHash = currentState?.lastEventHash ?? EMPTY_CHAIN_HASH;
  const terminalSeq = currentState ? currentState.lastSeq + 1 : 0;
  const eventHash = await sha256hex(`${terminalSeq}:${prevTerminalEventHash}:${payloadHash}`);
  return { terminalSeq, prevTerminalEventHash, eventHash };
}
