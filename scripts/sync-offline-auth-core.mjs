#!/usr/bin/env node
/**
 * Sincroniza src/services/offlinePaymentAuthCore.ts (fuente canónica) hacia
 * las copias generadas en app/BizneAI y desktop/bizneai_desktop. Mismo
 * patrón que sites/bizneaiWeb/scripts/sync-merkle-core.mjs. Cada copia lleva
 * un encabezado "AUTO-GENERADO" — no se editan a mano, se edita la fuente y
 * se corre este script.
 *
 * Uso:
 *   node scripts/sync-offline-auth-core.mjs          # sincroniza (copia)
 *   node scripts/sync-offline-auth-core.mjs --check  # falla (exit 1) si
 *                                                     # alguna copia está
 *                                                     # desactualizada, sin
 *                                                     # escribir nada — CI
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(__dirname, '..'); // app/dameCodigo
const monorepoRoot = join(repoRoot, '..', '..'); // BizneAI-DameCodigo

const SOURCE = join(repoRoot, 'src', 'services', 'offlinePaymentAuthCore.ts');

const TARGETS = [
  join(monorepoRoot, 'app', 'BizneAI', 'src', 'services', 'offlinePaymentAuthCore.ts'),
  join(monorepoRoot, 'desktop', 'bizneai_desktop', 'src', 'services', 'offlinePaymentAuthCore.ts'),
];

const HEADER = `/**
 * AUTO-GENERADO — no editar este archivo directamente.
 *
 * Fuente canónica: app/dameCodigo/src/services/offlinePaymentAuthCore.ts
 * Regenerar con: node app/dameCodigo/scripts/sync-offline-auth-core.mjs
 *
 * Este archivo mantiene idéntica, byte a byte, la lógica de autorización de
 * pago offline (EIP-712, límites, atestación, máquina de estados) entre
 * DameCodigo, Android y Desktop. Editar una copia en vez de la fuente hace
 * que esta plataforma vuelva a divergir de las demás.
 */

`;

function buildOutput(sourceContents) {
  return HEADER + sourceContents;
}

function main() {
  if (!existsSync(SOURCE)) {
    console.error(`[sync-offline-auth-core] No se encontró la fuente: ${SOURCE}`);
    process.exit(1);
  }

  const sourceContents = readFileSync(SOURCE, 'utf8');
  const output = buildOutput(sourceContents);
  const checkOnly = process.argv.includes('--check');

  let stale = [];
  let missing = [];

  for (const target of TARGETS) {
    const current = existsSync(target) ? readFileSync(target, 'utf8') : null;
    if (current === output) continue;
    if (current === null) missing.push(target);
    else stale.push(target);

    if (checkOnly) continue;

    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, output, 'utf8');
    console.log(`[sync-offline-auth-core] Escrito: ${target}`);
  }

  if (checkOnly) {
    if (stale.length === 0 && missing.length === 0) {
      console.log('[sync-offline-auth-core] Todas las copias están al día.');
      process.exit(0);
    }
    for (const f of missing) console.error(`[sync-offline-auth-core] FALTA: ${f}`);
    for (const f of stale) console.error(`[sync-offline-auth-core] DESACTUALIZADO: ${f}`);
    process.exit(1);
  }

  if (stale.length === 0 && missing.length === 0) {
    console.log('[sync-offline-auth-core] Ya estaban todas al día — nada que hacer.');
  }
}

main();
