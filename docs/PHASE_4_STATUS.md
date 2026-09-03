# Fase 4 — Direcciones stealth (ERC-5564/6538): estado

**Estado: núcleo criptográfico construido, probado contra vectores de referencia externos. NO conectado a ninguna pantalla. NO se ha registrado ni anunciado nada on-chain.**

Implementa §2 del documento de arquitectura — el equivalente EVM a Silent
Payments. Es la fase de mayor riesgo criptográfico de las cuatro, así que a
diferencia de Fases 2-3 (contrato/lógica propios), aquí **no se reimplementó
el esquema desde cero**: se portó línea por línea desde la implementación de
referencia de los propios autores del EIP.

---

## Por qué se usó la SDK de referencia como base, no un diseño propio

ERC-5564 involucra aritmética de curva elíptica (ECDH + suma de puntos)
donde un error sutil produce un esquema que "parece funcionar" (payer y
receiver siguen coincidiendo entre sí) pero es criptográficamente distinto
del estándar — silenciosamente incompatible con cualquier wallet/indexador
externo que si siga el spec al pie de la letra. Para evitar eso:

1. Se leyó el texto formal de [EIP-5564](https://eips.ethereum.org/EIPS/eip-5564).
2. Se descargó y leyó el código fuente completo de
   [`ScopeLift/stealth-address-sdk`](https://github.com/ScopeLift/stealth-address-sdk)
   (financiado por la Ethereum Foundation) — `generateStealthAddress.ts`,
   `computeStealthKey.ts`, `checkStealthAddress.ts`.
3. Se verificó empíricamente que `@noble/curves/secp256k1` (ya presente como
   dependencia transitiva de `ethers` en las 3 plataformas, ahora declarada
   explícita) produce el mismo formato de bytes que `@noble/secp256k1` (la
   librería que usa la SDK de referencia) para `getSharedSecret` — mismo
   autor (Paul Miller), mismo punto comprimido de 33 bytes, ECDH conmutativo
   confirmado con un script de prueba antes de escribir una sola línea del
   puerto.
4. Se portó el algoritmo función por función, reemplazando solo `viem` por
   `ethers` (ya dependencia del resto del repo) para `keccak256` y
   `computeAddress` — confirmado que `ethers.computeAddress` sobre una
   pubkey uncompressed produce la misma address que `viem.publicKeyToAddress`.

## Qué existe

**`stealthAddressCore.ts`** — módulo canónico (mismo patrón: fuente en
`app/dameCodigo/src/services/`, sincronizado a `app/BizneAI` y
`desktop/bizneai_desktop` vía
`node app/dameCodigo/scripts/sync-stealth-address-core.mjs`).

- Generación de llaves y meta-address: `generateStealthKeys`,
  `buildStealthMetaAddressFromKeys`, `generateStealthMetaAddress`,
  `parseStealthMetaAddressURI`, `parseKeysFromStealthMetaAddress`,
  `validateStealthMetaAddress`.
- Lado pagador (no interactivo): `generateStealthAddress` — deriva una
  dirección de un solo uso a partir del meta-address del receptor.
- Lado receptor: `checkStealthAddress` (filtro rápido por viewTag +
  verificación completa, para escanear anuncios sin exponer la capacidad de
  gastar) y `computeStealthPrivateKey` (recupera la llave real, requiere
  `spendingPrivateKey`).
- Direcciones canónicas ya desplegadas (confirmadas en el README de
  [`ScopeLift/stealth-address-erc-contracts`](https://github.com/ScopeLift/stealth-address-erc-contracts),
  vía CREATE2 — misma dirección en cualquier chain donde estén desplegadas):
  - `ERC5564_ANNOUNCER_ADDRESS = 0x55649E01B5Df198D18D95b5cc5051630cfD45564`
  - `ERC6538_REGISTRY_ADDRESS = 0x6538E6bf4B0eBd30A8Ea093027Ac2422ce5d6538`
  - **Confirmado en Polygon mainnet** (tabla del README, con link a
    Polygonscan). **NO confirmado en Polygon Amoy (testnet)** — no aparece
    en la tabla de testnets del README, y este entorno no pudo hacer una
    llamada RPC directa para verificarlo en vivo (DNS bloqueado fuera de
    los canales de herramientas aprobados). Antes de probar en Amoy: revisar
    a mano en el explorador de Amoy si ya existe bytecode en esa dirección;
    si no, se puede desplegar con el mismo CREATE2 (mismo deployer
    `0x4e59b44847b379578588920ca78fbf26c0b4956c` + mismo salt) y cae en la
    misma dirección — el propio repo de ScopeLift trae el script de deploy.
  - ABIs mínimos (`ERC5564_ANNOUNCER_ABI`, `ERC6538_REGISTRY_ABI`) e
    `Interface` de ethers ya armados para codificar `announce()`/
    `registerKeys()` — probado que codifican/decodifican correctamente,
    nunca ejecutados contra una red real.

**17 tests** (`desktop/bizneai_desktop/src/services/__tests__/stealthAddressCore.test.ts`):

- **Vector de referencia externo**: el meta-address URI de ejemplo de la
  propia suite de tests de ScopeLift, verificando que nuestro parseo
  produce el mismo `spendingPublicKey`/`viewingPublicKey` byte a byte —
  esto es lo que da confianza de que no es solo "consistente con sigo
  mismo" sino compatible con la implementación de referencia real.
- **La propiedad central**: `generateStealthAddress` (pagador) y
  `checkStealthAddress`/`computeStealthPrivateKey` (receptor) coinciden en
  la misma dirección — incluyendo la prueba definitiva de crear una
  `ethers.Wallet` con la llave privada recuperada y confirmar que su
  `.address` es exactamente la `stealthAddress` publicada. Repetido en 15
  pares aleatorios, no un caso especial.
- **Privacidad**: un tercero con un meta-address distinto (viewingPrivateKey
  equivocada) nunca da falso positivo; un viewTag alterado se rechaza antes
  de la verificación completa.
- **No correlacionable**: dos pagos al mismo meta-address producen
  direcciones y ephemeral keys distintas cada vez.
- Codificación de `announce()`/`registerKeys()` contra la ABI real.

`tsc --noEmit` limpio en las 3 plataformas. Suite completa de Desktop:
**99/99 tests en verde** (60 previos + 22 de Fase 3 + 17 de Fase 4).

## Qué NO existe (a propósito, esta pasada)

- **Ningún registro real en el ERC6538Registry** — nadie ha llamado
  `registerKeys()` con un meta-address real de un comercio.
- **Ningún `announce()` real** — nunca se emitió un `Announcement` on-chain.
- **Ningún servicio de escaneo/indexer** — `checkStealthAddress` existe
  como función pura; alguien tiene que llamarla por cada evento
  `Announcement` de la chain, y eso requiere un indexador o un nodo propio
  escuchando el Announcer (ver "costos técnicos a absorber" en §2 del
  diseño — el receptor necesita escanear todo el tráfico o depender de un
  relay).
- **Ninguna UI** — ni pantalla de "generar mi meta-address" para el
  comercio, ni QR para compartirlo, ni flujo de pago que lo consuma.
- **Sin conexión con Fase 2** — `BizneAIBlockAnchor.anchorBlock()` sigue
  llamándose con la wallet plana del comercio, no con una dirección stealth
  derivada. El contrato no necesita cambiar para eso (`msg.sender` es
  `msg.sender`), pero nadie conectó los dos todavía.

## Para hacerlo operativo (fuera de esta pasada)

1. Confirmar (a mano, en Polygonscan/Amoy explorer) si
   `ERC5564Announcer`/`ERC6538Registry` ya existen en Amoy; si no,
   desplegarlos ahí con el script de ScopeLift (misma address por CREATE2).
2. UI del comercio: generar `StealthKeyPair` una vez (guardarlo cifrado —
   mismo estándar que ya se exige para la mnemonic de la wallet Polygon
   plana, ver `CRYPTO_PAYMENTS_LUXAE_POLYGON.md` §3), mostrar/compartir el
   `stealthMetaAddressURI` (QR), y llamar `registerKeys()` una vez con gas
   real.
3. Servicio de escaneo: decidir entre correr un indexador propio o depender
   de un relay tipo Fluidkey (ya mencionado como referencia en el diseño) —
   es la pieza de mayor costo operativo recurrente de toda la Fase 4, no
   solo de desarrollo inicial.
4. Conectar `generateStealthAddress()` al flujo de pago real: quien paga
   (app dameCodigo o quien sea el pagador) deriva la dirección antes de
   enviar, y el evento se anuncia con `announce()`.
5. Migrar el `msg.sender` de `anchorBlock()` (Fase 2) de la wallet plana a
   la dirección stealth derivada — cambio de quién firma, no del contrato.
