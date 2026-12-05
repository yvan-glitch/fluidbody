#!/usr/bin/env bash
# tv-sim.sh : compile FluidBody+ pour le simulateur Apple TV (Xcode 27), l'installe
# et la lance. Version Release : le code JS est embarqué, pas besoin de Metro.
#
# Le projet natif iOS (iPhone / Duo / iPad) et le projet tvOS ne peuvent pas
# cohabiter dans ios/ : `expo prebuild` écrit toujours au même endroit. Ce script
# range donc le projet iPhone dans ios-duo/ le temps du travail TV, et garde le
# projet TV dans ios-tv/ quand on revient à l'iPhone (scripts/duo-sim.sh fait
# l'échange inverse tout seul). Le fichier ios/.fluidbody-platform dit lequel
# est actif.
set -e
cd "$(dirname "$0")/.."
ACTIVE="duo"; [ -f ios/.fluidbody-platform ] && ACTIVE="$(cat ios/.fluidbody-platform)"

if [ "$ACTIVE" != "tv" ]; then
  echo "→ Mise de côté du projet iPhone (ios-duo/)"
  [ -d ios-duo ] && { echo "ios-duo/ existe déjà : état inattendu, j'arrête."; exit 1; }
  mv ios ios-duo
  if [ -d ios-tv ]; then
    echo "→ Reprise du projet Apple TV existant"
    mv ios-tv ios
  else
    echo "→ Génération du projet Apple TV (quelques minutes, pod install compris)"
    if ! CI=1 EXPO_TV=1 npx expo prebuild --platform ios 2>&1 | tee prebuild-tv.log; then
      echo "Prebuild TV en échec, voir prebuild-tv.log. Je remets le projet iPhone."
      rm -rf ios; mv ios-duo ios; exit 1
    fi
    echo tv > ios/.fluidbody-platform
  fi
fi

# Simulateur Apple TV : on prend le premier disponible, on télécharge tvOS sinon.
UDID="$(xcrun simctl list devices available | grep -m1 'Apple TV' | grep -oE '[0-9A-F-]{36}' || true)"
if [ -z "$UDID" ]; then
  echo "→ Aucun simulateur Apple TV : téléchargement de tvOS (environ 4 Go)"
  xcodebuild -downloadPlatform tvOS
  UDID="$(xcrun simctl list devices available | grep -m1 'Apple TV' | grep -oE '[0-9A-F-]{36}' || true)"
fi
[ -z "$UDID" ] && { echo "Toujours pas de simulateur Apple TV. Crée-en un dans Device Hub (bouton +), puis relance."; exit 1; }

DD="$HOME/Library/Developer/Xcode/DerivedData/FluidBodyTV-sim"
# Release compile par défaut arm64 ET x86_64 ; la tranche Intel casse sur
# QuickCrypto (intrinsèques NEON) et ne sert à rien sur un Mac Apple silicon.
echo "→ Compilation Apple TV (longue la première fois)"
EXPO_TV=1 SENTRY_DISABLE_AUTO_UPLOAD=true xcodebuild -workspace ios/FluidBody.xcworkspace -scheme FluidBody \
  -configuration Release -sdk appletvsimulator -destination "id=$UDID" -derivedDataPath "$DD" \
  ONLY_ACTIVE_ARCH=YES EXCLUDED_ARCHS=x86_64 build 2>&1 \
  | tee build-tv.log | grep -E " error: |BUILD (SUCCEEDED|FAILED)" || true
if ! grep -q "BUILD SUCCEEDED" build-tv.log; then echo "Compilation TV en échec, voir build-tv.log"; exit 1; fi

xcrun simctl boot "$UDID" 2>/dev/null || true
open /Applications/Xcode.app/Contents/Applications/DeviceHub.app
xcrun simctl terminate "$UDID" com.ytissot.fluidbody 2>/dev/null || true
xcrun simctl install "$UDID" "$DD/Build/Products/Release-appletvsimulator/FluidBody.app"
xcrun simctl launch "$UDID" com.ytissot.fluidbody
echo "→ App lancée sur le simulateur Apple TV. Pour revenir à l'iPhone Duo : ./scripts/duo-sim.sh"
