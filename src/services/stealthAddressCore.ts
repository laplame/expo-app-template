/**
 * Fuente canónica: app/dameCodigo/src/services/stealthAddressCore.ts
 * Regenerar copias con: node app/dameCodigo/scripts/sync-stealth-address-core.mjs
 *
 * Direcciones stealth ERC-5564/ERC-6538 (§2 del diseño de arquitectura,
 * Fase 4) — equivalente EVM a Silent Payments. Puerto directo del algoritmo
 * de la implementación de referencia de los propios autores del EIP
 * (ScopeLift, financiados por la Ethereum Foundation:
 * https://github.com/ScopeLift/stealth-address-sdk,
 * https://github.com/ScopeLift/stealth-address-erc-contracts), verificado
 * línea por línea contra ese código y contra el texto de
 * https://eips.ethereum.org/EIPS/eip-5564 — no es una reimplementación
 * inventada del esquema.
 *
 * Diferencia deliberada con la SDK de referencia: esa SDK usa
 * `@noble/secp256k1` + `viem`. Este archivo usa `@noble/curves/secp256k1`
 * (mismo autor, mismo formato de bytes — ECDH devuelve el mismo punto
 * comprimido de 33 bytes, verificado empíricamente antes de escribir este
 * archivo) + `ethers` (ya dependencia en las 3 plataformas), para no sumar
 * `viem` como stack de wallet paralelo — ver
 * docs/METAMASK_WALLETCONNECT_DEFERRED.md sobre el mismo criterio de peso
 * de bundle en RN.
 *
 * NO incluye: ningún registro real en el ERC6538Registry, ningún broadcast
 * de pago a una dirección derivada, ni wiring a ninguna pantalla. Ver
 * docs/PHASE_4_STATUS.md.
 */
import {
  getBytes,
  hexlify,
  keccak256,
  computeAddress,
  getAddress,
  Interface,
  type BytesLike,
} from 'ethers';
import { secp256k1 } from '@noble/curves/secp256k1';

export const STEALTH_SCHEME_ID_SECP256K1 = 1;

/**
 * Direcciones canónicas desplegadas por ScopeLift vía CREATE2 (mismo
 * address en cualquier chain donde se haya desplegado con el mismo
 * deployer determinístico) — confirmado en el README de
 * https://github.com/ScopeLift/stealth-address-erc-contracts (fetched
 * 2026-08-23): Polygon MAINNET listado explícitamente. Polygon Amoy
 * (testnet) NO aparece en esa tabla — antes de usar esto en Amoy hay que
 * confirmar si ya existe ahí o desplegarlo con el mismo CREATE2 (mismo
 * deployer 0x4e59b44847b379578588920ca78fbf26c0b4956c + mismo salt lo daría
 * en la misma dirección).
 */
export const ERC5564_ANNOUNCER_ADDRESS = '0x55649E01B5Df198D18D95b5cc5051630cfD45564';
export const ERC6538_REGISTRY_ADDRESS = '0x6538E6bf4B0eBd30A8Ea093027Ac2422ce5d6538';

/** ABI mínimo (human-readable) — solo lo que este módulo necesita, no la interfaz completa. */
export const ERC5564_ANNOUNCER_ABI = [
  'event Announcement(uint256 indexed schemeId, address indexed stealthAddress, address indexed caller, bytes ephemeralPubKey, bytes metadata)',
  'function announce(uint256 schemeId, address stealthAddress, bytes ephemeralPubKey, bytes metadata) external',
];

export const ERC6538_REGISTRY_ABI = [
  'event StealthMetaAddressSet(address indexed registrant, uint256 indexed schemeId, bytes stealthMetaAddress)',
  'function registerKeys(uint256 schemeId, bytes stealthMetaAddress) external',
  'function stealthMetaAddressOf(address registrant, uint256 schemeId) external view returns (bytes)',
];

export const erc5564AnnouncerInterface = new Interface(ERC5564_ANNOUNCER_ABI);
export const erc6538RegistryInterface = new Interface(ERC6538_REGISTRY_ABI);

// ---------------------------------------------------------------------------
// Utilidades hex <-> bytes (sobre ethers, no viem)
// ---------------------------------------------------------------------------

function toBytes(value: BytesLike): Uint8Array {
  return getBytes(value);
}

function toHex(bytes: Uint8Array): string {
  return hexlify(bytes);
}

function stripHexPrefix(hex: string): string {
  return hex.startsWith('0x') ? hex.slice(2) : hex;
}

/** Clave pública comprimida válida: 33 bytes, primer byte 0x02 o 0x03. */
export function isValidCompressedPublicKeyHex(hex: string): boolean {
  const cleaned = stripHexPrefix(hex);
  if (!/^[0-9a-fA-F]{66}$/.test(cleaned)) return false;
  const prefix = cleaned.slice(0, 2);
  return prefix === '02' || prefix === '03';
}

// ---------------------------------------------------------------------------
// 1. Generación de llaves y meta-address (lado receptor — el comercio)
// ---------------------------------------------------------------------------

export interface StealthKeyPair {
  spendingPrivateKey: string;
  spendingPublicKey: string; // comprimida, 0x + 66 hex
  viewingPrivateKey: string;
  viewingPublicKey: string; // comprimida, 0x + 66 hex
}

/** Genera un par de llaves spending+viewing nuevo — se ejecuta en el dispositivo del comercio. */
export function generateStealthKeys(): StealthKeyPair {
  const spendingPrivateKey = secp256k1.utils.randomPrivateKey();
  const viewingPrivateKey = secp256k1.utils.randomPrivateKey();
  return {
    spendingPrivateKey: toHex(spendingPrivateKey),
    spendingPublicKey: toHex(secp256k1.getPublicKey(spendingPrivateKey, true)),
    viewingPrivateKey: toHex(viewingPrivateKey),
    viewingPublicKey: toHex(secp256k1.getPublicKey(viewingPrivateKey, true)),
  };
}

export interface StealthMetaAddress {
  /** spendingPublicKey + viewingPublicKey concatenados, comprimidos (0x + 132 hex). */
  stealthMetaAddress: string;
  /** Formato URI completo, listo para publicar/escanear un QR: "st:eth:0x...". */
  stealthMetaAddressURI: string;
}

/** Concatena spending+viewing pub keys en el formato de meta-address (ERC-5564/6538). */
export function buildStealthMetaAddressFromKeys(
  spendingPublicKey: string,
  viewingPublicKey: string
): StealthMetaAddress {
  if (!isValidCompressedPublicKeyHex(spendingPublicKey)) {
    throw new Error('buildStealthMetaAddressFromKeys: spendingPublicKey inválida');
  }
  if (!isValidCompressedPublicKeyHex(viewingPublicKey)) {
    throw new Error('buildStealthMetaAddressFromKeys: viewingPublicKey inválida');
  }
  const stealthMetaAddress = `0x${stripHexPrefix(spendingPublicKey)}${stripHexPrefix(viewingPublicKey)}`;
  return { stealthMetaAddress, stealthMetaAddressURI: `st:eth:${stealthMetaAddress}` };
}

/** Atajo: genera llaves nuevas y arma el meta-address en un solo paso. */
export function generateStealthMetaAddress(): StealthKeyPair & StealthMetaAddress {
  const keys = generateStealthKeys();
  const meta = buildStealthMetaAddressFromKeys(keys.spendingPublicKey, keys.viewingPublicKey);
  return { ...keys, ...meta };
}

/** Acepta tanto "st:eth:0x..." como el hex crudo — devuelve siempre el hex (0x + 132 chars). */
export function parseStealthMetaAddressURI(stealthMetaAddressURI: string): string {
  if (stealthMetaAddressURI.startsWith('0x')) return stealthMetaAddressURI;
  const parts = stealthMetaAddressURI.split(':');
  if (parts.length !== 3 || parts[0] !== 'st') {
    throw new Error('parseStealthMetaAddressURI: formato inválido, se esperaba "st:<chain>:0x..."');
  }
  return parts[2];
}

export function validateStealthMetaAddress(stealthMetaAddress: string): boolean {
  const cleaned = stripHexPrefix(stealthMetaAddress);
  if (!/^[0-9a-fA-F]+$/.test(cleaned)) return false;
  if (![66, 132].includes(cleaned.length)) return false;
  const spending = cleaned.slice(0, 66);
  const viewing = cleaned.length === 132 ? cleaned.slice(66) : spending;
  return isValidCompressedPublicKeyHex(`0x${spending}`) && isValidCompressedPublicKeyHex(`0x${viewing}`);
}

export function parseKeysFromStealthMetaAddress(stealthMetaAddress: string): {
  spendingPublicKey: string;
  viewingPublicKey: string;
} {
  if (!validateStealthMetaAddress(stealthMetaAddress)) {
    throw new Error('parseKeysFromStealthMetaAddress: meta-address inválido');
  }
  const cleaned = stripHexPrefix(stealthMetaAddress);
  const spending = cleaned.slice(0, 66);
  const viewing = cleaned.length === 132 ? cleaned.slice(66) : spending;
  // Re-serializar vía ProjectivePoint (igual que la SDK de referencia) — normaliza
  // y valida que el punto realmente esté en la curva, no solo que el hex "parezca" una key.
  return {
    spendingPublicKey: toHex(secp256k1.ProjectivePoint.fromHex(spending).toRawBytes(true)),
    viewingPublicKey: toHex(secp256k1.ProjectivePoint.fromHex(viewing).toRawBytes(true)),
  };
}

// ---------------------------------------------------------------------------
// 2. ECDH compartido — núcleo del esquema (usado por ambos lados)
// ---------------------------------------------------------------------------

/** hashedSharedSecret = keccak256(ECDH(privKey, pubKey)) — igual en ambos lados por conmutatividad de ECDH. */
function computeHashedSharedSecret(privateKey: BytesLike, publicKey: BytesLike): string {
  const sharedSecret = secp256k1.getSharedSecret(toBytes(privateKey), toBytes(publicKey));
  return keccak256(sharedSecret);
}

/** Primer byte del hashedSharedSecret — filtro rápido de escaneo (ver checkStealthAddress). */
function extractViewTag(hashedSharedSecret: string): string {
  return `0x${hashedSharedSecret.slice(2, 4)}`;
}

/** P_stealth = P_spend + hashedSharedSecret·G — clave pública uncompressed (0x04...). */
function computeStealthPublicKeyUncompressed(spendingPublicKey: BytesLike, hashedSharedSecret: string): string {
  const hashedSharedSecretPoint = secp256k1.ProjectivePoint.fromPrivateKey(toBytes(hashedSharedSecret));
  const stealthPoint = secp256k1.ProjectivePoint.fromHex(hexlify(toBytes(spendingPublicKey)).slice(2)).add(
    hashedSharedSecretPoint
  );
  return toHex(stealthPoint.toRawBytes(false));
}

// ---------------------------------------------------------------------------
// 3. Lado pagador — deriva la dirección de un solo uso (no interactivo)
// ---------------------------------------------------------------------------

export interface GeneratedStealthAddress {
  stealthAddress: string;
  /** Comprimida, 0x + 66 hex — esto es lo que se publica en el Announcer, junto al viewTag. */
  ephemeralPublicKey: string;
  /** 0x + 2 hex (1 byte) — primer byte del hashedSharedSecret, para escaneo rápido. */
  viewTag: string;
}

/**
 * Deriva una dirección stealth de un solo uso a partir del meta-address del
 * receptor. Se ejecuta en el dispositivo del pagador — no requiere red ni
 * coordinación previa con el receptor (más allá de ya conocer su
 * meta-address, ver §2 "costos técnicos a absorber" en el diseño).
 *
 * @param ephemeralPrivateKey Opcional — normalmente se genera aleatoria;
 * pasarla explícita solo sirve para tests determinísticos.
 */
export function generateStealthAddress(
  stealthMetaAddressURI: string,
  ephemeralPrivateKey?: string
): GeneratedStealthAddress {
  const metaAddressHex = parseStealthMetaAddressURI(stealthMetaAddressURI);
  if (!validateStealthMetaAddress(metaAddressHex)) {
    throw new Error('generateStealthAddress: meta-address inválido');
  }
  const { spendingPublicKey, viewingPublicKey } = parseKeysFromStealthMetaAddress(metaAddressHex);

  const ephemeralPrivKeyBytes = ephemeralPrivateKey
    ? toBytes(ephemeralPrivateKey)
    : secp256k1.utils.randomPrivateKey();
  const ephemeralPublicKey = toHex(secp256k1.getPublicKey(ephemeralPrivKeyBytes, true));

  const hashedSharedSecret = computeHashedSharedSecret(ephemeralPrivKeyBytes, viewingPublicKey);
  const viewTag = extractViewTag(hashedSharedSecret);
  const stealthPublicKeyUncompressed = computeStealthPublicKeyUncompressed(spendingPublicKey, hashedSharedSecret);
  const stealthAddress = computeAddress(stealthPublicKeyUncompressed);

  return { stealthAddress, ephemeralPublicKey, viewTag };
}

// ---------------------------------------------------------------------------
// 4. Lado receptor — escaneo y recuperación de fondos
// ---------------------------------------------------------------------------

export interface CheckStealthAddressParams {
  ephemeralPublicKey: string;
  spendingPublicKey: string;
  userStealthAddress: string;
  viewingPrivateKey: string;
  viewTag: string;
}

/**
 * Filtro + verificación de un anuncio del Announcer: ¿es un pago dirigido a
 * este receptor? El viewTag se compara primero (barato) antes de hacer la
 * suma de puntos completa (caro) — mismo orden que la implementación de
 * referencia, es lo que hace que escanear todo el tráfico on-chain sea
 * viable en vez de recomputar la dirección completa por cada anuncio.
 */
export function checkStealthAddress(params: CheckStealthAddressParams): boolean {
  const hashedSharedSecret = computeHashedSharedSecret(params.viewingPrivateKey, params.ephemeralPublicKey);
  const computedViewTag = extractViewTag(hashedSharedSecret);
  if (computedViewTag.toLowerCase() !== params.viewTag.toLowerCase()) {
    return false;
  }
  const stealthPublicKeyUncompressed = computeStealthPublicKeyUncompressed(
    params.spendingPublicKey,
    hashedSharedSecret
  );
  const stealthAddress = computeAddress(stealthPublicKeyUncompressed);
  return getAddress(stealthAddress) === getAddress(params.userStealthAddress);
}

export interface ComputeStealthPrivateKeyParams {
  ephemeralPublicKey: string;
  viewingPrivateKey: string;
  spendingPrivateKey: string;
}

/**
 * p_stealth = p_spend + hashedSharedSecret (mod n) — la llave privada real
 * que controla los fondos en `stealthAddress`. Solo el receptor puede
 * calcularla (necesita spendingPrivateKey), a diferencia de
 * checkStealthAddress (que solo necesita viewingPrivateKey) — esta
 * separación es la que permite delegar el escaneo sin exponer la capacidad
 * de gastar.
 */
export function computeStealthPrivateKey(params: ComputeStealthPrivateKeyParams): string {
  const hashedSharedSecret = computeHashedSharedSecret(params.viewingPrivateKey, params.ephemeralPublicKey);
  const curveOrder = secp256k1.CURVE.n;
  const stealthScalar = (BigInt(params.spendingPrivateKey) + BigInt(hashedSharedSecret)) % curveOrder;
  return `0x${stealthScalar.toString(16).padStart(64, '0')}`;
}
