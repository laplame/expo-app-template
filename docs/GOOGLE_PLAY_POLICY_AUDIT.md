# Auditoría de cumplimiento Google Play — dameCodigo (link4deal)

**Fase 1 — solo lectura. Generado 2026-10-15. Sin cambios de código.**

Este documento es un inventario de riesgos de política de Google Play para la app `com.damecodigo.app` (nombre Expo `link4deal`). No se modificó ningún archivo del proyecto ni se ejecutó `expo prebuild` (el proyecto usa carpeta `android/` manual).

## Resumen de configuración actual

| Clave | Valor encontrado | Fuente |
|---|---|---|
| expo.name / slug | link4deal | app.json |
| expo.version | 1.0.0 | app.json |
| android.package / applicationId | com.damecodigo.app | app.json / android/app/build.gradle |
| android namespace (Gradle) | com.shatec.link4deal | android/app/build.gradle |
| versionCode | 15 | android/app/build.gradle |
| versionName | 1.1.0 | android/app/build.gradle |
| orientation (Expo) | portrait (bloqueada) | app.json |
| android:screenOrientation (manifest) | portrait (bloqueada, hardcodeado en MainActivity) | AndroidManifest.xml |
| edgeToEdgeEnabled | true | android/gradle.properties (NO está en app.json) |
| newArchEnabled | true | android/gradle.properties |
| hermesEnabled | true | android/gradle.properties |
| compileSdk / targetSdk / minSdk / ndkVersion (default del plugin si no hay override) | compileSdk 35, targetSdk 35, minSdk 24, ndk 27.1.12297006, buildTools 35.0.0 | fallback en `ExpoRootProjectPlugin.kt` de expo-modules-autolinking — **el valor real depende del catálogo de versiones de Expo SDK 57.0.13 y no quedó verificado estáticamente**; confirmar con `./gradlew :app:properties` o logs de EAS Build |
| Expo SDK / RN | expo ^57.0.9 (resuelto 57.0.13) / react-native 0.86.2 | package.json |
| Librerías crypto/wallet clave | @metamask/sdk-react-native ^0.3.12, ethers ^6.16.0, expo-crypto, react-native-qrcode-svg | package.json |
| usesCleartextTraffic | true (forzado con tools:replace) | AndroidManifest.xml (fragmento base) |
| Firma release | signingConfigs.release lee de keystore.properties, solo se activa con `-Pdamecodigo.releaseSign=true` | android/app/build.gradle |
| Deep link / App Links | scheme `damecodigo` + autoVerify=true para www.damecodigo.com / damecodigo.com | AndroidManifest.xml |
| Privacy Policy URL | NO encontrada en app.json, código fuente ni docs | grep en repo |

---

## 1. Orientación / Resizability (pantallas grandes)

| # | Archivo:línea | Severidad | Hallazgo | Arreglo propuesto o Riesgo |
|---|---|---|---|---|
| 1.1 | app.json → `expo.orientation` | Alta | `"orientation": "portrait"` bloquea la app a vertical en toda la app, sin excepción por tablet/foldable. | Google Play (desde 2024) penaliza con advertencias de calidad y menor visibilidad en Play Console a apps que bloquean orientación y no soportan pantallas grandes/resizability. Riesgo: warning en "App quality" del Play Console, no bloqueo duro de publicación aún, pero sí de descubribilidad y posible rechazo futuro en políticas de "Large screen". |
| 1.2 | android/app/src/main/AndroidManifest.xml → `<activity android:screenOrientation="portrait">` | Alta | La actividad principal fija `screenOrientation="portrait"` a nivel nativo (duplica el bloqueo de app.json), y no declara `resizeableActivity="true"` ni `android:supportsPictureInPicture`. | Alinear con la política de "responsive/resizable" de Android: considerar quitar `screenOrientation="portrait"` o al menos permitir `resizeableActivity="true"` para tablets/Chromebooks, aunque el layout interno siga optimizado para portrait. |
| 1.3 | app.json → `ios.supportsTablet: true` vs Android sin soporte equivalente | Media | iOS declara soporte de tablet, pero Android está bloqueado a portrait y no hay equivalente de "supportsTablet". | Inconsistencia de producto entre plataformas; si no se va a soportar tablets Android, documentarlo como decisión consciente (no es un bloqueador de Play, pero sí incoherencia a resolver). |
| 1.4 | Código fuente (no auditado línea por línea en este pase) | Baja | No se verificó exhaustivamente el uso de `Dimensions.get()` fijo en el import vs `useWindowDimensions()` en todas las pantallas. | Revisar en fase 2 con grep dedicado (`Dimensions.get(`) antes de habilitar resizability, para evitar layouts rotos si se quita el bloqueo de orientación. |

## 2. Edge-to-edge

| # | Archivo:línea | Severidad | Hallazgo | Arreglo propuesto o Riesgo |
|---|---|---|---|---|
| 2.1 | android/gradle.properties → `edgeToEdgeEnabled=true` | OK | Edge-to-edge está habilitado a nivel Gradle. | Ninguno, correcto. |
| 2.2 | app.json | Media | No existe la clave `android.edgeToEdgeEnabled` en app.json (fuente de verdad de Expo). Al ser proyecto con carpeta `android/` manual, Expo no sincroniza esto automáticamente, por lo que gradle.properties puede desalinearse si alguien regenera config desde app.json en el futuro. | Agregar `"edgeToEdgeEnabled": true` a `expo.android` en app.json para que quede documentado como fuente única, aunque hoy no cause fallo porque el android/ manual ya lo tiene activo. |
| 2.3 | targetSdk real sin confirmar (ver tabla resumen) | Media | Si targetSdk efectivo es 35, edge-to-edge forzado (no opcional) aplica recién desde targetSdk 36 (Android 16); con 35 el comportamiento edge-to-edge es el configurado manualmente, lo cual coincide con lo encontrado (`edgeToEdgeEnabled=true`). Si el build real resuelve a targetSdk 36, hay que verificar que ninguna pantalla use `windowOptOutEdgeToEdgeEnforcement` ni dependa de insets no gestionados. | Confirmar targetSdk real del build (`./gradlew :app:properties`) y revisar pantallas con contenido pegado a status bar/nav bar si targetSdk ≥ 36. |

## 3. Soporte de tamaño de página de 16 KB (NDK)

| # | Archivo:línea | Severidad | Hallazgo | Arreglo propuesto o Riesgo |
|---|---|---|---|---|
| 3.1 | node_modules (búsqueda de `.so`) | Media | Se encontraron librerías nativas `.so` en `expo-modules-core`, `react-native-gesture-handler`, `react-native-reanimated`, `react-native-screens`, `react-native-worklets`. No se encontró `.so` nativo de MetaMask SDK ni `ethers` (son JS/TS puro), lo cual reduce el riesgo específico de las libs cripto. | Confirmar que las versiones instaladas de reanimated/gesture-handler/screens/worklets sean las más recientes compatibles con alineación de 16 KB (requerido por Play desde nov 2025 para apps con código nativo). Ejecutar `zipalign`/verificación de alineación en el AAB final antes de subir. |
| 3.2 | android/build.gradle, android/app/build.gradle | Baja | No se fija explícitamente `ndkVersion` en el build.gradle del proyecto (usa default de expo-modules-autolinking, ~27.1.x). | AGP/NDK recientes (≥27) ya generan binarios alineados a 16 KB por defecto; verificar con `ndkVersion` real resuelto y no fijar manualmente una versión antigua de NDK. |

## 4. KYC / Verificación de identidad

| # | Archivo:línea | Severidad | Hallazgo | Arreglo propuesto o Riesgo |
|---|---|---|---|---|
| 4.1 | app.json → `ios.infoPlist.NSFaceIDUsageDescription` / docs/kyc_whatsapp_backend_spec.md | Alta | La app hace KYC completo: biometría (Face ID/huella), verificación de WhatsApp por OTP, y presumiblemente captura de documento de identidad (no confirmado en este pase qué pantalla captura el documento). El flujo real: usuario llena KYC → (opcional) OTP WhatsApp → biometría. | Google Play exige para apps con verificación de identidad/datos sensibles: (a) disclosure explícito antes de pedir cámara/biometría para KYC, (b) declaración de "Personal and Sensitive Info" en Data Safety, (c) si hay custodia de fondos/cripto, declaración adicional de servicios financieros. No se encontró en este repo una pantalla de consentimiento/disclosure explícita previa a la captura biométrica (ver 4.2). |
| 4.2 | src/context/VerificationAccessContext.tsx, pantallas KYC (no enumeradas línea por línea) | Media | No se encontró, por grep de palabras clave ("consent", "disclosure", "aviso de privacidad", "acepto"), una pantalla de consentimiento explícito previa a biometría/KYC. Puede existir con otro naming y no haberse detectado. | Verificar manualmente que exista una pantalla de "prominent disclosure" (texto + botón de aceptar) ANTES de activar Face ID/cámara para KYC, tal como exige la política de Permisos Sensibles y la de Datos Personales de Play. Si no existe, es bloqueante para la declaración de Data Safety. |
| 4.3 | docs/kyc_whatsapp_backend_spec.md | Media | El backend de verificación OTP por WhatsApp aún no está implementado (`EXPO_PUBLIC_KYC_WHATSAPP_REQUIRED` normalmente en `false`); mientras tanto el KYC se completa sin verificar el teléfono, guardando `phoneWhatsappVerificationStatus: "not_required_until_provider_configured"`. | No es un bloqueador de Play per se, pero si el formulario de Play Console declara verificación telefónica como parte del KYC, debe coincidir con el comportamiento real (actualmente degradado/opcional). |
| 4.4 | General — categoría de app | Alta | Dado que la app hace KYC + custodia de direcciones cripto + pagos vía QR, es muy probable que caiga bajo la política de **Financial Services** de Play, que exige declarar el tipo de servicio financiero y, en ciertos países, evidencia de licencia/registro regulatorio. | Esto es un ítem de negocio/legal, no de código: antes de publicar, el equipo debe decidir la categoría declarada en Play Console y reunir evidencia (licencias, registros) si aplica en las jurisdicciones objetivo. |

## 5. Cripto / DeFi / Wallet

| # | Archivo:línea | Severidad | Hallazgo | Arreglo propuesto o Riesgo |
|---|---|---|---|---|
| 5.1 | docs/DATA_FLOW_BILLETERA_DEFI_MAPA_NYC.md, package.json (@metamask/sdk-react-native, ethers) | Alta | WalletScreen gestiona direcciones y balances reales de ETH, Polygon/MATIC, BTC, BCH, XRP, SOL, además de un token propio "LUXAE" (ledger de loyalty). Incluye modal de pagar/cobrar vía QR y conexión directa con MetaMask SDK. Esto es, funcionalmente, un **wallet cripto multi-chain integrado**, no solo visualización de saldos. | Esto activa directamente la política de Criptomonedas de Google Play (apps de wallets/exchanges). Riesgos: (a) posible exigencia de declarar la app bajo la categoría de servicios financieros/cripto con información adicional en Play Console: entidad regulada, jurisdicción, licencias de operación de MSB/VASP según país; (b) Play Billing NO puede usarse para vender/comprar cripto — confirmar que ninguna compra de cripto o del token LUXAE ocurre a través de Google Play Billing (debe ir por rieles propios/fuera de la app si existe compra con dinero fiat); (c) posible rechazo o suspensión si el modelo de negocio no está claramente dentro del alcance permitido (ej. exchanges no regulados). |
| 5.2 | docs/INFLUENCER_TOKEN_SETTLEMENT_MONGO.md (no detallado en este pase) | Media | Existe un sistema de settlement de tokens para influencers, lo que suma otra capa de distribución de valor/tokens a terceros. | Revisar si este mecanismo involucra transferencia de valor monetario real (no solo puntos de loyalty) — si es así, se agrega otro ángulo bajo la política financiera/cripto de Play. Documentar el modelo exacto (¿es solo un punto de loyalty interno "LUXAE" sin valor de cambio externo, o es cripto real transferible?). |
| 5.3 | General | Alta | No hay evidencia en este pase de una declaración/disclosure in-app de riesgos de cripto (volatilidad, no reembolsable, custodia no custodiada por la empresa, etc.) antes de que el usuario use el wallet. | Play exige transparencia clara sobre qué hace la app con fondos cripto (custodial vs no-custodial). Confirmar y, si falta, agregar disclosure antes del submission a Play Console — es más una gestión de producto/legal que de código, pero condiciona la aprobación. |

## 6. Permisos declarados vs usados

| # | Archivo:línea | Severidad | Hallazgo | Arreglo propuesto o Riesgo |
|---|---|---|---|---|
| 6.1 | AndroidManifest.xml (manifest generado por autolinking) | Alta | Se declaran `ACCESS_COARSE_LOCATION` y `ACCESS_FINE_LOCATION` pero el contexto de la app (mapa de promociones "NYC", según docs/DATA_FLOW_BILLETERA_DEFI_MAPA_NYC.md) sugiere que sí se usa ubicación para el mapa de promociones — no se verificó en este pase si hay disclosure explícito in-app antes de solicitar ubicación fina. | Confirmar pantalla de disclosure de ubicación antes del permission prompt nativo (requerido por Play para ubicación en background/fine location). Si el uso es solo foreground para mostrar el mapa, considerar si `ACCESS_FINE_LOCATION` es realmente necesaria o si `ACCESS_COARSE_LOCATION` basta (principio de mínimo permiso). |
| 6.2 | AndroidManifest.xml → `CAMERA` | Alta | Cámara usada en `src/components/WalletQrCameraPanel.tsx` (escaneo QR para pagos) y `src/components/NostrFriendQrScanModal.tsx`. app.json declara `NSCameraUsageDescription` en iOS pero Android no tiene un string de disclosure equivalente centralizado (Android no usa infoPlist; el disclosure debe ser una pantalla in-app). | Play exige disclosure "prominente" antes de pedir cámara para escaneo relacionado a pagos. Verificar que `WalletQrCameraPanel` muestre texto explicativo antes de activar la cámara (no solo el permission prompt del sistema). |
| 6.3 | AndroidManifest.xml → `USE_BIOMETRIC`, `USE_FINGERPRINT` | Media | Permisos biométricos declarados, consistentes con el KYC con Face ID/huella. | Confirmar disclosure in-app (ver hallazgo 4.2) — mismo gap. |
| 6.4 | AndroidManifest.xml → `SYSTEM_ALERT_WINDOW` (aparece duplicado en dos fragmentos de manifest) | Alta | Permiso de "dibujar sobre otras apps" declarado. Este permiso es sensible y frecuentemente asociado a apps de fraude/overlay; Play revisa manualmente su uso y puede exigir justificación explícita o rechazar si no hay un caso de uso claro y visible al usuario. | Si no hay una función visible que dibuje overlays sobre otras apps, ELIMINAR este permiso (probablemente viene de una librería legacy/debug, ej. para mostrar overlays de dev). Si es necesario, documentar el caso de uso exacto para la declaración de Play Console ("permissions declaration form"). |
| 6.5 | AndroidManifest.xml → `RECORD_AUDIO` | Media | Permiso de audio declarado; no se identificó en este pase qué feature lo usa (no se vio en WalletScreen/KYC docs). | Verificar qué componente usa audio (¿notas de voz, verificación KYC con video+audio?) y documentar el propósito para Data Safety / permisos declarados. |
| 6.6 | AndroidManifest.xml → `READ_EXTERNAL_STORAGE`/`WRITE_EXTERNAL_STORAGE` con `maxSdkVersion="32"` | OK | Correctamente acotados a versiones antiguas de Android (patrón recomendado desde scoped storage). | Ninguno. |
| 6.7 | AndroidManifest.xml → `POST_NOTIFICATIONS`, `VIBRATE`, `INTERNET` | OK | Permisos estándar, bajo riesgo. | Ninguno. |

## 7. Exactitud del formulario Data Safety

| # | Archivo:línea | Severidad | Hallazgo | Arreglo propuesto o Riesgo |
|---|---|---|---|---|
| 7.1 | General (KYC + wallet + ubicación + influencer) | Alta | Categorías de datos que debería declarar el Data Safety form, según lo encontrado en código/docs: (a) Información personal (nombre, datos de identidad/documento vía KYC), (b) Datos biométricos (Face ID/huella), (c) Número de teléfono (verificación WhatsApp OTP), (d) Ubicación aproximada/precisa (mapa de promociones), (e) Información financiera (direcciones de wallet, balances cripto, historial de transacciones LUXAE), (f) Actividad en la app (uso de promociones, red de influencers). | Verificar que el formulario de Data Safety en Play Console incluya TODAS estas categorías, con su propósito (funcionalidad de la app, no publicidad salvo que se confirme lo contrario) y si se comparten con terceros (ej. proveedor OTP de WhatsApp/Twilio, RPCs de blockchain externos como `eth.llamarpc.com`). |
| 7.2 | No se encontró URL de política de privacidad | Alta | No existe `privacyPolicyUrl` ni similar en app.json `extra`, ni referencias a una URL de política de privacidad en el código fuente ni en los docs revisados. | Play Console EXIGE una URL de política de privacidad pública y accesible para cualquier app, y es obligatoria para apps que declaran datos sensibles (KYC/biometría/financiero) — sin esto, el listado no puede publicarse. Confirmar si existe una página en www.damecodigo.com con la política y enlazarla en Play Console (no es necesariamente un archivo de este repo). |
| 7.3 | RPCs externos (eth.llamarpc.com, APIs BTC/BCH/XRP/Solana) | Media | Las direcciones de wallet del usuario se consultan contra RPCs/APIs públicas de terceros para obtener balances, lo cual implica que esas direcciones (y por extensión, patrones de uso financiero) se exponen a esos terceros. | Declarar estos terceros en Data Safety si corresponde ("compartición de datos financieros con terceros para funcionalidad de la app"), y evaluar si conviene proxear estas llamadas vía backend propio para reducir exposición de IP/direcciones del usuario a RPCs públicos. |

## 8. Configuración de firma (signing)

| # | Archivo:línea | Severidad | Hallazgo | Arreglo propuesto o Riesgo |
|---|---|---|---|---|
| 8.1 | android/app/build.gradle → `signingConfigs.release` | OK | Lee correctamente `LINK4DEAL_RELEASE_STORE_FILE/PASSWORD/KEY_ALIAS/KEY_PASSWORD` desde `keystore.properties` si el archivo existe, con `file(...)` relativo al root del proyecto Android (resolución de ruta correcta, no hardcodea una ruta absoluta rota). | Ninguno, la lectura está bien implementada. |
| 8.2 | android/app/build.gradle → `buildTypes.release.signingConfig` | Media | La firma de release solo se activa si se pasa la property `-Pdamecodigo.releaseSign=true` en el comando de build; si se olvida ese flag, el release build queda firmado con la keystore de DEBUG. | Riesgo operativo (no de política de Play directamente, pero puede causar subir un AAB mal firmado o, peor, fallar el upload por firma inconsistente con una versión previa). Documentar claramente este flag en el proceso de release/CI y considerar fallar el build si se detecta `assembleRelease`/`bundleRelease` sin el flag en un pipeline de producción. |
| 8.3 | android/keystore.properties | Baja | Confirmado que existe con las 4 claves esperadas (no se leyeron los valores, solo la presencia de las claves, por seguridad). | Confirmar que este archivo NO esté trackeado en git (debe estar en `.gitignore`) dado que contiene credenciales de firma. |

## 9. Deep links / App Links

| # | Archivo:línea | Severidad | Hallazgo | Arreglo propuesto o Riesgo |
|---|---|---|---|---|
| 9.1 | AndroidManifest.xml → intent-filter `android:autoVerify="true"` para `www.damecodigo.com` / `damecodigo.com` | Media | El manifest espera que `.well-known/assetlinks.json` esté publicado en ese dominio (según el comentario del propio manifest), pero este repo no puede verificar que el archivo esté efectivamente publicado y correcto (está fuera del repo de la app). | Verificar en producción que `https://www.damecodigo.com/.well-known/assetlinks.json` y `https://damecodigo.com/.well-known/assetlinks.json` existen y contienen el fingerprint SHA-256 correcto de la keystore de release; si no, los App Links no verificarán y Play puede marcarlo en el reporte de "App content" / Deep Links. |
| 9.2 | AndroidManifest.xml → scheme custom `damecodigo://` | OK | Esquema custom declarado correctamente junto con el App Link verificado; es un patrón válido de fallback. | Ninguno. |

## 10. minSdk / targetSdk

| # | Archivo:línea | Severidad | Hallazgo | Arreglo propuesto o Riesgo |
|---|---|---|---|---|
| 10.1 | android/app/build.gradle → `minSdkVersion rootProject.ext.minSdkVersion` / `targetSdkVersion rootProject.ext.targetSdkVersion` (sin override explícito en android/build.gradle) | Media | Los valores reales de `compileSdk`/`targetSdk`/`minSdk` NO están fijados explícitamente en este proyecto; dependen del catálogo de versiones embebido en `expo-modules-autolinking` para Expo SDK 57.0.13, que no se pudo resolver de forma 100% estática en este pase (el fallback hardcodeado en el plugin es 35/35/24, pero probablemente el catálogo real de Expo SDK 57 define valores más nuevos, posiblemente compileSdk/targetSdk 36 dado que estamos en oct-2026). | **Acción recomendada antes de cualquier submission**: ejecutar `./gradlew :app:properties 2>&1 | grep -i sdk` (o revisar el log de un build de EAS) para confirmar compileSdk/targetSdk reales. Google Play exige target API 35 como mínimo desde ago-2025, y es muy probable que ya exija API 36 para nuevas apps/updates hacia ago-2026 — si el proyecto resuelve a targetSdk 35 y la fecha de corte de 36 ya pasó, esto bloquearía la publicación de actualizaciones. |

## 11. Categoría de app / declaración de servicios financieros

| # | Archivo:línea | Severidad | Hallazgo | Arreglo propuesto o Riesgo |
|---|---|---|---|---|
| 11.1 | Negocio/Play Console (no es código) | Alta | Dada la combinación KYC (identidad + biometría) + wallet cripto multi-chain + QR de pagos + red de influencers/settlement de tokens, esta app encaja en la intersección de las políticas de **Financial Services** y **Cryptocurrency** de Google Play, que son de las categorías con mayor escrutinio y tasa de rechazo/suspensión. | Esto NO se resuelve con cambios de código. Se recomienda, antes de enviar a revisión: (a) confirmar con el equipo legal/compliance si se requiere declarar la app como servicio financiero regulado en las jurisdicciones objetivo (México/EEUU dado "NYC" en los docs), (b) preparar evidencia de licencias si aplica, (c) revisar la política de Cryptocurrency de Play punto por punto contra las features reales del wallet, (d) decidir y documentar si el modelo es custodial o no-custodial, ya que la respuesta cambia los requisitos de la política. |

---

## Conclusión del pase

Los hallazgos de mayor severidad no son, en su mayoría, bugs de código sino: (1) falta de declaraciones/disclosures explícitos verificables (privacidad, consentimiento KYC, uso de ubicación/cámara), (2) incertidumbre sobre el targetSdk real resuelto por el toolchain de Expo 57, y (3) el riesgo estructural de que esta app, por diseño de producto (KYC + wallet cripto multi-chain + pagos QR + settlement de tokens a influencers), cae directamente en las dos políticas de Play más estrictas (Financial Services y Cryptocurrency), lo cual requiere una decisión de negocio/legal antes de poder predecir si Play aprobará el listado, independientemente de qué tan bien esté implementado el código.

---

## Estado de remediación (2026-10-16, plan de envío a 3 días)

Verificación posterior a este audit encontró que existe una distribución `play`
(`src/features.ts`, `build-apk.sh <flavor> play`, `metro.config.js`) que pone
`FEATURE_CRYPTO=false`, redirige cualquier deep link a pantallas de wallet
(`CryptoScreenGate.tsx`) y excluye del **bundle JS** `ethers`/RPCs/`coingecko.ts` — no solo
oculto en UI. Esto no estaba documentado en el pase original.

**Corrección importante tras generar y revisar el AAB real (2026-10-16)**: la exclusión por
`metro.config.js` solo cubre el bundle JS. El autolinking nativo de Android (independiente del
bundle JS) seguía enlazando `@metamask/sdk-react-native` → `io.metamask.androidsdk` →
`io.metamask.ecies` en el AAB de Play — una librería nativa con el nombre de la SDK de MetaMask
en el binario, y además sin alinear a 16 KB. Esto se corrigió agregando `react-native.config.js`
en la raíz, que excluye ese paquete del autolinking de Android cuando
`DAMECODIGO_DISTRIBUTION=play`. Confirmado con el AAB reconstruido: sin `libecies.so`, sin
strings de `ethers`/`walletconnect`/`JsonRpcProvider`/RPCs, 25/25 librerías nativas alineadas a
16 KB. Con esta corrección, **5.1/5.2/5.3/11.1 (Financial Services/Cryptocurrency) quedan
mitigados de raíz tanto a nivel JS como nativo**, mientras el AAB subido a Play sea el de la
distribución `play`. Detalle completo en `GOOGLE_PLAY_SUBMISSION_CHECKLIST.md`.

Resuelto con cambios de código (2026-10-16):

- **6.4** `SYSTEM_ALERT_WINDOW` — sin uso real encontrado en dameCodigo (a diferencia de BizneAI). Eliminado de `android/app/src/main/AndroidManifest.xml`.
- **6.5** `RECORD_AUDIO` — sin uso real confirmado con el equipo. Eliminado del mismo manifest.
- **6.1** Disclosure de ubicación antes del prompt del OS — agregado en `PromotionsMapScreen.tsx` y `MallOrderScreen.tsx` (los dos únicos puntos donde se pedía ubicación automáticamente al entrar a la pantalla, sin acción previa del usuario). Los demás usos de `requestForegroundPermissionsAsync` (`HomeScreen.tsx`, `UploadPromotionsScreen.tsx`, `ChallengesUploadScreen.tsx`, `GPSNavigationComponent.tsx`) están detrás de una acción explícita del usuario (botón "redimir cupón GPS", "usar mi ubicación", "navegar") — disclosure contextual ya aceptable, no se tocaron.
- **4.2** Consentimiento explícito de KYC/biometría — `NYCScreen.tsx` ya mostraba explicación de qué es KYC y por qué se pide biometría (`t.whatIsKyc`/`t.whyKycText`, visible antes del formulario), pero sin gesto afirmativo. Se agregó un checkbox de consentimiento con link a la política de privacidad, requerido antes de que `handleSubmitWithBiometric` llame a biometría.
- **10.1** targetSdk/compileSdk — forzados explícitamente a 36 en `android/build.gradle` (mismo fix ya aplicado en BizneAI), en vez de depender del fallback de Expo SDK 57.
- **7.2** Política de privacidad — **sí existe**, publicada en `sites/link4deal` (`/privacidad`, `/privacy` → `PrivacyPage.tsx`). El hallazgo original decía "no se encontró"; solo faltaba confirmar la URL pública real y pegarla en Play Console (pendiente de cuenta, no de código).

Pendiente (no es código, ver plan de 3 días):

- Pegar la URL de `/privacidad` (ya confirmada en producción, HTTP 200) en Play Console.
- Formulario de Data Safety ajustado a lo que el AAB `play` realmente contiene (sin declarar cripto/financiero).
- **9.1 encontrado roto en producción**: `assetlinks.json` devolvía el `index.html` de la SPA (200 con `Content-Type: text/html`), no el JSON — la verificación de App Links estaba fallando en silencio. Archivo real creado en `sites/link4deal/public/.well-known/assetlinks.json`; falta desplegar el sitio y, si la app usa Play App Signing, confirmar que el SHA-256 ahí coincide con el de Play Console (puede ser distinto del keystore de subida local). Detalle en `GOOGLE_PLAY_SUBMISSION_CHECKLIST.md`.
- 11.1 (categoría de app) ya no aplica si se sube la distribución `play`; si en algún momento se sube la `web`, vuelve a aplicar íntegro.
