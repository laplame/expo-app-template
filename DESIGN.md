# Diseño — dameCodigo (app)

Cliente de promociones. Se siente app de consumo, no POS.

## Temas

Fuente: `src/theme/appThemes.ts`.

- Default **gold**: fondo `#F5F0E6`, superficie `#FFFBF5`, texto `#3D3428`, acento `#C9A227`, marca `#A67C52`.
- Marca en temas dark/light/forest: `#00704A` (también el fondo del ícono adaptativo).
- Hay más temas (dark, light, forest, ocean, sunset, violet, midnight). Un control nuevo usa `useAppTheme` / colores del tema activo, no un hex suelto de gold si el usuario eligió otro.

## UI

- Gluestack para inputs, botones y layout. No mezclar otra librería de componentes.
- Drawer para el menú principal.
- Cupones y promos: foto, descuento y distancia o condición legibles sin abrir el detalle.
- Mapas y GPS: permiso en contexto, no al arrancar toda la app.
- Estados vacíos reales. No dejar secciones que siempre dicen “sin recomendaciones” si el gap aún no tiene datos: o se conectan o se ocultan (ver `docs/BACKLOG_GAPS_V1.md`).

## Idioma

- damecodigo en español, link4deal en inglés, misma estructura de claves.
- Marca visible según idioma; el package Android sigue siendo `com.shatec.link4deal`.

## Movimiento

- Reanimated para transiciones del drawer y gestos ya existentes. Sin animación extra en listas largas de cupones.
