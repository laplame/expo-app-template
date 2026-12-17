import { getKycForm, getQuickProfile, getUserName } from '../services/storage';

/** "damecode10" de "damecode10@gmail.com" — solo como punto de partida editable. */
function nameFromEmail(email: string | null | undefined): string {
  const local = (email ?? '').trim().split('@')[0] ?? '';
  return local.trim();
}

/**
 * Nombre público alineado con registro / KYC (NYC), para mostrar en Nostr sin exponer npub como titular.
 * `fallbackEmail` (cuenta de Firebase/Google) solo se usa como arranque si no hay nombre de KYC,
 * de ajustes ni de perfil rápido guardado — el usuario lo puede cambiar después en Social Layer.
 */
export async function getNostrLinkedDisplayName(fallbackEmail?: string | null): Promise<string> {
  const kyc = await getKycForm();
  const fromKyc = (kyc.fullName ?? kyc.name ?? kyc.nombre ?? '').trim();
  if (fromKyc) return fromKyc;
  const uname = (await getUserName())?.trim() ?? '';
  if (uname) return uname;
  const qp = await getQuickProfile();
  const qn = (qp?.name ?? '').trim();
  if (qn) return qn;
  return nameFromEmail(fallbackEmail);
}
