#!/bin/bash
# Construye "Loop Studio.app" en dist/ a partir de app/ (la misma app que la web).
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="dist/Loop Studio.app"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

rm -rf "$OUT"
mkdir -p "$OUT/Contents/MacOS" "$OUT/Contents/Resources/web"

# Ejecutable universal (Intel y Apple Silicon).
for arch in x86_64 arm64; do
  swiftc -O -swift-version 5 -target "$arch-apple-macos12.0" \
    -framework Cocoa -framework WebKit desktop/LoopStudio.swift -o "$TMP/LoopStudio-$arch"
done
lipo -create "$TMP"/LoopStudio-* -output "$OUT/Contents/MacOS/LoopStudio"

cp desktop/Info.plist "$OUT/Contents/Info.plist"

# Archivos web, sin pruebas ni service worker.
rsync -a --exclude tests --exclude package.json --exclude sw.js --exclude .nojekyll app/ "$OUT/Contents/Resources/web/"

# Icono con fondo transparente (qlmanage lo rellenaba de blanco).
swift desktop/svg2png.swift desktop/icon-mac.svg "$TMP/icon-mac.svg.png" 1024
SET="$TMP/AppIcon.iconset"; mkdir -p "$SET"
for s in 16 32 128 256 512; do
  sips -z $s $s "$TMP/icon-mac.svg.png" --out "$SET/icon_${s}x${s}.png" >/dev/null
  sips -z $((s*2)) $((s*2)) "$TMP/icon-mac.svg.png" --out "$SET/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$SET" -o "$OUT/Contents/Resources/AppIcon.icns"

# Firma local para que macOS la abra sin quejarse de que está dañada.
codesign --force --deep --sign - "$OUT"
echo "Listo: $OUT"
