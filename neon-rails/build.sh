#!/usr/bin/env bash
# Builds dist/NeonRails.apk with the plain Android SDK tools (no Gradle needed).
# Requires: Node 18+, JDK 17+, Android SDK with build-tools 36.0.0 and platforms;android-36.
# Optional: BUNDLETOOL=/path/to/bundletool.jar also builds dist/NeonRails.aab for Google Play.
set -euo pipefail
cd "$(dirname "$0")"
ROOT=$(pwd)
SDK=${ANDROID_HOME:-${ANDROID_SDK_ROOT:-/opt/android-sdk}}
BT="$SDK/build-tools/36.0.0"
JAR="$SDK/platforms/android-36/android.jar"
# Version comes from BUILD in web/src/main.js (e.g. 2.13.0 -> name 2.13.0, code 21300) unless overridden
BUILD_VER=$(sed -n "s/^const BUILD = '\([0-9.]*\)';.*/\1/p" web/src/main.js)
[ -n "$BUILD_VER" ] || { echo "Could not read BUILD from web/src/main.js"; exit 1; }
IFS=. read -r V_MAJ V_MIN V_PAT <<< "$BUILD_VER"
VERSION_NAME=${VERSION_NAME:-$BUILD_VER}
VERSION_CODE=${VERSION_CODE:-$(( V_MAJ * 10000 + V_MIN * 100 + ${V_PAT:-0} ))}
echo "==> Version $VERSION_NAME ($VERSION_CODE)"

OUT="$ROOT/build"
KEYSTORE=${KEYSTORE:-$ROOT/android/neonrails-release.keystore}
KS_PASS=${KS_PASS:-neonrails}

[ -x "$BT/aapt2" ] || { echo "Android build-tools 36.0.0 not found under $SDK"; exit 1; }
[ -f "$JAR" ] || { echo "platforms;android-36 not found under $SDK"; exit 1; }
rm -rf "$OUT"
mkdir -p "$OUT"/{compiled,gen,classes,dex,assets/www} dist

echo "==> Bundling game (esbuild)"
( cd web && [ -d node_modules ] || npm ci --no-audit --no-fund )
( cd web && npx esbuild src/main.js --bundle --minify --format=iife --target=es2019 --legal-comments=none --outfile="$OUT/assets/www/game.js" --log-level=warning )
cp web/index.html "$OUT/assets/www/index.html"
mkdir -p "$OUT/assets/www/fonts" && cp web/fonts/*.woff2 "$OUT/assets/www/fonts/"
# CC0 photo textures and sky maps (see web/assets/CREDITS.md)
mkdir -p "$OUT/assets/www/assets" && cp -r web/assets/tex web/assets/sky web/assets/art web/assets/music "$OUT/assets/www/assets/"

echo "==> Compiling resources (aapt2)"
"$BT/aapt2" compile --dir android/res -o "$OUT/compiled/res.zip"
"$BT/aapt2" link -o "$OUT/base.apk" -I "$JAR" \
  --manifest android/AndroidManifest.xml \
  --min-sdk-version 24 --target-sdk-version 36 \
  --version-code "$VERSION_CODE" --version-name "$VERSION_NAME" \
  -A "$OUT/assets" --java "$OUT/gen" \
  "$OUT/compiled/res.zip"

echo "==> Compiling Java"
javac -nowarn -Xlint:-options -source 8 -target 8 -bootclasspath "$JAR" -classpath "$BT/core-lambda-stubs.jar" -d "$OUT/classes" \
  $(find android/src "$OUT/gen" -name '*.java')

echo "==> Dexing (d8)"
"$BT/d8" --release --min-api 24 --lib "$JAR" --output "$OUT/dex" $(find "$OUT/classes" -name '*.class')

echo "==> Packaging"
cp "$OUT/base.apk" "$OUT/unsigned.apk"
( cd "$OUT/dex" && zip -q -X ../unsigned.apk classes.dex )
"$BT/zipalign" -f -p 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"

if [ ! -f "$KEYSTORE" ]; then
  echo "==> Creating signing key $KEYSTORE (keep it to ship updates over the same install)"
  keytool -genkeypair -v -keystore "$KEYSTORE" -storepass "$KS_PASS" -keypass "$KS_PASS" \
    -alias neonrails -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=Neon Rails, O=Neon Rails, C=US" >/dev/null 2>&1
fi

echo "==> Signing"
"$BT/apksigner" sign --ks "$KEYSTORE" --ks-pass "pass:$KS_PASS" --ks-key-alias neonrails \
  --out dist/NeonRails.apk "$OUT/aligned.apk"
"$BT/apksigner" verify dist/NeonRails.apk
ls -lh dist/NeonRails.apk
echo "Done: dist/NeonRails.apk"

# ---- Optional: Android App Bundle for Google Play (needs bundletool) ----
if [ -n "${BUNDLETOOL:-}" ]; then
  echo "==> Building app bundle"
  "$BT/aapt2" link --proto-format -o "$OUT/proto.apk" -I "$JAR" \
    --manifest android/AndroidManifest.xml \
    --min-sdk-version 24 --target-sdk-version 36 \
    --version-code "$VERSION_CODE" --version-name "$VERSION_NAME" \
    -A "$OUT/assets" "$OUT/compiled/res.zip"
  rm -rf "$OUT/aab" && mkdir -p "$OUT/aab/base/manifest" "$OUT/aab/base/dex"
  ( cd "$OUT/aab/base" && unzip -q ../../proto.apk && mv AndroidManifest.xml manifest/ )
  cp "$OUT/dex/classes.dex" "$OUT/aab/base/dex/"
  ( cd "$OUT/aab/base" && zip -q -r -X ../base.zip . )
  rm -f dist/NeonRails.aab
  java -jar "$BUNDLETOOL" build-bundle --modules="$OUT/aab/base.zip" --output=dist/NeonRails.aab
  # upload key; with Play App Signing, Google re-signs for delivery
  jarsigner -keystore "$KEYSTORE" -storepass "$KS_PASS" -sigalg SHA256withRSA -digestalg SHA-256 dist/NeonRails.aab neonrails >/dev/null
  ls -lh dist/NeonRails.aab
  echo "Done: dist/NeonRails.aab"
fi
