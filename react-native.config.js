/**
 * Build de Play (android/.distribution = play, ver build-apk.sh): excluye del autolinking de
 * Android el módulo nativo de @metamask/sdk-react-native. metro.config.js ya saca el paquete
 * del bundle JS, pero el autolinking de RN/Expo engancha el código nativo Android de cualquier
 * paquete presente en node_modules sin importar si algo lo importa en JS — por eso
 * io.metamask.androidsdk (y su dependencia io.metamask.ecies, con .so nativos) seguía
 * empaquetado en el AAB de Play aunque nada en el JS lo llamara. Confirmado con
 * `llvm-readelf -l` sobre el AAB generado: libecies.so quedaba sin alinear a 16 KB
 * (p_align 0x1000) y Play Console rechaza el bundle por eso.
 *
 * La exclusión no puede depender solo de DAMECODIGO_DISTRIBUTION: el cache de autolinking
 * (android/build/generated/autolinking) se invalida por hash de archivos, no por el entorno
 * del daemon. Si el archivo no cambia, un build play reutiliza el autolinking de un build web
 * y libecies.so vuelve a entrar. settings.gradle incluye android/.distribution en esos hashes.
 */
const { readDistribution } = require('./scripts/readDistribution');

const PLAY_SAFE_NATIVE_EXCLUDES =
  readDistribution(__dirname) === 'play' ? ['@metamask/sdk-react-native'] : [];

module.exports = {
  dependencies: Object.fromEntries(
    PLAY_SAFE_NATIVE_EXCLUDES.map((name) => [
      name,
      { platforms: { android: null, ios: null } },
    ])
  ),
};
