#!/bin/sh
# Copies the SwiftNES emulator's browser build into src/vendor/swiftnes, where
# the ![SwiftNES] Markdown embed loads it from (see "SwiftNES embed" in DEVDOC.md).
#
#   scripts/sync-swiftnes.sh [path to SwiftNES-Backend]
#
# Build the core first (SwiftNES-Backend/Wasm/build.sh). The copies are
# committed, so the site builds without the SwiftNES repo next to it.
set -eu

cd "$(dirname "$0")/.."
SOURCE="${1:-../../SwiftNES/SwiftNES-Backend}"
WEB="$SOURCE/Web"
DEST=src/vendor/swiftnes

for file in swiftnes.js audio-worklet.js swiftnes.wasm roms/brickbreaker.nes roms/brickbreaker.LICENSE.txt; do
    if [ ! -f "$WEB/$file" ]; then
        echo "error: $WEB/$file is missing (run Wasm/build.sh in SwiftNES-Backend first)" >&2
        exit 1
    fi
done

cp "$WEB/swiftnes.js" "$WEB/audio-worklet.js" "$WEB/swiftnes.wasm" "$DEST/"
cp "$WEB/roms/brickbreaker.nes" "$WEB/roms/brickbreaker.LICENSE.txt" "$DEST/"

COMMIT="$(git -C "$SOURCE" rev-parse --short HEAD 2>/dev/null || echo unknown)"
DIRTY="$(git -C "$SOURCE" status --porcelain -- Sources Wasm Web 2>/dev/null | head -1)"
[ -n "$DIRTY" ] && COMMIT="$COMMIT (plus uncommitted changes)"
printf 'SwiftNES-Backend %s, copied %s\n' "$COMMIT" "$(date +%Y-%m-%d)" > "$DEST/VERSION"

echo "Copied SwiftNES $COMMIT to $DEST ($(wc -c < "$DEST/swiftnes.wasm" | tr -d ' ') byte module)"
