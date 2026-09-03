# Fase 3 — Autorización de pago offline: estado

**Estado: núcleo criptográfico construido y probado. NO conectado a ninguna pantalla de checkout.**

Implementa §3 del documento de arquitectura (autorización diferida offline)
sobre la base ya construida en Fase 1 (esquema de hoja Merkle v3, con el
campo `attestationHash` reservado desde entonces) y pensado para
eventualmente conectar con Fase 2 (anclaje en Polygon) una vez esté
desplegada y fondeada.

---

## Qué existe

**`offlinePaymentAuthCore.ts`** — módulo canónico, mismo patrón que
`merkleCore.ts` (fuente única + script de sync), con fuente en
`app/dameCodigo/src/services/` (regenerar con
`node app/dameCodigo/scripts/sync-offline-auth-core.mjs`), sincronizado
byte a byte a `app/BizneAI` y `desktop/bizneai_desktop`. A diferencia de
`merkleCore.ts`, depende directamente de `ethers` — EIP-712 ya es un
estándar formal con la misma implementación determinística en cualquier
plataforma que use `ethers` (confirmado: las 3 plataformas ya lo tienen
como dependencia), así que no hace falta la indirección de hash inyectado
que sí necesita el hashing ad-hoc de Merkle.

Cuatro piezas:

1. **Autorización EIP-712 del consumidor** — `buildOfflinePaymentTypedData`,
   `signOfflinePaymentAuthorization` (firma, se ejecuta en el dispositivo
   del consumidor), `verifyOfflinePaymentSignature` (verificación local,
   sin red — esto es lo que hace posible aceptar el pago offline).
2. **Límites offline (modelo EMV)** — `checkAmountWithinLimit`,
   `checkAuthorizationNotExpired`, `isNonceUsed`, `checkSyncWindow` (bloquea
   pagos offline nuevos si se exceden N autorizaciones pendientes o N horas
   sin sincronizar).
3. **Atestación (co-firma consumidor + BizneAI/POS)** —
   `createAttestation`/`verifyAttestation`. El `attestationHash` resultante
   (digest EIP-712 de la atestación completa) es exactamente lo que
   `merkleCore.ts` (Fase 1, v3) espera en el campo `attestationHash` del
   preimage de una transacción — probado en un test de integración que
   alimenta la salida de este módulo directo a
   `buildTransactionPreimage()`.
4. **Máquina de estados local** — `pending_local → attested → synced |
   reversed`, con `createPendingRecord`/`transitionToAttested`/
   `transitionToSynced`/`transitionToReversed`, cada transición valida el
   estado de origen y lanza si no corresponde.

**22 tests** (`desktop/bizneai_desktop/src/services/__tests__/offlinePaymentAuthCore.test.ts`,
única plataforma con test runner ya configurado — Android/DameCodigo no
tienen uno, ver auditorías previas): firma/verificación válida e inválida
(impostor, mensaje alterado, chainId equivocado), los 4 checks de límites
con sus bordes, atestación válida/inválida y que distinto resultado produce
distinto hash, las 4 transiciones de estado incluyendo los 3 rechazos
(atestiguar dos veces, sincronizar sin atestiguar, reversar algo ya
sincronizado), y la integración con Fase 1.

## Qué NO existe (a propósito, esta pasada)

- **Ninguna pantalla de checkout** — ni el lado consumidor (firmar en
  DameCodigo/wallet) ni el lado POS (aceptar pago offline en Android/
  Desktop). El módulo es una librería pura, sin UI ni persistencia — el
  nonce store, la cola de pendientes y el reloj real son responsabilidad de
  quien lo conecte.
- **Ningún broadcast on-chain real** — `transitionToSynced(record,
  settledTxHash?)` acepta un tx hash de Polygon opcional, pero hoy nadie lo
  produce: eso requiere Fase 2 desplegada y fondeada (ver
  `contracts/bizneai-anchor/docs/PHASE_2_STATUS.md`).
- **Sin persistencia del nonce ni de la cola de pendientes** —
  `isNonceUsed`/`checkSyncWindow` son funciones puras que reciben el estado
  como parámetro; guardarlo en AsyncStorage/localStorage/SQLite es trabajo
  de wiring, no de este núcleo.
- **Sin endpoint público de verificación de atestaciones** — a diferencia
  del proof Merkle (Fase 1), no hay un `GET /api/...` donde un tercero
  pueda pedir una atestación y verificarla; solo existe la función
  `verifyAttestation()` para quien ya tenga los datos.

## Para hacerlo operativo (fuera de esta pasada)

1. Definir dónde vive la wallet del consumidor que firma (DameCodigo ya
   tiene infraestructura de wallet — `WalletBalanceContext.tsx`,
   `link4dealWallet.ts` — falta decidir si esa es la misma wallet o una
   dedicada a autorizaciones offline).
2. Decidir qué wallet firma la atestación del lado POS — la misma wallet
   Polygon plana que ya se genera por comercio (`cryptoWalletRoutes.ts` en
   desktop, `polygonGeneratedWalletService.ts` en Android) es la candidata
   natural: ya existe, ya está (parcialmente) protegida, y coincide con
   quien luego ancla el bloque en Fase 2.
3. Construir el nonce store persistente por payer (AsyncStorage/localStorage)
   y la cola de autorizaciones pendientes con su reloj real — reusar el
   patrón de `offlineWriteQueue.ts` (Desktop) para la parte de reintentos de
   sincronización, pero la lógica de nonce/límites/estados debe quedarse en
   este módulo, no duplicarse ahí.
4. UI: pantalla de firma en el consumidor (QR o NFC con el `typedData` a
   firmar) y pantalla de aceptación offline en el POS (mostrar
   `checkSyncWindow`/límite alcanzado como bloqueo duro, no advertencia).
5. Conectar `transitionToAttested()` para que su `attestationHash` viaje
   como el campo `referralId`/`attestationHash` ya reservado en la hoja
   Merkle de la venta correspondiente (Fase 1) — cuando esa venta entre a un
   bloque, su co-firma queda indexada y auditable, tal como describe la
   capa "Origen" de §6 del diseño.
6. Solo entonces conectar con Fase 2 real (una vez desplegada/fondeada)
   para que `settledTxHash` deje de ser opcional.
