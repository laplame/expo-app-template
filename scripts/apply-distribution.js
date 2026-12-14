#!/usr/bin/env node
/**
 * Hook de EAS Build (ver package.json: "eas-build-pre-install"). A diferencia de
 * build-apk.sh (que solo se usa para builds locales), `eas build`/`eas submit` nunca
 * reescriben src/distribution.generated.ts ni src/appFlavor.generated.ts — por eso el
 * AAB subido vía EAS seguía trayendo el código y el SDK nativo de MetaMask aunque
 * DAMECODIGO_DISTRIBUTION=play estuviera puesto en eas.json (esa env var solo controlaba
 * metro.config.js/react-native.config.js, no este archivo). Este script hace, en el
 * contenedor de EAS, la misma reescritura que build-apk.sh hace localmente.
 *
 * No hace falta restaurar nada al salir (como sí hace build-apk.sh con `trap`): el
 * contenedor de EAS es descartable.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DISTRIBUTION = process.env.DAMECODIGO_DISTRIBUTION === 'play' ? 'play' : 'web';
const FLAVOR = process.env.DAMECODIGO_FLAVOR === 'influencer' ? 'influencer' : 'consumer';

fs.writeFileSync(
  path.join(ROOT, 'src/distribution.generated.ts'),
  `// Reescrito por scripts/apply-distribution.js (hook eas-build-pre-install) o por build-apk.sh.\nexport const DISTRIBUTION = '${DISTRIBUTION}' as 'web' | 'play';\n`,
  'utf8'
);

fs.writeFileSync(
  path.join(ROOT, 'src/appFlavor.generated.ts'),
  `// Reescrito por scripts/apply-distribution.js (hook eas-build-pre-install) o por build-apk.sh.\nexport const APP_FLAVOR = '${FLAVOR}' as 'consumer' | 'influencer';\n`,
  'utf8'
);

// Lo leen react-native.config.js, metro.config.js y app/build.gradle. Tiene que ser un
// archivo: el cache de autolinking no ve DAMECODIGO_DISTRIBUTION.
fs.writeFileSync(path.join(ROOT, 'android', '.distribution'), `${DISTRIBUTION}\n`, 'utf8');

console.log(`[apply-distribution] DISTRIBUTION=${DISTRIBUTION} APP_FLAVOR=${FLAVOR}`);
