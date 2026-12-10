# Cómo reactivar la generación de wallet Polygon (BizneAI + dameCodigo)

Contexto para retomar esto más adelante, cuando haya respaldo legal para la frase "la app puede
generar una dirección Polygon por ti" (hoy pausado a propósito, ver
`docs/NON_CUSTODIAL_POSITION.md`). No reactivar nada de esto sin ese respaldo — es justamente lo
que se pausó para poder afirmar sin matices, ante Apple/Google, que ninguna de las dos apps
genera wallets.

## Por qué se pausó (resumen, 2026-10-16)

Ambas apps dejaban que el usuario, además de vincular una dirección de su propia wallet externa
(lo normal, sigue activo), generara **una wallet Polygon/EVM nueva dentro de la app**
(`ethers.Wallet.createRandom()`), no-custodial (la clave privada se queda solo en el
dispositivo), pero sí es "una wallet" en sentido estricto. Eso complicaba poder decir, sin
matizar, "no somos una wallet, solo vinculamos las tuyas" frente a revisión de Apple/Google —
así que se pausó el botón/función en ambas apps y se quitó la mención en la política de
privacidad y el contrato legal, hasta tener claridad legal de cómo encuadrarlo.

## Qué se desactivó y dónde (para reactivar, revertir exactamente esto)

### Código — BizneAI

- `src/components/CryptoAddressManager.tsx`:
  - Constante `const FEATURE_POLYGON_WALLET_GENERATION = false;` (cerca de los imports) →
    cambiar a `true`.
  - Eso ya reactiva: el botón "Generar dirección Polygon" (vuelve a mostrarse) y
    `handleGenerateUsdlxePolygonWallet` (ya no corta en el primer `if`).
  - No hace falta tocar nada más en este archivo — la lógica de generación
    (`generateEvmWalletWithMnemonic`, `storePolygonGeneratedWalletMnemonic`, etc.) nunca se
    borró, solo se dejó de poder alcanzar.

### Código — dameCodigo

- `src/components/WalletAddressSection.tsx`:
  - Misma constante, mismo nombre, cerca de los imports → cambiar a `true`.
  - Reactiva el botón `generateLink4Deal` dentro de `WalletEvmImportBlock` (usado por las dos
    variantes del componente) y ambas copias de `runGeneratePolygonWallet` (ya no cortan en el
    primer `if`).

### Contrato legal — BizneAI (`src/legal/cryptomarketingTermsEs.ts`)

Se quitó la cláusula 8.3 original (la que describía la generación de Polygon) y se renumeró la
siguiente. Para restaurar, en la `CLÁUSULA OCTAVA`, insertar de nuevo **antes** de la cláusula
8.3 actual (la de "proveedor de software no custodial") este párrafo, y renumerar esa última de
vuelta a 8.4:

> 8.3. Para la red Polygon/EVM, el Sistema puede ofrecer de manera opcional la generación de una
> nueva dirección directamente en el dispositivo del Usuario. En dicho supuesto, la clave
> privada y/o frase semilla correspondiente se genera y almacena exclusivamente en el
> almacenamiento local del dispositivo del Usuario, sin que en ningún momento dicha información
> sea transmitida, recibida o almacenada por el Titular en sus servidores o sistemas. En
> consecuencia, el Titular no tiene posibilidad técnica alguna de acceder, mover, congelar,
> recuperar o disponer de los fondos asociados a dicha dirección.

**Antes de restaurar esto, confirmar con legal el texto exacto** — este es el que había, no
necesariamente el que se quiera usar una vez resuelto el encuadre legal.

### Política de privacidad — `sites/bizneaiWeb` (ES y EN)

En `src/pages/PrivacyPolicyPage.tsx` (sección 8) y `PrivacyPolicyPageEn.tsx` (sección 8), se
quitó el párrafo sobre Polygon entre el párrafo de "vincular tu propia wallet" y el recuadro
azul de "Resumen". Restaurar:

> ES: "Para la red Polygon, la app puede ofrecer de forma opcional generar una nueva dirección
> directamente en el dispositivo del usuario. En ese caso, la clave privada y/o frase semilla se
> genera y almacena exclusivamente en el dispositivo del usuario — nunca se transmite ni se
> almacena en nuestros servidores. No tenemos ninguna forma técnica de acceder, mover, congelar
> o recuperar los fondos asociados a esa dirección."

> EN: "For the Polygon network, the app may optionally offer to generate a new address directly
> on the user's device. In that case, the private key and/or seed phrase is generated and stored
> exclusively on the user's device — it is never transmitted to or stored on our servers. We
> have no technical means of accessing, moving, freezing, or recovering the funds associated
> with that address."

### Textos de review (Play Console / App Store Connect)

En `docs/NON_CUSTODIAL_POSITION.md` ya está guardada, sin usar, la "versión con Polygon/EVM
reactivado" del texto para notas de revisor — usar esa en vez de la versión vigente (sin
Polygon) una vez reactivado.

## Checklist para reactivar (en orden)

1. [ ] Confirmar con el equipo legal el encuadre correcto (¿sigue siendo defendible decir "no
   custodial" para esta función? ¿hace falta una licencia/registro en alguna jurisdicción?).
2. [ ] Restaurar el texto del contrato legal de BizneAI (con el texto que legal apruebe, no
   necesariamente el de arriba sin revisar).
3. [ ] Restaurar los párrafos de política de privacidad (ES/EN) en `sites/bizneaiWeb`.
4. [ ] Cambiar `FEATURE_POLYGON_WALLET_GENERATION` a `true` en ambas apps.
5. [ ] Actualizar `docs/NON_CUSTODIAL_POSITION.md`: mover la "versión con Polygon/EVM
   reactivado" a vigente.
6. [ ] Probar en ambas apps que el botón reaparece y el flujo de generación funciona de nuevo
   antes de subir una nueva build a cualquiera de las dos tiendas.
