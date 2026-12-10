/**
 * Sustituye a coingecko.ts en el build de Play (ver metro.config.js): sin funciones cripto en
 * ese build, no hace falta consultar precios de mercado — y así ni la URL de la API ni el
 * fetch quedan en el bundle, no solo sin llamarse.
 */
export type CoinId =
  | 'bitcoin'
  | 'bitcoin-cash'
  | 'wrapped-bitcoin'
  | 'ethereum'
  | 'solana'
  | 'ripple'
  | 'tether'
  | 'matic-network';

export interface CoinPrices {
  bitcoin?: { usd: number };
  'bitcoin-cash'?: { usd: number };
  'wrapped-bitcoin'?: { usd: number };
  ethereum?: { usd: number };
  solana?: { usd: number };
  ripple?: { usd: number };
  tether?: { usd: number };
  luxae?: { usd: number };
  'matic-network'?: { usd: number };
}

export async function getPricesInUsd(): Promise<CoinPrices> {
  return {};
}
