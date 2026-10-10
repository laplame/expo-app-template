import {
  getWalletAddresses,
  setWalletAddresses,
  addWalletAddress as addWalletAddressLocal,
  removeWalletAddress as removeWalletAddressLocal,
  setDefaultWalletAddress as setDefaultWalletAddressLocal,
  type WalletAddressItem,
  type WalletAddressSource,
  type WalletChain,
} from './storage';
import {
  syncWalletsToBackend,
  deleteWalletFromBackend,
  setKycStatusOnBackend,
  setMinimumKycOnBackend,
} from './userIdentityApi';
import { getKycForm } from './storage';

/**
 * Punto de entrada para mantener wallets + KYC persistentes en el backend además de
 * local. Sin sesión real (guest/dev), estas funciones se degradan silenciosamente al
 * comportamiento 100% local que ya existía — nunca bloquean ni fallan la UI por un
 * problema de red. Ver routes/userIdentity.js en sites/link4deal/server.
 */

/**
 * Llamar tras un login real (no dev). Sube la lista local completa, recibe la lista
 * fusionada (unión por dirección — nunca se pierde una wallet, ver server) y sobrescribe
 * el almacenamiento local con ella, así el dispositivo queda igualado con la cuenta.
 */
export async function pullAndMergeIdentityOnLogin(): Promise<void> {
  try {
    const local = await getWalletAddresses();
    const res = await syncWalletsToBackend(local);
    if (res.ok && res.data) {
      await setWalletAddresses(res.data.wallets);
    }
  } catch {
    // best-effort: si falla, el dispositivo se queda con su lista local tal cual estaba
  }
}

/** Igual que storage.addWalletAddress, pero además sube el cambio al backend (best-effort). */
export async function addWalletAddressAndSync(
  address: string,
  source: WalletAddressSource,
  label?: string,
  chain: WalletChain = 'ethereum'
): Promise<WalletAddressItem | null> {
  const item = await addWalletAddressLocal(address, source, label, chain);
  if (item) {
    const list = await getWalletAddresses();
    void syncWalletsToBackend(list).then((res) => {
      if (res.ok && res.data) void setWalletAddresses(res.data.wallets);
    });
  }
  return item;
}

/** Igual que storage.removeWalletAddress, pero además elimina la wallet en el backend (best-effort). */
export async function removeWalletAddressAndSync(id: string): Promise<void> {
  const list = await getWalletAddresses();
  const removed = list.find((w) => w.id === id);
  await removeWalletAddressLocal(id);
  if (removed) {
    void deleteWalletFromBackend(removed.address);
  }
}

/** Igual que storage.setDefaultWalletAddress, pero además refleja el nuevo default en el backend. */
export async function setDefaultWalletAddressAndSync(id: string): Promise<void> {
  await setDefaultWalletAddressLocal(id);
  const list = await getWalletAddresses();
  void syncWalletsToBackend(list).then((res) => {
    if (res.ok && res.data) void setWalletAddresses(res.data.wallets);
  });
}

/** Sube el estado y, si están los tres mínimos, nombre, teléfono y fecha de nacimiento. */
export async function pushKycCompleteToBackend(complete: boolean): Promise<void> {
  void setKycStatusOnBackend(complete);
  if (!complete) return;
  try {
    const form = await getKycForm();
    const fullName = (form.fullName ?? '').trim();
    const phone = (form.phone ?? '').trim();
    const dateOfBirth = (form.dateOfBirth ?? '').trim();
    if (!fullName || !phone || !dateOfBirth) return;
    await setMinimumKycOnBackend({ fullName, phone, dateOfBirth });
  } catch {
    // best-effort: el formulario local ya quedó guardado
  }
}
