# Checklist de envío a Google Play — dameCodigo (distribución `play`)

Generado 2026-10-16, día 2 del plan de envío a 3 días. Complementa
`GOOGLE_PLAY_POLICY_AUDIT.md` (hallazgos) y `GOOGLE_PLAY_BATTERY_OPTIMIZATION_JUSTIFICATION.md`
(ese doc es de BizneAI, no aplica aquí — dameCodigo no declara
`REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`).

## Build

- [x] `android/build.gradle` fuerza `compileSdk`/`targetSdk` a 36 (confirmado con
  `./gradlew :app:properties`: `compileSdkVersion: 36`, `targetSdkVersion: 36`,
  `buildToolsVersion: 36.0.0`, `ndkVersion: 27.1.12297006`).
- [x] AAB generado con `./build-apk.sh consumer play aab` — build exitosa, 32 MB
  (`damecodigo_consumer_play_20261016_044946.aab`).
- [x] Bundle JS verificado (strings sobre `index.android.bundle` extraído del AAB): sin
  `ethers`, sin `MetaMaskSDK`/`walletconnect`/`JsonRpcProvider`, sin ninguna URL de RPC de las
  6 cadenas. Solo quedan 3 menciones literales de "MetaMask" — todas texto de la UI/stub
  (`MetaMaskUnavailableProvider`, copy de "MetaMask is not available..."), no código del SDK.
- [x] **Hallazgo real encontrado y corregido durante esta verificación**: `coingecko.ts`
  (fetch a `api.coingecko.com`) SÍ estaba en el bundle de Play a través de
  `WalletBalanceContext.tsx` (no cubierto por el mapa de stubs de `metro.config.js`, aunque el
  comentario del archivo decía que sí). Corregido agregando
  `src/services/coingeckoDisabledStub.ts` + entrada en `metro.config.js`. Confirmado con una
  segunda build: 0 menciones de "coingecko" en el bundle.
- [x] **Hallazgo más serio, también encontrado y corregido**: el autolinking nativo de Android
  (independiente del bundle JS) seguía enlazando `@metamask/sdk-react-native` → transitiva
  `io.metamask.androidsdk` → `io.metamask.ecies` en **todas** las builds, play incluida —
  `metro.config.js` solo excluye del bundle JS, no del grafo de dependencias Gradle. Resultado:
  `libecies.so` terminaba empaquetado en el AAB de Play con un nombre que delata la SDK
  ("ecies" = la librería de cifrado de MetaMask) y, además, **sin alinear a 16 KB**
  (`p_align 0x1000`, confirmado con `llvm-readelf -l`) — justo el requisito que Play exige desde
  nov-2025 para apps con código nativo. Corregido con `react-native.config.js` nuevo en la raíz
  del proyecto: excluye `@metamask/sdk-react-native` del autolinking de Android/iOS solo cuando
  `DAMECODIGO_DISTRIBUTION=play`. Reconstruido y confirmado: `libecies.so` ya no aparece en el
  AAB, tamaño bajó de 34 MB a 32 MB, y las 25 librerías nativas restantes están alineadas a 16 KB
  (`p_align 0x4000` en las 25, 0 por debajo).
- [x] Alineación de 16 KB confirmada para las 25 librerías `.so` restantes en `arm64-v8a` con
  `llvm-readelf -l` del NDK (`p_align` 0x4000 en todas). Pendiente repetir el mismo chequeo tras
  subir a Play Console (su propio reporte de pre-lanzamiento lo valida de nuevo).

## App Links / `.well-known/assetlinks.json` — hallazgo 9.1

**Encontrado roto en producción durante este pase**: `https://www.damecodigo.com/.well-known/assetlinks.json`
devolvía HTTP 200 pero con `Content-Type: text/html` — era el `index.html` de la SPA (catch-all
de React Router), no el JSON real. El manifest de Android declara
`android:autoVerify="true"` para ese dominio (`AndroidManifest.xml`), así que la verificación de
App Links estaba fallando en silencio.

Causa: el archivo nunca existió en `sites/link4deal/public/.well-known/`, así que
`try_files $uri /index.html;` en `nginx.conf:241` caía siempre al fallback SPA. No hace falta
tocar nginx — con el archivo en `dist/` el `try_files` ya lo sirve como estático.

- [x] Creado `sites/link4deal/public/.well-known/assetlinks.json` con el SHA-256 del keystore de
  release local (`android/release.keystore`, alias `upload`):
  `D8:39:31:E6:FF:E3:40:DA:EB:B2:B3:84:FA:18:D1:9F:89:40:CA:A0:61:64:98:3F:8B:AC:C2:E3:B4:21:84:24`.
- [ ] **⚠️ Verificar antes de confiar en esto**: si la app ya está enrolada en *Play App
  Signing*, Google re-firma el APK/AAB final con su propio certificado antes de distribuirlo —
  el SHA-256 que de verdad hace falta en producción es el de **Play Console → Configuración →
  Integridad de la app → Firma de la app**, no necesariamente el del keystore local de subida.
  Si son distintos, agregar también ese segundo `sha256_cert_fingerprints` al array del JSON
  (puede llevar varios certificados).
- [ ] Desplegar el build del sitio (`pnpm run build` o `build:vps`) al VPS para que el archivo
  quede publicado en producción, y volver a probar:
  `curl -s https://www.damecodigo.com/.well-known/assetlinks.json` (debe devolver el JSON, no
  HTML) y la herramienta de Google
  (Statement List Generator / `https://digitalassetlinks.googleapis.com/v1/statements:list`).

## Privacy policy — hallazgo 7.2

- [x] Ya existe y está publicada: `https://www.damecodigo.com/privacidad` (200, HTML real,
  contenido verificado: cubre KYC, ubicación, cámara, micrófono — confirma explícitamente que
  no se usa audio, consistente con haber quitado `RECORD_AUDIO` del manifest — y biometría).
- [ ] Pegar esa URL en Play Console → Contenido de la app → Política de privacidad.

## Data Safety form

Declarar solo lo que el AAB `play` realmente recolecta (sin wallet/cripto):

- [ ] Información personal (KYC: nombre, documento, fecha de nacimiento, dirección, teléfono).
- [ ] Datos biométricos (huella/rostro, procesados por el OS, no almacenados por la app — según
  `privacidad.html` sección 2).
- [ ] Ubicación aproximada/precisa (mapa de promociones, cupones con radio GPS).
- [ ] Fotos/cámara (QR de cupones, fotos opcionales de perfil/promoción).
- [ ] Identificador de dispositivo (generado localmente, no ad ID — según `privacidad.html`
  sección 3).
- [ ] **No** declarar categoría de datos financieros/cripto si se sube la distribución `play`.

## Disclosures in-app (código ya aplicado, 2026-10-16)

- [x] Ubicación: alerta de disclosure antes del prompt del OS en `PromotionsMapScreen.tsx` y
  `MallOrderScreen.tsx`.
- [x] KYC/biometría: checkbox de consentimiento explícito con link a la política de privacidad
  en `NYCScreen.tsx`, requerido antes de disparar biometría.
- [x] Página pública nueva sobre la billetera cripto (`sites/link4deal` → `/wallet`), con aviso de
  que esa función no está en la build de Play — útil si Play revisa el sitio web vinculado a la
  ficha de la app y encuentra menciones a cripto que no están en el APK/AAB subido.

## Firma

- [x] Confirmado: `-Pdamecodigo.releaseSign=true` + `android/keystore.properties` (4 claves
  presentes, no trackeado en git — `.gitignore:49-50`) es el único camino real a un AAB firmado
  para Play. Sin ese flag, el build queda firmado con debug.

## Pendiente de decisión de negocio/legal (no es código)

- Categoría de app en Play Console sin la etiqueta de servicios financieros/cripto (aplica
  mientras se suba la distribución `play`).
