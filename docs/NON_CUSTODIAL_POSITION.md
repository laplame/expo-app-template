# Postura "no custodio / no servicio financiero" — BizneAI y dameCodigo

Verificado contra el código real el 2026-10-16, antes de redactar cualquier texto para Apple o
Google. El objetivo: poder afirmar ante App Store Review y Play Console que ninguna de las dos
apps es un exchange, wallet custodial, ni servicio financiero — sin que la afirmación choque con
lo que la app realmente hace.

## Estado actual (2026-10-16): generación de wallet Polygon pausada en ambas apps

Para que la afirmación "no somos wallet, solo vinculamos direcciones propias del usuario" sea
**estrictamente cierta y no solo matizada**, la función de generar una dirección Polygon/EVM
dentro de la app se pausó a propósito en ambos lados, detrás de una constante
`FEATURE_POLYGON_WALLET_GENERATION = false`:

- BizneAI: `src/components/CryptoAddressManager.tsx` (botón "Generar dirección Polygon"
  oculto; `handleGenerateUsdlxePolygonWallet` corta en el primer `if`).
- dameCodigo: `src/components/WalletAddressSection.tsx` (botón `generateLink4Deal` oculto en
  `WalletEvmImportBlock`; ambas copias de `runGeneratePolygonWallet` cortan en el primer `if`).

El resto de la función (vincular la dirección de una wallet externa propia, para cualquier red)
sigue activo sin cambios — eso es exactamente lo que sostiene la afirmación "no custodio".

**Reactivar solo junto con el respaldo legal correspondiente.** Mientras tanto, usar la versión
**sin matizar** del texto más abajo (quitando la mención a Polygon/EVM) para Play
Console/App Store Review, ya que hoy ninguna de las dos apps genera wallets dentro de sí misma.

## Qué hace realmente cada app (verificado en código)

| | BizneAI (`app/BizneAI`) | dameCodigo (`app/dameCodigo`) |
|---|---|---|
| Direcciones de BTC/BCH/XRP/SOL/otras | El usuario pega la dirección de **su propia** wallet externa en un `TextInput` (`src/components/CryptoAddressManager.tsx`). La app nunca genera ni ve una clave privada para estas redes. | Mismo patrón: los servicios `btcRpc.ts`/`bchRpc.ts`/`xrpRpc.ts`/`solanaRpc.ts` solo consultan saldo de una dirección ya existente, no generan claves. |
| Dirección de Polygon/EVM | **Sí genera una wallet nueva en el dispositivo** (`src/utils/generateEvmWallet.ts`, `ethers.Wallet.createRandom()`) si el usuario lo pide, como alternativa a pegar una dirección propia. La frase semilla se guarda solo con `AsyncStorage` local (`src/services/polygonGeneratedWalletService.ts`) — nunca se manda al backend. | Mismo mecanismo (`src/services/link4dealWallet.ts`, `ethers.Wallet.createRandom()`), pero la clave privada se guarda en `expo-secure-store` (Keychain/Keystore del dispositivo, más fuerte que `AsyncStorage`). Solo la dirección pública se sincroniza al backend (`identitySync.ts`); la clave privada nunca sale del dispositivo. |
| ¿La empresa puede mover o recuperar esos fondos? | No. No hay ninguna ruta de código donde una clave privada o frase semilla llegue al backend. | No. Misma conclusión. |
| ¿Es un exchange? | No — no hay compra/venta de cripto con dinero fiat dentro de la app. | No — mismo caso; LUXAE es un token de recompensas/fidelidad, no se vende con dinero fiat dentro de la app. |

**Conclusión verificada**: la frase correcta es *"no custodiamos fondos; para la mayoría de las
redes el usuario vincula una dirección de su propia wallet externa; para Polygon/EVM la app
puede generar opcionalmente una dirección nueva, cuya clave privada se queda únicamente en el
dispositivo del usuario y nunca llega a nuestros servidores."* La frase **incorrecta** sería
"no somos una wallet" sin matizar, porque la función de generar la dirección de Polygon sí crea
una wallet (no custodial) dentro de la app — un reviewer que pruebe esa función vería lo
contrario de "no somos wallet" si se afirma así, sin la matización.

## Texto para "Notas para el revisor" (App Store Connect) / campo equivalente de Play Console

**Versión vigente** (mientras `FEATURE_POLYGON_WALLET_GENERATION = false` en ambas apps — sin
matizar, porque hoy ninguna de las dos genera wallets dentro de sí misma):

> **{BizneAI | dameCodigo}** no es un exchange de criptomonedas ni una billetera custodial. El
> usuario introduce la dirección de una wallet externa que ya posee (p. ej. su propia wallet de
> Bitcoin o Polygon) — la app solo guarda esa dirección pública para mostrar saldos y facilitar
> pagos/cupones; nunca recibimos, almacenamos ni tenemos acceso a ninguna clave privada. No
> ofrecemos compra/venta de criptomonedas con dinero fiat dentro de la app. Por estas razones no
> nos consideramos un servicio financiero regulado ni un exchange/wallet custodial.

> **English version**: **{BizneAI | dameCodigo}** is not a cryptocurrency exchange or a
> custodial wallet. The user enters an address from an external wallet they already own (e.g.
> their own Bitcoin or Polygon wallet) — the app only stores that public address to display
> balances and facilitate payments/coupons; we never receive, store, or have access to any
> private key. We do not offer fiat-to-crypto purchases inside the app. For these reasons we do
> not consider ourselves a regulated financial service or a custodial exchange/wallet.

**Versión con Polygon/EVM reactivado** (guardar para cuando haya respaldo legal — no usar
mientras la feature esté pausada):

> ... [mismo texto], salvo: "la app ofrece opcionalmente generar una nueva dirección Polygon
> directamente en el dispositivo del usuario; en ese caso la clave privada/frase semilla se
> almacena exclusivamente en el almacenamiento seguro local del dispositivo (nunca en nuestros
> servidores) y no tenemos ninguna forma de acceder, mover o recuperar esos fondos."

## Pendiente de aplicar (ver preguntas al usuario, 2026-10-16)

- [ ] Pantalla de disclosure in-app en BizneAI antes de usar `CryptoAddressManager`/
  `crypto-marketing.tsx` — ver `app/BizneAI/src/components/CryptoDisclosureModal.tsx` (nuevo).
- [ ] Sección nueva en `sites/bizneaiWeb/src/pages/PrivacyPolicyPage.tsx` y
  `PrivacyPolicyPageEn.tsx` con esta misma postura.
- [ ] dameCodigo ya tiene disclosure in-app (`WalletDisclosureContext.tsx`) enfocado en riesgo
  de pérdida de claves; no cubre explícitamente "no somos servicio financiero" — evaluar si
  agregar una línea corta ahí también (fuera de alcance de este pase, no pedido explícitamente).
