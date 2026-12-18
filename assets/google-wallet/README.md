# Botón oficial "Agregar a Google Wallet"

Google exige usar solo sus botones oficiales (no se pueden dibujar a mano ni cambiar color,
tipografía ni bordes). Este repo no los incluye todavía: hay que descargarlos de Google.

1. Descarga el paquete PNG desde las brand guidelines de Google Wallet:
   https://developers.google.com/wallet/generic/resources/brand-guidelines
   (enlace "Add to Google Wallet, PNG": add-to-wallet-png.zip)
2. Del zip, copia aquí la versión **primaria** (fondo negro) en:
   - español Latinoamérica (es-419) → `add_to_google_wallet_es.png`
   - inglés (en) → `add_to_google_wallet_en.png`
   Usa la variante de mayor resolución (@3x o la más grande que venga).
3. En `src/components/googleWalletButtonAssets.ts`, cambia los dos `null` por los `require(...)`
   que están comentados ahí.

Mientras no estén los PNG, la app muestra un botón de texto "Agregar a Google Wallet" con el
estilo de la app (funciona igual, solo no es el oficial). Reglas: alto mínimo 48 dp, 8 dp de
espacio libre alrededor y sin deformar la proporción.
