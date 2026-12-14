// eslint-disable-next-line @typescript-eslint/no-var-requires
const { getDefaultConfig } = require('expo/metro-config');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const path = require('path');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { readDistribution } = require('./scripts/readDistribution');

const config = getDefaultConfig(__dirname);

/**
 * Build de Play (./build-apk.sh <flavor> play escribe android/.distribution antes de
 * invocar gradlew, que a su vez invoca Metro): excluye del bundle final los módulos de
 * wallet/cripto — no solo los oculta en UI — resolviéndolos a un stub sin contenido. Así
 * ethers, @metamask/sdk-react-native (uso en JS de la app), las 6 RPC de cadena, CoinGecko-en-
 * WalletAddressSection y el glosario DeFi quedan fuera del JS bundle del build de Play.
 * Tu identificación (AddressPayReceiveModal) se queda: firma redenciones y vincula BizneAI.
 * En cualquier otro build (web, dev) el archivo no dice play y el resolver por defecto
 * de Metro no se toca. No leemos solo la variable de entorno: el daemon de Gradle no la ve
 * si ya estaba corriendo.
 */
if (readDistribution(__dirname) === 'play') {
  const stub = path.resolve(__dirname, 'src/components/CryptoDisabledStub.tsx');
  const metaMaskStub = path.resolve(__dirname, 'src/components/MetaMaskDisabledBoundary.tsx');
  const coingeckoStub = path.resolve(__dirname, 'src/services/coingeckoDisabledStub.ts');
  const cryptoModules = new Map([
    // RewardsScreen.tsx (única pantalla de puntos, ruta "Recompensas") NO se stubbea aquí:
    // tiene que renderizar en Play. Si se stubbea, el menú abre una pantalla en blanco (el
    // stub devuelve null y solo queda el header). WalletScreen.tsx ya no existe (era un
    // re-export de RewardsScreen bajo una ruta "Tus puntos" duplicada; se eliminó el archivo
    // y la ruta).
    [path.resolve(__dirname, 'src/screens/DefiDealScreen.tsx'), stub],
    [path.resolve(__dirname, 'src/components/PaidContent402Panel.tsx'), stub],
    [path.resolve(__dirname, 'src/services/link4dealWallet.ts'), stub],
    [path.resolve(__dirname, 'src/components/MetaMaskErrorBoundary.tsx'), metaMaskStub],
    // WalletBalanceContext.tsx se queda (lo usan los bonos de fidelidad en NYCScreen), pero su
    // import de coingecko.ts (fetch a api.coingecko.com) se redirige a un stub sin red —
    // encontrado presente en el bundle de Play el 2026-10-16, no estaba cubierto antes.
    [path.resolve(__dirname, 'src/services/coingecko.ts'), coingeckoStub],
  ]);

  const previousResolveRequest = config.resolver.resolveRequest;
  config.resolver.resolveRequest = (context, moduleName, platform) => {
    const resolution = previousResolveRequest
      ? previousResolveRequest(context, moduleName, platform)
      : context.resolveRequest(context, moduleName, platform);
    if (resolution.type === 'sourceFile') {
      const replacement = cryptoModules.get(path.normalize(resolution.filePath));
      if (replacement) {
        return { type: 'sourceFile', filePath: replacement };
      }
    }
    return resolution;
  };
}

module.exports = config;
