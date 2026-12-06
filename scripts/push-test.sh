#!/usr/bin/env bash
# push-test.sh : envoie le code de la branche en cours aux builds de TEST
# (profil EAS `duo-test`, installés via TestFlight), sans refaire de build.
#
# Publie UNIQUEMENT sur le canal `duo-test`. N'atteint jamais les utilisateurs :
# la production écoute `production` et `production-tv` (voir push-update.sh).
#
# Usage : ./scripts/push-test.sh "ce qui change"
set -e
cd "$(dirname "$0")/.."
MESSAGE="${1:-Mise à jour de test}"
BRANCH="$(git rev-parse --abbrev-ref HEAD)"
if [ "$BRANCH" = "main" ]; then
  echo "❌ Tu es sur main. Les tests se publient depuis une branche de travail."; exit 1
fi
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "❌ Modifications non commitées."; git status --short --untracked-files=no; exit 1
fi
git fetch -q origin "$BRANCH" || true
if [ "$(git rev-parse HEAD)" != "$(git rev-parse "origin/$BRANCH" 2>/dev/null || echo none)" ]; then
  echo "❌ La branche $BRANCH n'est pas identique à GitHub. Lance :  git push"; exit 1
fi
echo "🧪 Envoi de $BRANCH ($(git rev-parse --short HEAD)) sur le canal de test duo-test"
npx eas-cli update --channel duo-test --platform ios --message "$MESSAGE"
echo "✅ Publié. Ferme complètement FluidBody+ sur le téléphone, rouvre-la, attends 10 secondes, puis ferme et rouvre encore une fois."
