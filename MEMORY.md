# Memoria — dameCodigo (app)

## Identidad

- Carpeta: `app/dameCodigo`.
- Package: `com.shatec.link4deal`.
- Nombre de cara al usuario: damecodigo (es) / link4deal (en).
- Navegación: React Navigation, no Expo Router.
- Tema default: `gold`.
- Versión: `src/version.ts`, generada. Hoy `1.1.0` (build 4, timestamp 2026-07-04). `app.json` `expo.version` puede ir detrás; al publicar, bump con el script y alinear `app.json`.

## APK

Formato propio de esta app, distinto al de BizneAI:

`damecodigo_YYYYMMDD_HHMMSS.apk` + `damecodigo-latest.apk`.

Comando: `npm run apk:local`.

## Backend

`sites/link4deal`. No duplicar modelos de promoción en la app.

## Cripto

Stealth (ERC-5564/6538) existe como módulo y tests de vectores. No está en UI y no hay anuncio on-chain. No “terminar la fase” por iniciativa propia.

## Ecosistema

El canje en tienda física del QR es `app/dameCodigoScanner`. El POS que cobra es `app/BizneAI` o el desktop. Esta app no cobra el ticket del negocio.
