#!/usr/bin/env bash
# duo-sim.sh : compile l'app pour le simulateur iPhone Duo (Xcode 27), l'installe
# et la lance. Contourne `expo run:ios`, qui ne connaît pas Device Hub en SDK 54.
# Prérequis : `npx expo start` qui tourne dans une autre fenêtre du Terminal.
cd "$(dirname "$0")/.." || exit 1
# Si le projet Apple TV est actif dans ios/ (voir scripts/tv-sim.sh), on le range
# dans ios-tv/ et on remet le projet iPhone.
if [ -f ios/.fluidbody-platform ] && [ "$(cat ios/.fluidbody-platform)" = "tv" ]; then
  [ -d ios-duo ] || { echo "ios-duo/ introuvable : impossible de revenir au projet iPhone."; exit 1; }
  echo "→ Retour au projet iPhone (le projet Apple TV est rangé dans ios-tv/)"
  mv ios ios-tv && mv ios-duo ios
fi
cd ios || exit 1
SENTRY_DISABLE_AUTO_UPLOAD=true xcodebuild -workspace FluidBody.xcworkspace -scheme FluidBody \
  -configuration Debug -destination 'platform=iOS Simulator,name=iPhone Duo' build 2>&1 \
  | tee ../build-duo.log | grep -E " error: |BUILD (SUCCEEDED|FAILED)"
if ! grep -q "BUILD SUCCEEDED" ../build-duo.log; then echo "Compilation en échec, voir build-duo.log"; exit 1; fi
xcrun simctl boot "iPhone Duo" 2>/dev/null
open /Applications/Xcode.app/Contents/Applications/DeviceHub.app
DUO_ID="$(xcrun simctl list devices available | grep -m1 'iPhone Duo' | grep -oE '[0-9A-F-]{36}')"
xcrun simctl terminate "$DUO_ID" com.ytissot.fluidbody 2>/dev/null
xcrun simctl install "$DUO_ID" ~/Library/Developer/Xcode/DerivedData/FluidBody-*/Build/Products/Debug-iphonesimulator/FluidBody.app
xcrun simctl launch "$DUO_ID" com.ytissot.fluidbody
