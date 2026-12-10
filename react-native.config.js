/**
 * Build de Play (DAMECODIGO_DISTRIBUTION=play, ver build-apk.sh): excluye del autolinking de
 * Android el módulo nativo de @metamask/sdk-react-native. metro.config.js ya saca el paquete
 * del bundle JS, pero el autolinking de RN/Expo engancha el código nativo Android de cualquier
 * paquete presente en node_modules sin importar si algo lo importa en JS — por eso
 * io.metamask.androidsdk (y su dependencia io.metamask.ecies, con .so nativos) seguía
 * empaquetado en el AAB de Play aunque nada en el JS lo llamara. Confirmado con
 * `llvm-readelf -l` sobre el AAB generado: libecies.so quedaba sin alinear a 16 KB
 * (p_align 0x1000) porque esa versión de la librería no lo soporta — otra razón más para no
 * incluirla cuando no hace falta.
 */
const PLAY_SAFE_NATIVE_EXCLUDES =
  process.env.DAMECODIGO_DISTRIBUTION === 'play' ? ['@metamask/sdk-react-native'] : [];

module.exports = {
  dependencies: Object.fromEntries(
    PLAY_SAFE_NATIVE_EXCLUDES.map((name) => [
      name,
      { platforms: { android: null, ios: null } },
    ])
  ),
};
