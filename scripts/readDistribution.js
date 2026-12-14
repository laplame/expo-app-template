const fs = require('fs');
const path = require('path');

/**
 * web | play. Lee android/.distribution, que escribe build-apk.sh (y el hook de EAS)
 * antes de Gradle. El daemon de Gradle no ve variables de entorno nuevas, y el cache
 * de autolinking tampoco: por eso no basta con DAMECODIGO_DISTRIBUTION.
 */
function readDistribution(projectRoot) {
  const file = path.join(projectRoot, 'android', '.distribution');
  try {
    const value = fs.readFileSync(file, 'utf8').trim();
    if (value === 'play' || value === 'web') return value;
  } catch {
    // El build de desarrollo no escribe el archivo.
  }
  return process.env.DAMECODIGO_DISTRIBUTION === 'play' ? 'play' : 'web';
}

module.exports = { readDistribution };
