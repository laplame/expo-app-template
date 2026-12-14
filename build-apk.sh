#!/bin/bash

# Script para generar APK o AAB de un flavor.
# Uso: ./build-apk.sh [consumer|influencer] [web|play] [apk|aab]
#   consumer   — cupones (com.damecodigo.app)
#   influencer — cupones + panel, monetización y Social Layer
#                (com.damecodigo.app.influencer)
#   web        — build completo, con funciones cripto (default)
#   play       — build para Google Play, sin wallet/saldos/intercambio/LUXAE/
#                smart contract (backend y sitio web no cambian)
#   apk        — APK local, firma de depuración (default)
#   aab        — Android App Bundle para Play, firma de release (upload)

set -e

FLAVOR="${1:-consumer}"
DISTRIBUTION="${2:-web}"
FORMAT="${3:-apk}"
case "$FLAVOR" in
  consumer|influencer) ;;
  *)
    echo "Uso: ./build-apk.sh [consumer|influencer] [web|play] [apk|aab]"
    exit 1
    ;;
esac
case "$DISTRIBUTION" in
  web|play) ;;
  *)
    echo "Uso: ./build-apk.sh [consumer|influencer] [web|play] [apk|aab]"
    exit 1
    ;;
esac
case "$FORMAT" in
  apk|aab) ;;
  *)
    echo "Uso: ./build-apk.sh [consumer|influencer] [web|play] [apk|aab]"
    exit 1
    ;;
esac

ROOT="$(cd "$(dirname "$0")" && pwd)"

if [ "$FORMAT" = "aab" ]; then
  echo "🔨 Building AAB ($FLAVOR, $DISTRIBUTION, firma de publicación)..."
elif [ "$DISTRIBUTION" = "play" ]; then
  echo "🔨 Building APK ($FLAVOR, Play-safe: sin funciones cripto)..."
else
  echo "🔨 Building APK ($FLAVOR, $DISTRIBUTION)..."
fi

TIMESTAMP=$(date +%Y%m%d_%H%M%S)
ARTIFACT_NAME="damecodigo_${FLAVOR}_${DISTRIBUTION}_${TIMESTAMP}.${FORMAT}"
GENERATED="$ROOT/src/appFlavor.generated.ts"
PREV_GENERATED="$(cat "$GENERATED")"
DIST_GENERATED="$ROOT/src/distribution.generated.ts"
PREV_DIST_GENERATED="$(cat "$DIST_GENERATED")"
DIST_MARKER="$ROOT/android/.distribution"
if [ -f "$DIST_MARKER" ]; then
  PREV_DIST_MARKER="$(cat "$DIST_MARKER")"
else
  PREV_DIST_MARKER="web"
fi

restore_flavor_file() {
  printf '%s\n' "$PREV_GENERATED" > "$GENERATED"
  printf '%s\n' "$PREV_DIST_GENERATED" > "$DIST_GENERATED"
  # Se deja el valor anterior (o web). Borrarlo haría que el cache de autolinking
  # se quedara con el hash de play: el archivo ausente no se compara.
  printf '%s\n' "$PREV_DIST_MARKER" > "$DIST_MARKER"
}
trap restore_flavor_file EXIT

cat > "$GENERATED" <<EOF
// Lo reescribe build-apk.sh al compilar cada flavor. En desarrollo queda en consumer.
export const APP_FLAVOR = '${FLAVOR}' as 'consumer' | 'influencer';
EOF

cat > "$DIST_GENERATED" <<EOF
// Lo reescribe build-apk.sh al compilar. En desarrollo y en el build web queda en 'web'.
export const DISTRIBUTION = '${DISTRIBUTION}' as 'web' | 'play';
EOF

# Gradle (autolinking, Metro y packaging) lee este archivo. La variable de entorno
# no alcanza: el daemon no la hereda y el cache de autolinking no la tiene en cuenta.
printf '%s\n' "$DISTRIBUTION" > "$DIST_MARKER"

VARIANT="$(printf '%s' "$FLAVOR" | awk '{print toupper(substr($0,1,1)) substr($0,2)}')"

# Leído por metro.config.js: excluye del bundle (no solo oculta) los módulos de wallet/cripto.
export DAMECODIGO_DISTRIBUTION="$DISTRIBUTION"

GRADLE_ARGS=()
if [ "$FORMAT" = "aab" ]; then
  GRADLE_TASK="bundle${VARIANT}Release"
  GRADLE_ARGS+=(-Pdamecodigo.releaseSign=true)
  SRC_ARTIFACT="$ROOT/android/app/build/outputs/bundle/${FLAVOR}Release/app-${FLAVOR}-release.aab"
else
  GRADLE_TASK="assemble${VARIANT}Release"
  SRC_ARTIFACT="$ROOT/android/app/build/outputs/apk/${FLAVOR}/release/app-${FLAVOR}-release.apk"
fi

(cd "$ROOT/android" && ./gradlew "$GRADLE_TASK" "${GRADLE_ARGS[@]}")

mv "$SRC_ARTIFACT" "$ROOT/$ARTIFACT_NAME"

# Gradle (minSdk 24) deja el APK solo con firma v2. Varios instaladores
# responden "problem parsing the package" si falta la firma v1 (JAR).
if [ "$FORMAT" = "apk" ] && [ -n "${ANDROID_HOME:-}" ]; then
  APKSIGNER="$(ls -d "$ANDROID_HOME"/build-tools/*/apksigner 2>/dev/null | sort -V | tail -1)"
  if [ -n "$APKSIGNER" ]; then
    # minSdk 24 hace que apksigner omita la firma v1 aunque se pida.
    # --min-sdk-version 21 solo afecta la firma, no el mínimo real de la app.
    "$APKSIGNER" sign \
      --ks "$ROOT/android/app/debug.keystore" \
      --ks-pass pass:android \
      --key-pass pass:android \
      --ks-key-alias androiddebugkey \
      --min-sdk-version 21 \
      --v1-signing-enabled true \
      --v2-signing-enabled true \
      --v3-signing-enabled false \
      "$ROOT/$ARTIFACT_NAME"
  fi
fi

rm -f "$ROOT/damecodigo-${FLAVOR}-latest.${FORMAT}"
cp -f "$ROOT/$ARTIFACT_NAME" "$ROOT/damecodigo-${FLAVOR}-latest.${FORMAT}"
# Copia real (no un enlace): si se comparte el atajo, el teléfono recibe el APK completo.
if [ "$FLAVOR" = "consumer" ] && [ "$FORMAT" = "apk" ]; then
  rm -f "$ROOT/damecodigo-latest.apk"
  cp -f "$ROOT/$ARTIFACT_NAME" "$ROOT/damecodigo-latest.apk"
fi

LABEL=$(printf '%s' "$FORMAT" | tr '[:lower:]' '[:upper:]')
echo "✅ $LABEL generado: $ARTIFACT_NAME"
echo "🔗 Enlace: damecodigo-${FLAVOR}-latest.${FORMAT} → $ARTIFACT_NAME"
echo "📦 Tamaño: $(du -h "$ROOT/$ARTIFACT_NAME" | cut -f1)"

# Limpiar carpetas de build innecesarias
echo "🧹 Limpiando carpetas de build..."

# Limpiar build de Android (mantener solo el APK release si existe)
rm -rf android/app/build/intermediates
rm -rf android/app/build/tmp
rm -rf android/app/build/generated
rm -rf android/app/build/outputs/logs
rm -rf android/app/build/outputs/apk/debug

rm -rf android/build/intermediates
rm -rf android/.gradle/caches
rm -rf android/.cxx

# Limpiar node_modules/.cache si existe
rm -rf node_modules/.cache

echo "✨ Limpieza completada"
echo ""
echo "📱 $LABEL listo: $ARTIFACT_NAME"

