# Arquitectura — dameCodigo (app)

## Stack

- Expo SDK 54, React Native 0.81, New Architecture, Reanimated 4.
- Navegación: React Navigation 7 (drawer + stacks) en `src/navigation/`. No es Expo Router. La entrada es `App.tsx` / `index.ts`.
- UI: Gluestack (`@gluestack-ui/themed`).
- Temas: `src/theme/appThemes.ts`, `useAppTheme.ts`, `useBrandTheme.ts`.
- i18n: `src/i18n`.
- `android/` e `ios/` existen y el APK local sale de Gradle. No borrar esas carpetas para “regenerar con prebuild” sin revisar parches en `patches/` y `plugins/`.

## Dónde vive cada cosa

| Ruta | Rol |
|------|-----|
| `src/screens/` | Pantallas |
| `src/components/` | UI reutilizable |
| `src/services/` | Clientes de API |
| `src/navigation/` | Drawer y stacks |
| `src/theme/` | Temas |
| `src/version.ts` | Versión generada por `scripts/bump-version.js`. No editar a mano. |
| `docs/` | Flujos, gaps y fases (incluye cripto). Es spec, no runtime. |
| `features/` | Notas Gherkin de features base |

## Datos

- La app consume la API de Link4Deal / damecodigo.com. No abre Mongo desde el teléfono.
- Imágenes de promo: Cloudinary, con el flujo ya descrito en `features/CLOUDINARY.md` y `features/MEDIA_UPLOAD.md`.
- Auth y roles deben coincidir con `sites/link4deal` (`ROLES_ACCESS.md`). Verificar con `npm run verify:auth-roles` cuando se toque auth.

## APK

`npm run apk:local` → `./build-apk.sh` → `damecodigo_YYYYMMDD_HHMMSS.apk` y symlink `damecodigo-latest.apk` en la raíz.

## Cripto

`docs/PHASE_4_STATUS.md`: núcleo stealth portado y probado contra vectores de referencia; sin UI y sin anuncio on-chain. Tratarlo como librería latente.
