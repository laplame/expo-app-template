# Vincular el ID de DameCodigo al POS de BizneAI (cliente + compras)

Estado: **plan de implementación**. El cambio de prefijo (`dev_` → `id_`) ya está aplicado.
El resto de este documento describe trabajo **pendiente**: el backend y los clientes API ya
existen, pero ninguna pantalla de POS los invoca todavía.

## 1. Resumen del hallazgo

Al auditar el flujo "Tu identificación" (pantalla Pay/Receive de DameCodigo/LINK4DEAL,
ver captura del modal `AddressPayReceiveModal`) se encontró que **el 90% de la arquitectura
para vincular ese ID a un cliente de BizneAI y a su historial de compras ya está construida**,
pero no está conectada a ninguna pantalla real de checkout:

| Pieza | Estado | Ubicación |
|---|---|---|
| Generar ID estable por dispositivo/cuenta | ✅ Listo (prefijo corregido) | `app/dameCodigo/src/services/deviceIdentity.ts` |
| Emitir QR cifrado de identidad (`LINK4DEAL-ID`) | ✅ Listo | `sites/link4deal/server/routes/identityQr.js`, `utils/qrCrypto.js` |
| Resolver el QR en servidor (BizneAI → DameCodigo) | ✅ Listo | `sites/bizneaiWeb/server/src/services/dameCodigoIdentityService.ts` |
| Crear/vincular `Customer` + alias (`CustomerIdentity`) | ✅ Listo | `sites/bizneaiWeb/server/src/routes/customerIdentities.ts` |
| Cliente API (móvil BizneAI) | ✅ Listo, **no se llama desde ninguna pantalla** | `app/BizneAI/src/services/dameCodigoIdentityService.ts` |
| Cliente API (POS escritorio) | ✅ Listo, **no se llama desde ninguna pantalla** | `desktop/bizneai_desktop/src/api/customerIdentity.ts` |
| Escaneo en checkout → vincular cliente → vincular venta | ❌ **Falta** | `desktop/bizneai_desktop/src/components/CheckoutModal.tsx`, pantalla equivalente en `app/BizneAI` |
| Wallet Polygon del *owner* (cobro del negocio) | ✅ Listo y conectado | `app/BizneAI/src/components/CryptoAddressManager.tsx` + `.../routes/ownerWallet.ts` |

Es decir: falta una sola pieza — el "pegamento" en la pantalla de cobro que escanea el QR,
resuelve el cliente y lo cuelga de la venta. Todo lo demás (cifrado, backend, modelo de datos)
ya existe y está pensado para esto.

## 2. Cambio de prefijo del Account ID

**Antes:** `dev_<24 hex>` (ej. `dev_df72463daf18fd2e087da0c1`) — generado en
`getOrCreateDeviceId()` (`app/dameCodigo/src/services/deviceIdentity.ts`).

**Ahora:** `id_<24 hex>`. Mismo algoritmo (SHA-256 de `nativeDeviceId|timestamp|random`,
truncado a 24 chars), solo cambia el prefijo visible.

Por qué era seguro cambiarlo sin tocar nada más:
- Ningún código en el monorepo hace `startsWith('dev_')` ni valida el prefijo (se verificó con
  grep en `app/`, `sites/`, `desktop/`). El prefijo es puramente cosmético/semántico.
- El valor **nunca viaja en claro fuera del dispositivo**: se envía cifrado (AES-256-GCM + HMAC)
  dentro del token `LINK4DEAL-ID`; solo el backend de DameCodigo puede descifrarlo
  (`verifyAndDecodeIdentityQrToken` en `qrCrypto.js`). Cambiar el prefijo no afecta la seguridad
  ni la recuperabilidad — el servidor sigue devolviendo el string completo tal cual en
  `POST /api/identity-qr/resolve`.
- Donde sí era visible en claro es en la UI del propio modal (`accountIdLabel` /
  `deviceIdLabel` en `AddressPayReceiveModal.tsx`) — ahí es donde el usuario vio `dev_…` y
  pareció un artefacto de desarrollador.

**No se tocaron** IDs ya emitidos (guardados en `AsyncStorage` bajo `@link4deal/device_id`, y ya
persistidos como alias `kind: 'device'` en `CustomerIdentity` de clientes que ya vincularon). No
hace falta migración: `id_` y `dev_` conviven sin problema porque nada depende del prefijo. Si se
quisiera "limpiar" los `dev_` históricos más adelante, sería un *rename* opcional en
`customer_identities.value` — no es necesario para que el sistema funcione.

Archivos tocados:
- `app/dameCodigo/src/services/deviceIdentity.ts` — prefijo `dev_` → `id_` (dos lugares: hash
  normal y fallback sin red).
- `app/dameCodigo/src/screens/HomeScreen.tsx:504` — mismo cambio en el fallback de error.
- `sites/bizneaiWeb/server/src/models/CustomerIdentity.ts` — comentario actualizado (documentación).

## 3. Arquitectura end-to-end (cómo se recupera el ID desde el QR)

```
┌─────────────────────┐     1. abre "Tu identificación"     ┌──────────────────────────┐
│  App DameCodigo      │ ───────────────────────────────────▶│ getOrCreateDeviceId()    │
│  (cliente final)     │                                      │ → id_xxxxxxxx (local)    │
└──────────┬───────────┘                                      └───────────┬──────────────┘
           │ 2. POST /api/identity-qr/create { deviceId, walletAddress? }  │
           ▼                                                               │
┌──────────────────────────────────────────────────────────────────────┐  │
│ Backend DameCodigo (sites/link4deal/server)                          │◀─┘
│ - Si hay sesión: userId = cuenta real, kind='account'                │
│ - Si no: userId = deviceId, kind='guest'                             │
│ - Cifra { userId, walletAddress, deviceId, kind } → AES-256-GCM+HMAC │
│ - Devuelve qrValue = "LINK4DEAL-ID.v1.<ts>.<iv>.<ct>.<tag>.<sig>"     │
└──────────┬─────────────────────────────────────────────────────────────┘
           │ 3. la app renderiza qrValue como QR (esto es lo que se ve
           │    en pantalla — NO el deviceId en claro, excepto en el
           │    texto "Account ID" visible encima del QR)
           ▼
┌──────────────────────┐   4. el cajero escanea el QR con la cámara del POS
│  Pantalla de cobro    │   (ESTE PASO ES EL QUE FALTA IMPLEMENTAR — sección 4)
│  (BizneAI POS)        │
└──────────┬────────────┘
           │ 5. POST /api/identity-qr/resolve { qrValue }   (server-to-server,
           │    BizneAI → DameCodigo, con DAMECODIGO_API_KEY)
           ▼
┌──────────────────────────────────────────────────────────────────────┐
│ dameCodigoIdentityService.resolveDameCodigoQr()                       │
│ → { userId, kind, deviceId, walletAddress }                           │
└──────────┬─────────────────────────────────────────────────────────────┘
           │ 6. POST /api/shop/:shopId/customer-identities/link { qrValue }
           ▼
┌──────────────────────────────────────────────────────────────────────┐
│ customerIdentities.ts (BizneAI)                                       │
│ - Busca alias (account/device/wallet) ya vinculados a un Customer     │
│ - Si no hay ninguno → needsCustomer: true (el POS pide el nombre)     │
│ - Si hay → upsert de alias contra ese customerId                      │
│ - Devuelve { customer, created, matchedBy, conflicts }                │
└──────────┬─────────────────────────────────────────────────────────────┘
           │ 7. el POS guarda customer.id en el estado de la venta actual
           ▼
┌──────────────────────────────────────────────────────────────────────┐
│ Checkout completa la venta con customerId = customer.id               │
│ → ShopTransaction.customerId (ya existe el campo, string, opcional)   │
└──────────────────────────────────────────────────────────────────────┘
```

**Punto crítico de seguridad a preservar:** el POS (móvil o escritorio) **nunca** intenta
decodificar el token `LINK4DEAL-ID` localmente. Solo lo reenvía tal cual a BizneAI, que lo
resuelve server-to-server contra DameCodigo. Esto ya está así en el código existente
(`resolveDameCodigoQr`, `linkIdentityQr`) — la implementación de checkout debe mantenerlo: no
agregar ningún parseo de `qrValue` en el cliente.

## 4. Lo que hay que construir en el POS

Hay dos superficies de POS en el repo. Ambas necesitan el mismo flujo; ninguna lo tiene hoy.

### 4.1 POS de escritorio (`desktop/bizneai_desktop`)

Punto de entrada: `src/components/CheckoutModal.tsx`. Hoy ese componente solo sabe escanear/
verificar el QR de **cupón de descuento** (`verifyDiscountQr` / `redeemDiscountQr`, de
`api/discountQr.ts`). Los dos QR de DameCodigo se ven casi iguales (misma app, misma cámara) y
se distinguen por prefijo:

- `LINK4DEAL-DISCOUNT` → cupón (ya implementado)
- `LINK4DEAL-ID` → identidad del cliente (**falta**)

Pasos a implementar:

1. **Detectar el tipo de QR antes de decidir qué hacer con él.** En el lector de código de
   `CheckoutModal.tsx`, usar `isIdentityQr(raw)` (ya existe en
   `desktop/bizneai_desktop/src/api/customerIdentity.ts`) para desambiguar antes de llamar a
   `verifyDiscountQr`.
2. **Si es QR de identidad:** llamar a `linkIdentityQr(qrValue)` (mismo archivo). Posibles
   resultados:
   - `success: true, needsCustomer: false` → ya hay un `Customer` vinculado. Setear
     `customerInfo` del carrito (el mismo estado que hoy llena el picker manual de cliente en
     `App.tsx`, líneas ~2688-2727) con `{ customerId: customer.id, name: customer.name }` y
     mostrar un toast tipo "Cliente reconocido: {name}".
   - `needsCustomer: true` → mostrar un modal simple pidiendo el nombre (mismo patrón que ya
     usa el POS para clientes nuevos manuales) y reintentar
     `linkIdentityQr(qrValue, { customerName })`. Esto crea el `Customer` en el mismo paso
     (alta automática — "dar de alta en el sistema como cliente").
   - `conflicts.length > 0` → no bloquear la venta; mostrar un aviso no intrusivo
     ("Este cliente tiene otro identificador ya registrado a nombre de {otro}") y dejar que el
     encargado decida fusionar después con `mergeCustomerIdentities` (ya implementado, falta
     exponer un botón en `CustomerManagement.tsx`).
3. **Ajustar el tipo de `customerId`.** Hoy `customerInfo.customerId` es `number` en todo
   `App.tsx` (viene de `services/customerRegistry.ts`, un registro local/offline-first). El
   `Customer.id` que devuelve BizneAI es **string** (`cliente_<base36>_<rand>`, ver
   `customerIdentities.ts:newCustomerId`). Antes de wire-upear el escaneo hay que resolver este
   desajuste — dos opciones, a decidir por el equipo:
   - **(Recomendado)** Migrar `customerInfo.customerId` a `string` en todo el flujo de checkout
     (`App.tsx`, `customerRegistry.ts`, `appendLedgerEntry`, `recordPurchaseForCustomer`). El
     servidor ya trata `ShopTransaction.customerId` como `String`, así que esto alinea el POS con
     el backend en vez de forzar una conversión numérica artificial.
   - Alternativa: mantener el registro local numérico y guardar el `Customer.id` de BizneAI como
     un campo adicional (`remoteCustomerId`) sin reemplazar el id local — más rápido de hacer pero
     dejas dos IDs paralelos para el mismo cliente, lo que complica reportes y fusiones futuras.
4. **No tocar nada de wallet/Polygon en este flujo.** Si el QR trae `walletAddress`, el backend
   ya lo registra solo como un alias más (`kind: 'wallet'` en `CustomerIdentity`) — el POS no
   necesita leerlo ni mostrarlo. Ver sección 5.

### 4.2 App móvil BizneAI (`app/BizneAI`)

Mismo patrón, pero localizar primero dónde vive la pantalla de cobro/checkout de la app móvil
(equivalente a `CheckoutModal.tsx`) y el componente de escaneo que hoy procesa
`LINK4DEAL-DISCOUNT` (`CryptoMarketingCouponPanel.tsx` ya hace esta distinción de prefijos para
el cupón — es el lugar natural para añadir la rama `isIdentityQr` → `linkIdentityQr`, ambos ya
disponibles en `app/BizneAI/src/services/dameCodigoIdentityService.ts`). Mismas tres
resoluciones (`needsCustomer`, `conflicts`, éxito directo) y mismo cuidado con el tipo de
`customerId` en el estado de carrito/venta de esa app.

### 4.3 Programa de café (si se activa)

`coffeeLoyaltyService.ts` (`app/BizneAI/src/services/`) sigue el mismo patrón — también
construido y también sin ningún llamador. Si el negocio usa el programa de sellos de café,
aplica la misma integración: detectar `LINK4DEAL-COFFEE-` en el escaneo, llamar
`resolveCoffeeLoyaltyQr` → `postCoffeeLoyaltyTransaction('purchase_confirmed', …)` al cerrar la
venta. Es un programa de lealtad aparte del genérico de `customer-identities` (usa
`deviceId`/`userId` directo, no pasa por `Customer`), así que es opcional y no bloquea el punto
4.1/4.2.

## 5. Lógica de wallet Polygon — opaca al cliente, por diseño

Dos flujos distintos usan el mismo QR `LINK4DEAL-ID`, no confundirlos:

| | Alta de cliente (sección 4) | Wallet del negocio (ya implementado) |
|---|---|---|
| Quién escanea | El cajero escanea el QR del **cliente** | El dueño escanea **su propio** QR, una sola vez, en configuración |
| Endpoint | `POST /shop/:shopId/customer-identities/link` | `POST /shop/:shopId/owner-wallet/resolve-qr` |
| Qué hace | Crea/vincula un `Customer`, guarda `walletAddress` como alias de lealtad | Guarda `walletAddress` como la dirección de **cobro** del negocio en LUXAE |
| Dónde ya está conectado | — (pendiente, sección 4) | `app/BizneAI/src/components/CryptoAddressManager.tsx` |
| Middleware | `requireShopAccess` (cualquier rol operativo) | `requireShopOwnerAccess` (solo dueño/admin) |

La dirección Polygon nunca se le pide al cliente ni se le muestra al cajero en texto plano:

- En la app DameCodigo, `formatAddressForUi()` (`src/utils/addressDisplay.ts`) ya enmascara la
  dirección salvo que el usuario haya pasado KYC/KYB (`revealWalletAddresses`).
- En el POS, ni `customerIdentities.ts` ni el cliente API exponen `walletAddress` en ninguna
  respuesta destinada a mostrarse al cajero durante el alta de cliente — solo se persiste como
  fila `kind: 'wallet'` en `CustomerIdentity`, consultable luego vía
  `listCustomerIdentities(customerId)` si alguna pantalla de administración quisiera mostrarla
  (con el mismo criterio de enmascarado/KYC que ya aplica del lado de DameCodigo).
- El cobro en cripto en sí (QR "Pagar" con monto, del mismo modal `AddressPayReceiveModal`) es
  un flujo de pago, no de identidad — no forma parte de este documento. No mezclar su
  implementación con el alta de cliente: comparten pantalla y cámara en la app DameCodigo, pero
  son dos QR y dos endpoints distintos del lado BizneAI.

No hace falta ningún cambio de backend para mantener esta opacidad — ya está así. El trabajo de
la sección 4 solo debe **evitar romperla**: no leer `walletAddress` de la respuesta de
`linkIdentityQr` para mostrarla en la UI de checkout.

## 6. Checklist de implementación

- [x] Prefijo `dev_` → `id_` en `deviceIdentity.ts` / `HomeScreen.tsx`
- [ ] Detectar `LINK4DEAL-ID` vs `LINK4DEAL-DISCOUNT` en el escáner del `CheckoutModal.tsx`
      (desktop)
- [ ] Llamar `linkIdentityQr` y manejar `needsCustomer` / `conflicts` / éxito (desktop)
- [ ] Resolver el desajuste `number` vs `string` de `customerId` (desktop) — ver 4.1 punto 3
- [ ] Repetir 2–4 en la pantalla de cobro de `app/BizneAI`
- [ ] (Opcional) Exponer `mergeCustomerIdentities` en `CustomerManagement.tsx` para resolver
      `conflicts` desde la UI
- [ ] (Opcional) Wire-up de `coffeeLoyaltyService.ts` si el negocio usa el programa de café
- [ ] Confirmar en producción que `DAMECODIGO_API_URL`, `DAMECODIGO_API_KEY`, `QR_ENC_KEY` y
      `QR_SIGN_KEY` están configuradas en ambos lados (BizneAI server y link4deal server) — sin
      esto `resolveDameCodigoQr` falla en runtime aunque el código esté bien

## 7. Plan de prueba manual (end-to-end)

1. Instalar/abrir la app DameCodigo (dispositivo nuevo o reinstalado) → abrir "Tu
   identificación" → confirmar que el `Account ID`/`Device ID` mostrado ahora empieza con `id_`.
2. Con el POS (desktop o móvil) en una venta nueva, escanear ese QR:
   - Debe detectarse como QR de identidad, **no** como cupón de descuento.
   - Si es la primera vez: debe pedir nombre y crear el cliente (`needsCustomer: true` →
     alta).
   - Al reescanear el mismo QR en una segunda venta: debe reconocer al mismo cliente
     (`matchedBy: 'other-identifier'` o `'account'`) sin pedir el nombre de nuevo.
3. Completar la venta y verificar en la base de datos (`shop_transactions` /
   `ShopTransaction`) que `customerId` quedó igual al `Customer.id` recién creado/encontrado.
4. Verificar en `customer_identities` (Mongo) que existe la fila `kind: 'device'` con
   `value` empezando en `id_…` apuntando al mismo `customerId`.
5. Si el cliente tiene cuenta DameCodigo iniciada (no invitado): repetir el escaneo logueado y
   confirmar que se agrega un alias `kind: 'account'` al **mismo** `customerId` del alias
   `device` anterior (continuidad invitado → cuenta, ver comentario en `CustomerIdentity.ts`).
6. Probar el flujo de wallet del dueño por separado (`CryptoAddressManager.tsx`) y confirmar
   que no se mezcla con el alta de cliente: debe ser una pantalla de configuración distinta,
   accesible solo por el dueño/admin.
