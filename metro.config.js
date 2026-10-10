// eslint-disable-next-line @typescript-eslint/no-var-requires
const { getDefaultConfig } = require('expo/metro-config');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const path = require('path');

const config = getDefaultConfig(__dirname);

/**
 * Build de Play (./build-apk.sh <flavor> play exporta DAMECODIGO_DISTRIBUTION=play antes de
 * invocar gradlew, que a su vez invoca Metro): excluye del bundle final los módulos de
 * wallet/cripto — no solo los oculta en UI — resolviéndolos a un stub sin contenido. Así
 * ethers, @metamask/sdk-react-native (uso en JS de la app), las 6 RPC de cadena, CoinGecko-en-
 * WalletAddressSection y el glosario DeFi quedan fuera del JS bundle del build de Play.
 * Tu identificación (AddressPayReceiveModal) se queda: firma redenciones y vincula BizneAI.
 * En cualquier otro build (web, dev) esta variable no está seteada y el resolver por defecto
 * de Metro no se toca.
 */
if (process.env.DAMECODIGO_DISTRIBUTION === 'play') {
  const stub = path.resolve(__dirname, 'src/components/CryptoDisabledStub.tsx');
  const metaMaskStub = path.resolve(__dirname, 'src/components/MetaMaskDisabledBoundary.tsx');
  const cryptoModules = new Map([
    [path.resolve(__dirname, 'src/screens/WalletScreen.tsx'), stub],
    [path.resolve(__dirname, 'src/screens/DefiDealScreen.tsx'), stub],
    [path.resolve(__dirname, 'src/components/PaidContent402Panel.tsx'), stub],
    [path.resolve(__dirname, 'src/services/link4dealWallet.ts'), stub],
    [path.resolve(__dirname, 'src/components/MetaMaskErrorBoundary.tsx'), metaMaskStub],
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
