#!/usr/bin/env node
/**
 * Sincroniza src/services/financialEventChainCore.ts (fuente canónica) hacia
 * las copias generadas en app/BizneAI, desktop/bizneai_desktop y el backend
 * de sites/bizneaiWeb. Mismo patrón que sync-offline-auth-core.mjs /
 * sites/bizneaiWeb/scripts/sync-merkle-core.mjs. Cada copia lleva un
 * encabezado "AUTO-GENERADO" — no se editan a mano, se edita la fuente y se
 * corre este script.
 *
 * Uso:
 *   node scripts/sync-financial-event-chain-core.mjs          # sincroniza
 *   node scripts/sync-financial-event-chain-core.mjs --check  # falla
 *                                                              # (exit 1) si
 *                                                              # alguna
 *                                                              # copia está
 *                                                              # desactualizada,
 *                                                              # sin escribir
 *                                                              # nada — CI
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(__dirname, '..'); // app/dameCodigo
const monorepoRoot = join(repoRoot, '..', '..'); // BizneAI-DameCodigo

const SOURCE = join(repoRoot, 'src', 'services', 'financialEventChainCore.ts');

const TARGETS = [
  join(monorepoRoot, 'app', 'BizneAI', 'src', 'services', 'financialEventChainCore.ts'),
  join(monorepoRoot, 'desktop', 'bizneai_desktop', 'src', 'services', 'financialEventChainCore.ts'),
  join(monorepoRoot, 'sites', 'bizneaiWeb', 'server', 'src', 'services', 'financialEventChainCore.ts'),
];

const HEADER = `/**
 * AUTO-GENERADO — no editar este archivo directamente.
 *
 * Fuente canónica: app/dameCodigo/src/services/financialEventChainCore.ts
 * Regenerar con: node app/dameCodigo/scripts/sync-financial-event-chain-core.mjs
 *
 * Este archivo mantiene idéntica, byte a byte, la lógica de cadena de
 * hashes + firma EIP-712 por terminal (Fase 0 del sync local-first) entre
 * DameCodigo, Android, Desktop y el servidor. Editar una copia en vez de la
 * fuente hace que esta plataforma vuelva a divergir de las demás.
 */

`;

function buildOutput(sourceContents) {
  return HEADER + sourceContents;
}

function main() {
  if (!existsSync(SOURCE)) {
    console.error(`[sync-financial-event-chain-core] No se encontró la fuente: ${SOURCE}`);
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
    console.log(`[sync-financial-event-chain-core] Escrito: ${target}`);
  }

  if (checkOnly) {
    if (stale.length === 0 && missing.length === 0) {
      console.log('[sync-financial-event-chain-core] Todas las copias están al día.');
      process.exit(0);
    }
    for (const f of missing) console.error(`[sync-financial-event-chain-core] FALTA: ${f}`);
    for (const f of stale) console.error(`[sync-financial-event-chain-core] DESACTUALIZADO: ${f}`);
    process.exit(1);
  }

  if (stale.length === 0 && missing.length === 0) {
    console.log('[sync-financial-event-chain-core] Ya estaban todas al día — nada que hacer.');
  }
}

main();
