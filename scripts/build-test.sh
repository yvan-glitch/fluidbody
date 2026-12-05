#!/usr/bin/env bash
# build-test.sh : build de TEST de la branche en cours (iPhone, iPad, iPhone Duo)
# dans le cloud EAS avec Xcode 27.2, puis envoi sur TestFlight.
#
# Différences avec build-ios.sh (production) :
#   - profil `duo-test` : image Xcode 27.2 (obligatoire pour remplir l'écran du Duo)
#   - canal de mises à jour `duo-test`, SÉPARÉ de `production` : ce build ne
#     recevra pas les OTA de prod (qui remplaceraient son code par celui de main),
#     et un OTA de test ne partira jamais chez les utilisateurs.
#   - vérifie que la branche EN COURS est commitée et poussée (pas forcément main).
set -e
cd "$(dirname "$0")/.."
BRANCH="$(git rev-parse --abbrev-ref HEAD)"
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "❌ Modifications non commitées. Commite d'abord."; git status --short --untracked-files=no; exit 1
fi
git fetch -q origin "$BRANCH" || true
if [ "$(git rev-parse HEAD)" != "$(git rev-parse "origin/$BRANCH" 2>/dev/null || echo none)" ]; then
  echo "❌ La branche $BRANCH n'est pas identique à GitHub. Lance :  git push"; exit 1
fi
echo "✅ Branche $BRANCH commitée et poussée ($(git rev-parse --short HEAD)). Lancement du build de test."
npx eas-cli build --profile duo-test --platform ios --auto-submit-with-profile=production --no-wait "$@"
