#!/bin/bash
# Quick dev bundle (no APK): bundles web/src into $OUT and links the big asset folders.
# Serve it with: cd $OUT && python3 -m http.server 8790
set -e
W="$(cd "$(dirname "$0")/../../web" && pwd)"
OUT="${OUT:-/tmp/nr-www}"
mkdir -p "$OUT/fonts" "$OUT/assets"
cd "$W" && npx esbuild src/main.js --bundle --format=iife --target=es2019 --legal-comments=none --outfile="$OUT/game.js" --log-level=warning
cp "$W/index.html" "$OUT/index.html"; cp "$W"/fonts/*.woff2 "$OUT/fonts/"
for d in tex sky art music; do [ -e "$OUT/assets/$d" ] || ln -s "$W/assets/$d" "$OUT/assets/$d"; done
echo "dev build in $OUT"
