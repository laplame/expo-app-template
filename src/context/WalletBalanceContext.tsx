import React, { createContext, useContext, useState, useCallback, useMemo, useEffect, useRef } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { getPricesInUsd, CoinPrices } from '../services/coingecko';
import { useSettings } from './SettingsContext';
import { TOKEN_SYMBOL } from '../constants/luxToken';
import {
  getLuxaeBalance,
  setLuxaeBalance,
  getWelcomeBonusGranted,
  setWelcomeBonusGranted,
  getThreeFieldsBonusGranted,
  setThreeFieldsBonusGranted,
  getInfluencerLinkBonusGranted,
  setInfluencerLinkBonusGranted,
  appendWalletLedgerEntry,
  getWalletLedger,
  getRemoteLuxaeBalanceCache,
  setRemoteLuxaeBalanceCache,
  getPointsWithdrawalOffset,
  setPointsWithdrawalOffset,
} from '../services/storage';
import type { WalletLedgerKind } from '../services/storage';
import { fetchRemoteWalletBalance } from '../services/walletBalanceApi';
import { reportTrackedWalletBalance } from '../services/userIdentityApi';
import {
  creditWelcomeBonusForPartialKyc,
  restoreGoogleAccountBalance,
} from '../services/persistWalletAfterGoogleSignup';
import { getOrCreateDeviceId } from '../services/deviceIdentity';
import { FEATURE_CRYPTO } from '../features';
import { useAuth } from './AuthContext';

const USD_TO_MXN = 17;

/** 1 unidad de saldo = 1 USD → 25 = 25 USD (bono de bienvenida). */
const LUXAE_PRICE_USD = 1;
/** Mínimo de puntos para un retiro. */
export const MIN_WITHDRAW_POINTS = 2000;
const WELCOME_BONUS_LUXAE = 25;
/** Puntos al pegar la URL del perfil de influencer, una sola vez. */
const INFLUENCER_LINK_BONUS = 5;

/** Billetera empieza en 0; solo saldo token (storage) y MetaMask al conectar suman al total. */
const MOCK_BALANCES = {
  bitcoin: 0,
  wrappedBitcoin: 0,
  ethereum: 0,
  solana: 0,
  tether: 0,
  luxae: 0, // saldo real viene de storage (getLuxaeBalance)
};

const MOCK_PRICES_USD: CoinPrices = {
  bitcoin: { usd: 97000 },
  'bitcoin-cash': { usd: 450 },
  'wrapped-bitcoin': { usd: 97000 },
  ethereum: { usd: 3500 },
  'matic-network': { usd: 0.85 },
  solana: { usd: 140 },
  ripple: { usd: 2 },
  tether: { usd: 1 },
  luxae: { usd: LUXAE_PRICE_USD },
};

/** Deja en la cuenta de Google el saldo que el usuario ve (local + remoto − retiros). */
async function trackVisibleBalance(local: number): Promise<void> {
  const remote = await getRemoteLuxaeBalanceCache();
  const offset = await getPointsWithdrawalOffset();
  await reportTrackedWalletBalance(Math.max(0, local + remote - offset));
}

function formatMoney(value: number, currency: 'USD' | 'MXN'): string {
  const locale = currency === 'MXN' ? 'es-MX' : 'en-US';
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function computeTotalUsd(prices: CoinPrices, luxaeBalance: number): number {
  const btc = (prices.bitcoin?.usd ?? 0) * MOCK_BALANCES.bitcoin;
  const wbtc = (prices['wrapped-bitcoin']?.usd ?? 0) * MOCK_BALANCES.wrappedBitcoin;
  const eth = (prices.ethereum?.usd ?? 0) * MOCK_BALANCES.ethereum;
  const sol = (prices.solana?.usd ?? 0) * MOCK_BALANCES.solana;
  const usdt = (prices.tether?.usd ?? 0) * MOCK_BALANCES.tether;
  const luxae = (prices.luxae?.usd ?? LUXAE_PRICE_USD) * luxaeBalance;
  return btc + wbtc + eth + sol + usdt + luxae;
}

interface WalletBalanceContextData {
  prices: CoinPrices | null;
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
  totalUsd: number;
  pricesForCalculation: CoinPrices;
  luxaeBalance: number;
  /** Otorga 25 unidades TOKEN_SYMBOL (25 USD) una sola vez al completar el KYC parcial con Google. */
  grantWelcomeBonus: () => Promise<boolean>;
  /** Otorga 50 unidades TOKEN_SYMBOL (50 USD) una sola vez al tener nombre, fecha nacimiento y teléfono. */
  grantThreeFieldsBonus: () => Promise<boolean>;
  /** Una sola vez, al vincular el perfil con la URL de influencer. */
  grantInfluencerLinkBonus: () => Promise<boolean>;
  /** Revierte el bono de vincular perfil (si se otorgó) al desvincular — no se puede deshacer. */
  revokeInfluencerLinkBonus: () => Promise<void>;
  /** Suma saldo TOKEN_SYMBOL (ej. 10 por subir promoción). Se refleja en Home y Wallet. */
  addLuxaeBalance: (
    amount: number,
    ledger?: { kind?: WalletLedgerKind; titleEs: string; titleEn: string; details?: string }
  ) => Promise<number>;
  /** Resta saldo y registra pago o redención en el historial de puntos. */
  subtractLuxaeBalance: (
    amount: number,
    ledger: { kind: 'payment' | 'redemption'; titleEs: string; titleEn: string; details?: string }
  ) => Promise<number>;
  /** Ya se leyó el saldo desde almacenamiento al menos una vez (evita parpadeos / lecturas concurrentes). */
  luxaeHydrated: boolean;
  /** Relee AsyncStorage y actualiza estado (encadenado con mutaciones para idempotencia). */
  refreshLuxaeBalance: () => Promise<number>;
  /**
   * Consulta el saldo nominal confirmado por servidor (canjes de cupón) y lo suma a `luxaeBalance`.
   * En Play no corre solo: Recompensas lo pide con `syncOnPlay` para mostrar puntos sin abrir la wallet.
   */
  refreshRemoteLuxaeBalance: (opts?: { syncOnPlay?: boolean }) => Promise<number>;
  /**
   * Retira puntos si el saldo alcanza el mínimo (2,000).
   * Descuenta primero el saldo local y, si hace falta, deja un ajuste local sobre el saldo remoto.
   */
  withdrawPoints: (amount: number) => Promise<'ok' | 'invalid' | 'min' | 'insufficient'>;
}

export interface WalletBalanceContextValue extends WalletBalanceContextData {
  totalDisplay: number;
  formattedBalance: string;
  /** Saldo en moneda local correspondiente solo al token (para el módulo Recompensas). */
  formattedLuxaeBalance: string;
  currency: 'USD' | 'MXN';
}

const WalletBalanceContext = createContext<WalletBalanceContextData | null>(null);

export function WalletBalanceProvider({ children }: { children: React.ReactNode }) {
  const { status: authStatus, user: authUser } = useAuth();
  const [prices, setPrices] = useState<CoinPrices | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [luxaeBalance, setLuxaeBalanceState] = useState(0);
  const [luxaeHydrated, setLuxaeHydrated] = useState(false);
  /** Saldo nominal confirmado por servidor (canjes de cupón); se suma al local en `luxaeBalance`. */
  const [remoteLuxaeBalance, setRemoteLuxaeBalanceState] = useState(0);
  /** Puntos ya retirados que el servidor sigue reportando. */
  const [withdrawalOffset, setWithdrawalOffsetState] = useState(0);

  /** Cola FIFO: todas las lecturas/escrituras del saldo LUXAE pasan aquí para evitar carreras RMW. */
  const luxaeOpsTailRef = useRef(Promise.resolve<void>(undefined));
  const runLuxaeExclusive = useCallback(<T,>(fn: () => Promise<T>): Promise<T> => {
    const next = luxaeOpsTailRef.current.then(() => fn());
    luxaeOpsTailRef.current = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }, []);

  const refreshLuxaeBalance = useCallback(async (): Promise<number> => {
    return runLuxaeExclusive(async () => {
      const v = await getLuxaeBalance();
      setLuxaeBalanceState(v);
      return v;
    });
  }, [runLuxaeExclusive]);

  useEffect(() => {
    let cancelled = false;
    runLuxaeExclusive(async () => {
      const [v, offset] = await Promise.all([getLuxaeBalance(), getPointsWithdrawalOffset()]);
      if (!cancelled) {
        setLuxaeBalanceState(v);
        setWithdrawalOffsetState(offset);
      }
      return v;
    })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLuxaeHydrated(true);
      });
    return () => {
      cancelled = true;
    };
  }, [runLuxaeExclusive]);

  const remoteRefreshSeqRef = useRef(0);
  const latestRemoteRef = useRef(0);
  const remoteNetworkAppliedRef = useRef(false);

  useEffect(() => {
    if (authStatus !== 'authenticated') return;
    let cancelled = false;
    const ready = authUser?.googleLinked === true ? restoreGoogleAccountBalance() : Promise.resolve(false);
    ready
      .then(() => {
        if (cancelled) return;
        return runLuxaeExclusive(async () => {
          await creditWelcomeBonusForPartialKyc();
          const [local, remote, offset] = await Promise.all([
            getLuxaeBalance(),
            getRemoteLuxaeBalanceCache(),
            getPointsWithdrawalOffset(),
          ]);
          if (!cancelled) {
            setLuxaeBalanceState(local);
            setRemoteLuxaeBalanceState(remote);
            latestRemoteRef.current = remote;
            setWithdrawalOffsetState(offset);
          }
          void reportTrackedWalletBalance();
          return local;
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [authStatus, authUser?.id, authUser?.googleLinked, runLuxaeExclusive]);

  const refreshRemoteLuxaeBalance = useCallback(async (opts?: { syncOnPlay?: boolean }): Promise<number> => {
    // Build de Play: no consulta el saldo remoto salvo que la pantalla de puntos lo pida.
    if (!FEATURE_CRYPTO && !opts?.syncOnPlay) return latestRemoteRef.current;
    const seq = ++remoteRefreshSeqRef.current;
    const deviceId = await getOrCreateDeviceId();
    const res = await fetchRemoteWalletBalance(deviceId).catch(() => null);
    if (seq !== remoteRefreshSeqRef.current) {
      return latestRemoteRef.current;
    }
    if (res && res.ok && typeof res.balance === 'number') {
      remoteNetworkAppliedRef.current = true;
      latestRemoteRef.current = res.balance;
      setRemoteLuxaeBalanceState(res.balance);
      await setRemoteLuxaeBalanceCache(res.balance);
      await reportTrackedWalletBalance();
      const [local, offset] = await Promise.all([getLuxaeBalance(), getPointsWithdrawalOffset()]);
      setLuxaeBalanceState(local);
      setWithdrawalOffsetState(offset);
      return res.balance;
    }
    // Sin red o error del servidor: se conserva el último saldo remoto conocido (no se pone a 0).
    const cached = await getRemoteLuxaeBalanceCache();
    remoteNetworkAppliedRef.current = true;
    latestRemoteRef.current = cached;
    setRemoteLuxaeBalanceState(cached);
    return cached;
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const cached = await getRemoteLuxaeBalanceCache();
      if (!cancelled && !remoteNetworkAppliedRef.current) {
        latestRemoteRef.current = cached;
        setRemoteLuxaeBalanceState(cached);
      }
    })();
    refreshRemoteLuxaeBalance().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [refreshRemoteLuxaeBalance]);

  const fetchPrices = useCallback(async () => {
    // Build de Play: no consulta precios de criptomonedas (CoinGecko).
    if (!FEATURE_CRYPTO) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await getPricesInUsd();
      setPrices(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : '');
      setPrices(MOCK_PRICES_USD);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPrices();
  }, [fetchPrices]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState === 'active') {
        refreshLuxaeBalance().catch(() => {});
        refreshRemoteLuxaeBalance().catch(() => {});
      }
    });
    return () => sub.remove();
  }, [refreshLuxaeBalance, refreshRemoteLuxaeBalance]);

  const grantWelcomeBonus = useCallback(async (): Promise<boolean> => {
    return runLuxaeExclusive(async () => {
      const ledger = await getWalletLedger();
      const credited = ledger.some(
        (entry) => entry.titleEs === 'Bono de bienvenida (KYC)' || entry.titleEn === 'Welcome bonus (KYC)'
      );
      if (credited) {
        if (!(await getWelcomeBonusGranted())) await setWelcomeBonusGranted(true);
        return false;
      }
      // El servidor marca el premio al guardar el KYC parcial, pero no suma los puntos.
      // Si en este teléfono ya hay movimientos y el regalo no está, hay que acreditarlo.
      const flagged = await getWelcomeBonusGranted();
      if (flagged && ledger.length === 0) return false;
      if (flagged) await setWelcomeBonusGranted(false);
      const current = await getLuxaeBalance();
      const next = current + WELCOME_BONUS_LUXAE;
      await setLuxaeBalance(next);
      await setWelcomeBonusGranted(true);
      setLuxaeBalanceState(next);
      void trackVisibleBalance(next);
      await appendWalletLedgerEntry({
        kind: 'income',
        amountLuxae: WELCOME_BONUS_LUXAE,
        titleEs: 'Bono de bienvenida (KYC)',
        titleEn: 'Welcome bonus (KYC)',
      });
      return true;
    });
  }, [runLuxaeExclusive]);

  const grantThreeFieldsBonus = useCallback(async (): Promise<boolean> => {
    return runLuxaeExclusive(async () => {
      const already = await getThreeFieldsBonusGranted();
      if (already) return false;
      const current = await getLuxaeBalance();
      const next = current + 50;
      await setLuxaeBalance(next);
      await setThreeFieldsBonusGranted(true);
      setLuxaeBalanceState(next);
      void trackVisibleBalance(next);
      await appendWalletLedgerEntry({
        kind: 'income',
        amountLuxae: 50,
        titleEs: 'Bono perfil (nombre, fecha, teléfono)',
        titleEn: 'Profile bonus (name, birth date, phone)',
      });
      return true;
    });
  }, [runLuxaeExclusive]);

  const grantInfluencerLinkBonus = useCallback(async (): Promise<boolean> => {
    return runLuxaeExclusive(async () => {
      const already = await getInfluencerLinkBonusGranted();
      if (already) return false;
      const current = await getLuxaeBalance();
      const next = current + INFLUENCER_LINK_BONUS;
      await setLuxaeBalance(next);
      await setInfluencerLinkBonusGranted(true);
      setLuxaeBalanceState(next);
      void trackVisibleBalance(next);
      await appendWalletLedgerEntry({
        kind: 'income',
        amountLuxae: INFLUENCER_LINK_BONUS,
        titleEs: 'Recompensa por vincular tu perfil de influencer',
        titleEn: 'Reward for linking your influencer profile',
      });
      return true;
    });
  }, [runLuxaeExclusive]);

  /**
   * Al desvincular el perfil de influencer se borra toda la wallet (puntos) de esta cuenta —
   * acción pedida explícitamente como irreversible, no solo una reversa del bono de 5 puntos.
   * El flag de bono otorgado NO se resetea, para que vincular de nuevo no vuelva a regalarlo.
   */
  const revokeInfluencerLinkBonus = useCallback(async (): Promise<void> => {
    return runLuxaeExclusive(async () => {
      const current = await getLuxaeBalance();
      if (current <= 0) return;
      await setLuxaeBalance(0);
      setLuxaeBalanceState(0);
      void trackVisibleBalance(0);
      await appendWalletLedgerEntry({
        kind: 'payment',
        amountLuxae: -current,
        titleEs: 'Wallet borrada al desvincular el perfil de influencer',
        titleEn: 'Wallet cleared after unlinking the influencer profile',
      });
    });
  }, [runLuxaeExclusive]);

  const addLuxaeBalance = useCallback(
    async (
      amount: number,
      ledger?: { kind?: WalletLedgerKind; titleEs: string; titleEn: string; details?: string }
    ): Promise<number> => {
      return runLuxaeExclusive(async () => {
        const current = await getLuxaeBalance();
        const next = Math.max(0, current + amount);
        await setLuxaeBalance(next);
        setLuxaeBalanceState(next);
        void trackVisibleBalance(next);
        if (amount !== 0) {
          const credit = amount > 0;
          await appendWalletLedgerEntry({
            kind: ledger?.kind ?? (credit ? 'income' : 'payment'),
            amountLuxae: amount,
            titleEs:
              ledger?.titleEs ??
              (credit ? `Ingreso ${TOKEN_SYMBOL}` : `Cargo ${TOKEN_SYMBOL}`),
            titleEn:
              ledger?.titleEn ?? (credit ? `${TOKEN_SYMBOL} credit` : `${TOKEN_SYMBOL} debit`),
            details: ledger?.details,
          });
        }
        return next;
      });
    },
    [runLuxaeExclusive]
  );

  const subtractLuxaeBalance = useCallback(
    async (
      amount: number,
      ledger: { kind: 'payment' | 'redemption'; titleEs: string; titleEn: string; details?: string }
    ): Promise<number> => {
      if (!Number.isFinite(amount) || amount <= 0) {
        return runLuxaeExclusive(async () => {
          const v = await getLuxaeBalance();
          setLuxaeBalanceState(v);
          return v;
        });
      }
      return runLuxaeExclusive(async () => {
        const current = await getLuxaeBalance();
        const next = Math.max(0, current - amount);
        await setLuxaeBalance(next);
        setLuxaeBalanceState(next);
        void trackVisibleBalance(next);
        await appendWalletLedgerEntry({
          kind: ledger.kind,
          amountLuxae: -amount,
          titleEs: ledger.titleEs,
          titleEn: ledger.titleEn,
          details: ledger.details,
        });
        return next;
      });
    },
    [runLuxaeExclusive]
  );

  const withdrawPoints = useCallback(
    async (amount: number): Promise<'ok' | 'invalid' | 'min' | 'insufficient'> => {
      if (!Number.isFinite(amount) || amount <= 0) return 'invalid';
      const rounded = Math.round(amount * 100) / 100;
      if (rounded < MIN_WITHDRAW_POINTS) return 'min';
      return runLuxaeExclusive(async () => {
        const local = await getLuxaeBalance();
        const remote = await getRemoteLuxaeBalanceCache();
        const offset = await getPointsWithdrawalOffset();
        const available = Math.max(0, local + remote - offset);
        if (rounded > available + 1e-6) return 'insufficient';
        const fromLocal = Math.min(local, rounded);
        const nextLocal = local - fromLocal;
        await setLuxaeBalance(nextLocal);
        setLuxaeBalanceState(nextLocal);
        const remainder = rounded - fromLocal;
        if (remainder > 0) {
          const nextOffset = offset + remainder;
          await setPointsWithdrawalOffset(nextOffset);
          setWithdrawalOffsetState(nextOffset);
        }
        void trackVisibleBalance(nextLocal);
        await appendWalletLedgerEntry({
          kind: 'payment',
          amountLuxae: -rounded,
          titleEs: 'Retiro de puntos',
          titleEn: 'Points withdrawal',
        });
        return 'ok';
      });
    },
    [runLuxaeExclusive]
  );

  const value = useMemo(() => {
    const pricesForCalculation: CoinPrices = {
      ...(prices ?? MOCK_PRICES_USD),
      luxae: { usd: LUXAE_PRICE_USD },
    };
    const combinedLuxaeBalance = Math.max(0, luxaeBalance + remoteLuxaeBalance - withdrawalOffset);
    const totalUsd = computeTotalUsd(pricesForCalculation, combinedLuxaeBalance);
    return {
      prices,
      loading,
      error,
      refetch: fetchPrices,
      pricesForCalculation,
      totalUsd,
      luxaeBalance: combinedLuxaeBalance,
      grantWelcomeBonus,
      grantThreeFieldsBonus,
      grantInfluencerLinkBonus,
      revokeInfluencerLinkBonus,
      addLuxaeBalance,
      subtractLuxaeBalance,
      luxaeHydrated,
      refreshLuxaeBalance,
      refreshRemoteLuxaeBalance,
      withdrawPoints,
    };
  }, [
    prices,
    loading,
    error,
    fetchPrices,
    luxaeBalance,
    remoteLuxaeBalance,
    withdrawalOffset,
    grantWelcomeBonus,
    grantThreeFieldsBonus,
    grantInfluencerLinkBonus,
    revokeInfluencerLinkBonus,
    addLuxaeBalance,
    subtractLuxaeBalance,
    luxaeHydrated,
    refreshLuxaeBalance,
    refreshRemoteLuxaeBalance,
    withdrawPoints,
  ]);

  return (
    <WalletBalanceContext.Provider value={value}>
      {children}
    </WalletBalanceContext.Provider>
  );
}

export function useWalletBalance(): WalletBalanceContextValue {
  const ctx = useContext(WalletBalanceContext);
  const { currency } = useSettings();
  if (!ctx) {
    const pricesForCalculation = MOCK_PRICES_USD;
    const totalUsd = computeTotalUsd(pricesForCalculation, 0);
    const totalDisplay = currency === 'MXN' ? totalUsd * USD_TO_MXN : totalUsd;
    const luxaeDisplay = 0;
    return {
      prices: null,
      loading: false,
      error: null,
      refetch: async () => {},
      totalUsd,
      totalDisplay,
      formattedBalance: formatMoney(totalDisplay, currency),
      formattedLuxaeBalance: formatMoney(luxaeDisplay, currency),
      currency,
      pricesForCalculation: MOCK_PRICES_USD,
      luxaeBalance: 0,
      grantWelcomeBonus: async () => false,
      grantThreeFieldsBonus: async () => false,
      grantInfluencerLinkBonus: async () => false,
      revokeInfluencerLinkBonus: async () => {},
      addLuxaeBalance: async () => 0,
      subtractLuxaeBalance: async () => 0,
      luxaeHydrated: true,
      refreshLuxaeBalance: async () => 0,
      refreshRemoteLuxaeBalance: async () => 0,
      withdrawPoints: async () => 'invalid',
    };
  }
  const totalDisplay = currency === 'MXN' ? ctx.totalUsd * USD_TO_MXN : ctx.totalUsd;
  const luxaeUsd = ctx.luxaeBalance * (ctx.pricesForCalculation.luxae?.usd ?? LUXAE_PRICE_USD);
  const luxaeDisplay = currency === 'MXN' ? luxaeUsd * USD_TO_MXN : luxaeUsd;
  return {
    ...ctx,
    totalDisplay,
    formattedBalance: formatMoney(totalDisplay, currency),
    formattedLuxaeBalance: formatMoney(luxaeDisplay, currency),
    currency,
  };
}

export { TOKEN_SYMBOL, ERC20_TOKEN_NAME } from '../constants/luxToken';
export { MOCK_BALANCES, MOCK_PRICES_USD, USD_TO_MXN, LUXAE_PRICE_USD, WELCOME_BONUS_LUXAE, formatMoney };
