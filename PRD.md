# PRD — dameCodigo (app)

Preferencias de producto para `app/dameCodigo`. En tienda el paquete es Link4Deal; de cara al usuario el nombre es **damecodigo** (es) y **link4deal** (en).

**Paquete:** `com.shatec.link4deal`  
**Versión de app:** `src/version.ts` (generado; hoy `1.1.0`, build 4)  
**Backend:** `sites/link4deal` (damecodigo.com)  
**Revisión:** 2026-09-27

## Problema

La persona quiere encontrar promociones, cupones y tiendas, y el influencer o la marca quiere publicarlas y cobrar. Esta app es el cliente móvil de ese mercado, no el POS de la tienda.

## Usuarios

- Consumidor: inicio, cupones, mapa, tienda, pedidos.
- Influencer: identidad, historias, promociones, panel.
- Marca / negocio: dashboard y carga de promociones.
- Superusuario: panel de plataforma.

## Debe hacer

- Home, cupones, mapa de promociones, tienda y pedidos del mall.
- Alta e identidad de influencer, búsqueda y dashboards por rol.
- Subida de promociones (cámara, galería, Cloudinary) según los flujos ya documentados en `docs/` y `features/`.
- Billetera y capa cripto ya presentes en pantallas (`WalletScreen`, `DefiDealScreen`, `NetworkP2PScreen`).
- Temas de app (`src/theme/appThemes.ts`); el default es `gold`.
- Textos en español e inglés.

## No es

- No es el POS BizneAI ni el escáner de caja.
- La fase de direcciones stealth (ERC-5564) está en código de cripto y **no** está conectada a pantallas ni anunciada on-chain. No cablearla ni registrar nada en cadena salvo pedido explícito.
- No inventar un backend dentro de esta carpeta: la API vive en `sites/link4deal`.

## Éxito

El usuario ve cupones reales de la API, puede redimir o compartir según el tipo de promo, y cada rol entra solo a su dashboard.
