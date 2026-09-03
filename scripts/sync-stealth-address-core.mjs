#!/usr/bin/env node
/**
 * Sincroniza src/services/stealthAddressCore.ts (fuente canónica) hacia las
 * copias generadas en app/BizneAI y desktop/bizneai_desktop. Mismo patrón
 * que sync-offline-auth-core.mjs / sync-merkle-core.mjs.
 *
 * Uso:
 *   node scripts/sync-stealth-address-core.mjs          # sincroniza (copia)
 *   node scripts/sync-stealth-address-core.mjs --check  # falla (exit 1) si
 *                                                        # alguna copia está
 *                                                        # desactualizada
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(__dirname, '..'); // app/dameCodigo
const monorepoRoot = join(repoRoot, '..', '..'); // BizneAI-DameCodigo

const SOURCE = join(repoRoot, 'src', 'services', 'stealthAddressCore.ts');

const TARGETS = [
  join(monorepoRoot, 'app', 'BizneAI', 'src', 'services', 'stealthAddressCore.ts'),
  join(monorepoRoot, 'desktop', 'bizneai_desktop', 'src', 'services', 'stealthAddressCore.ts'),
];

const HEADER = `/**
 * AUTO-GENERADO — no editar este archivo directamente.
 *
 * Fuente canónica: app/dameCodigo/src/services/stealthAddressCore.ts
 * Regenerar con: node app/dameCodigo/scripts/sync-stealth-address-core.mjs
 *
 * Este archivo mantiene idéntica, byte a byte, la lógica de direcciones
 * stealth ERC-5564/6538 entre DameCodigo, Android y Desktop. Editar una
 * copia en vez de la fuente hace que esta plataforma vuelva a divergir de
 * las demás.
 */

`;

function buildOutput(sourceContents) {
  return HEADER + sourceContents;
}

function main() {
  if (!existsSync(SOURCE)) {
    console.error(`[sync-stealth-address-core] No se encontró la fuente: ${SOURCE}`);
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
    console.log(`[sync-stealth-address-core] Escrito: ${target}`);
  }

  if (checkOnly) {
    if (stale.length === 0 && missing.length === 0) {
      console.log('[sync-stealth-address-core] Todas las copias están al día.');
      process.exit(0);
    }
    for (const f of missing) console.error(`[sync-stealth-address-core] FALTA: ${f}`);
    for (const f of stale) console.error(`[sync-stealth-address-core] DESACTUALIZADO: ${f}`);
    process.exit(1);
  }

  if (stale.length === 0 && missing.length === 0) {
    console.log('[sync-stealth-address-core] Ya estaban todas al día — nada que hacer.');
  }
}

main();
