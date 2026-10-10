/**
 * Sustituye a WalletScreen/DefiDealScreen/PaidContent402Panel/
 * link4dealWallet en el build de Play (ver metro.config.js + features.ts). No se importa
 * nunca directamente: Metro lo resuelve en su lugar cuando DAMECODIGO_DISTRIBUTION=play,
 * para que ethers/@metamask/chain-RPC/CoinGecko queden fuera del bundle, no solo ocultos.
 */
export default function CryptoDisabledStub(): null {
  return null;
}

export async function createLink4DealPolygonWallet(): Promise<void> {
  return undefined;
}
