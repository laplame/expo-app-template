# Reglas — dameCodigo (app)

## Código

- Pantallas en `src/screens/`. Navegación solo en `src/navigation/`. No migrar a Expo Router salvo pedido explícito.
- UI con Gluestack y los tokens de `src/theme`. No hardcodear un tema paralelo.
- Tema por defecto: `gold` (`DEFAULT_APP_THEME_ID`).
- Cadenas de usuario en i18n, español e inglés.
- `src/version.ts` solo cambia con `npm run version:bump` (o patch/minor/major).
- Dependencias de Expo: `npx expo install`.
- `postinstall` corre `patch-package`. No revertir parches sin saber por qué existen.

## API y roles

- Endpoints nuevos se acuerdan con `sites/link4deal`. No inventar rutas que el server no tiene.
- Respetar la matriz de roles del backend. Un consumidor no ve el panel de superusuario.
- Gaps conocidos de Home / cupones / tienda: `docs/BACKLOG_GAPS_V1.md`. No “arreglar” un placeholder marcándolo como feature nueva si el gap ya dice que falta API.

## Cripto

- No conectar stealth addresses a una pantalla.
- No desplegar, registrar ni anunciar nada on-chain.

## APK y firma

- APK local: `npm run apk:local`. Nombre `damecodigo_YYYYMMDD_HHMMSS.apk`.
- Si `INSTALL_FAILED_UPDATE_INCOMPATIBLE` en `com.shatec.link4deal`: `npm run android:uninstall` y reinstalar. No rotar keystores para sortear eso.

## Git

- No commitear `.env`, APK ni `node_modules`.
- Commits solo si se piden.
