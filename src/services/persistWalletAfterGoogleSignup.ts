import { createLink4DealPolygonWallet } from './link4dealWallet';
import { getOrCreateDeviceId } from './deviceIdentity';
import { fetchRemoteWalletBalance } from './walletBalanceApi';
import { getSiteOrigin } from '../utils/influencerProfileUrl';
import {
  getAuthAccessToken,
  getInfluencerLinkBonusGranted,
  appendWalletLedgerEntry,
  getKycForm,
  getLuxaeBalance,
  getPointsWithdrawalOffset,
  getThreeFieldsBonusGranted,
  getUserName,
  getWalletAddresses,
  getWalletLedger,
  getWelcomeBonusGranted,
  loadPersistedInfluencerLink,
  setInfluencerLinkBonusGranted,
  setKycForm,
  setLinkedInfluencerProfile,
  setLuxaeBalance,
  setRemoteLuxaeBalanceCache,
  setThreeFieldsBonusGranted,
  setUserName,
  setWelcomeBonusGranted,
} from './storage';
import {
  getIdentityFromBackend,
  saveInfluencerProfileToBackend,
  saveWalletBalanceToBackend,
  type BackendIdentity,
} from './userIdentityApi';

/**
 * Tras desinstalar, el teléfono llega en cero y la cuenta de Google conserva el saldo.
 * Se restaura el mayor de los dos, sin sumar otra vez el ledger de cupones.
 * La misma regla vive en sites/link4deal/server/utils/walletPrize.js.
 */
export function mergeRestoredBalance(
  localVisible: number,
  serverBalance: number,
  serverHasSnapshot: boolean
): { balance: number; restored: boolean; shouldUpload: boolean } {
  const local = Number.isFinite(localVisible) && localVisible > 0 ? roundAmount(localVisible) : 0;
  if (!serverHasSnapshot) {
    return { balance: local, restored: false, shouldUpload: true };
  }
  const server = Number.isFinite(serverBalance) && serverBalance > 0 ? roundAmount(serverBalance) : 0;
  const balance = Math.max(local, server);
  return {
    balance,
    restored: balance !== local,
    shouldUpload: balance > server,
  };
}

function roundAmount(value: number): number {
  return Math.round(value * 100) / 100;
}

let chain: Promise<unknown> = Promise.resolve();
let readyToken: string | null = null;

/** Al cerrar sesión, el siguiente alta vuelve a leer la cuenta. */
export function resetGoogleAccountBalanceCache(): void {
  readyToken = null;
}

/**
 * Lee el saldo de la cuenta de Google y lo deja en el teléfono.
 * true cuando ya se puede reportar el saldo de esta sesión sin pisar el de la cuenta.
 */
export function restoreGoogleAccountBalance(): Promise<boolean> {
  const run = chain.then(() => restoreOnce());
  chain = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

async function restoreOnce(): Promise<boolean> {
  const token = await getAuthAccessToken();
  if (!token || token.startsWith('dev.')) return false;
  if (readyToken === token) return true;
  const ok = await restoreFromAccount();
  if (ok) readyToken = token;
  return ok;
}

const WELCOME_BONUS_LUXAE = 25;

/** El regalo de 25 puntos se acredita al tener el KYC parcial, no cuando el servidor solo marca la bandera. */
export async function creditWelcomeBonusForPartialKyc(): Promise<void> {
  const form = await getKycForm();
  const fullName = (form.fullName ?? '').trim();
  const phone = (form.phone ?? '').trim();
  const dateOfBirth = (form.dateOfBirth ?? '').trim();
  if (!fullName || !phone || !dateOfBirth) return;
  const ledger = await getWalletLedger();
  if (ledger.some((entry) => entry.titleEs === 'Bono de bienvenida (KYC)' || entry.titleEn === 'Welcome bonus (KYC)')) {
    await setWelcomeBonusGranted(true);
    return;
  }
  const current = await getLuxaeBalance();
  await setLuxaeBalance(current + WELCOME_BONUS_LUXAE);
  await setWelcomeBonusGranted(true);
  await appendWalletLedgerEntry({
    kind: 'income',
    amountLuxae: WELCOME_BONUS_LUXAE,
    titleEs: 'Bono de bienvenida (KYC)',
    titleEn: 'Welcome bonus (KYC)',
  });
}

async function restoreFromAccount(): Promise<boolean> {
  const identity = await getIdentityFromBackend();
  if (!identity.ok || !identity.data) return false;
  const data = identity.data;

  const deviceId = await getOrCreateDeviceId();
  const remoteRes = await fetchRemoteWalletBalance(deviceId).catch(() => null);
  const remoteKnown = Boolean(remoteRes?.ok && typeof remoteRes.balance === 'number');
  const remote = remoteKnown ? (remoteRes as { balance: number }).balance : 0;
  if (remoteKnown) await setRemoteLuxaeBalanceCache(remote);

  if (data.prizeCashbackGranted) await setWelcomeBonusGranted(true);
  if (data.threeFieldsBonusGranted) await setThreeFieldsBonusGranted(true);
  if (data.influencerLinkBonusGranted) await setInfluencerLinkBonusGranted(true);
  await restoreKycDraft(data);
  await restoreInfluencerLink(data);

  if (!remoteKnown) {
    await creditWelcomeBonusForPartialKyc();
    return false;
  }

  const [local, offset] = await Promise.all([getLuxaeBalance(), getPointsWithdrawalOffset()]);
  const localVisible = Math.max(0, local + remote - offset);
  const hasSnapshot = Boolean(data.walletBalanceReportedAt);
  const merged = mergeRestoredBalance(localVisible, data.walletBalance ?? 0, hasSnapshot);
  if (hasSnapshot) {
    const newLocal = Math.max(0, roundAmount(merged.balance - remote + offset));
    if (Math.abs(newLocal - local) > 0.001) await setLuxaeBalance(newLocal);
  }

  const [welcome, threeFields, influencerLink] = await Promise.all([
    getWelcomeBonusGranted(),
    getThreeFieldsBonusGranted(),
    getInfluencerLinkBonusGranted(),
  ]);
  const bonuses = { welcome, threeFields, influencerLink };
  if (!hasSnapshot || merged.shouldUpload || welcome || threeFields || influencerLink) {
    await saveWalletBalanceToBackend(merged.balance, new Date().toISOString(), bonuses);
  }

  const localWallets = await getWalletAddresses();
  if (localWallets.length === 0 && data.wallets.length === 0) {
    try {
      await createLink4DealPolygonWallet();
    } catch {
      // Sin red: el saldo ya quedó en la cuenta o en el teléfono.
    }
  }
  await creditWelcomeBonusForPartialKyc();
  return true;
}

async function restoreKycDraft(data: BackendIdentity): Promise<void> {
  if (data.kycStatus !== 'complete') return;
  const form = await getKycForm();
  const next = { ...form };
  let changed = false;
  const fullName = (data.fullName ?? '').trim();
  const phone = (data.phone ?? '').trim();
  const dateOfBirth = (data.dateOfBirth ?? '').trim();
  if (fullName && !(next.fullName ?? '').trim()) {
    next.fullName = fullName;
    changed = true;
  }
  if (phone && !(next.phone ?? '').trim()) {
    next.phone = phone;
    changed = true;
  }
  if (dateOfBirth && !(next.dateOfBirth ?? '').trim()) {
    next.dateOfBirth = dateOfBirth;
    changed = true;
  }
  if (changed) await setKycForm(next);
  if (fullName) {
    const current = await getUserName();
    if (!current?.trim()) await setUserName(fullName);
  }
}

async function restoreInfluencerLink(data: BackendIdentity): Promise<void> {
  const local = await loadPersistedInfluencerLink();
  const remote = data.influencerProfile;
  if (!local?.influencerId && remote?.influencerId) {
    const slug = remote.slug.trim();
    await setLinkedInfluencerProfile({
      influencerId: remote.influencerId,
      slug,
      displayName: remote.displayName,
      url: slug ? `${getSiteOrigin()}/influencer/${slug}` : '',
    });
    await setInfluencerLinkBonusGranted(true);
    return;
  }
  if (!local?.influencerId) return;
  await saveInfluencerProfileToBackend({
    influencerId: local.influencerId,
    slug: local.slug,
    displayName: local.displayName,
  });
}

/**
 * Al entrar con Google: recupera el saldo de la cuenta antes de subir el del teléfono.
 */
export async function persistWalletAfterGoogleSignup(): Promise<void> {
  await restoreGoogleAccountBalance();
}
