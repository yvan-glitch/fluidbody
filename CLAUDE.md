# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

FluidBody is a **Pilates/wellness mobile app** built with React Native + Expo (SDK 54). It targets iOS and Android with support for iPad scaling. The app is in French by default and supports 2 languages (fr, en) with auto-detection from device locale (`SUPPORTED_APP_LANGS` in App.js; es/it devices fall back to fr). Les blocs es/it n'existent PAS dans `T` (data.js), contrairement à ce que d'anciennes notes affirmaient.

## Règles de travail (10.10.2026, après la divergence des deux Mac)

Contexte : le clone du Mac du bureau était resté au 12 mai ; les builds 121 à 142
des 8 et 9 octobre sont partis de là (app de mai + logo + Google), d'où tirets,
vidéos cassées et crash sur l'iPhone. Les commits de cette lignée sont gardés
dans la branche `sauvegarde/bureau-2026-10-09`.

- **GitHub est la seule source de vérité.** Deux Mac (maison et bureau), donc :
  `git pull` avant de commencer, `./scripts/fin.sh "message"` (commit + push)
  avant de quitter le Mac et avant tout build ou OTA.
- **Jamais de build ni d'OTA depuis un arbre non commité ou non poussé** :
  `scripts/check-clean.sh` le vérifie, il est appelé par `push-update.sh` et
  `build-ios.sh`. Sur expo.dev, un git ref avec `*` = build non traçable.
- **Builds** : `./scripts/build-ios.sh` (cloud EAS, profil production, envoi
  TestFlight). Un build natif n'est nécessaire que si package.json, app.json,
  les plugins ou `modules/` changent ; sinon OTA (`./scripts/push-update.sh`).
- **Fin de session Claude** : commit + push systématiques, confirmés dans le
  message de clôture.
- **Fichiers hors git à copier à la main sur chaque Mac** : `.env`,
  `credentials.json`, `credentials/`.
- **Connexion Google** : module natif `@react-native-google-signin` si
  `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` est défini, sinon repli Supabase OAuth
  par navigateur (`src/lib/googleAuth.js`, `expo-web-browser`, redirect
  `fluidbody://auth-callback`).

## Chantier iPhone Duo / Xcode 27 (05.12.2026, branche `iphone-duo`)

Tout ce qui suit vit sur la branche `iphone-duo`, PAS sur `main`. Rien n'est en
production. Avant un OTA ou un build de prod : `git checkout main`.

- **Mise en page vivante** : `src/hooks/useLayout.js` (useWindowDimensions).
  Ne plus lire `Dimensions.get('window')` au niveau module dans du code neuf :
  sur le Duo la fenêtre change de taille sans relancer l'app (pliage, rotation,
  Split View). Il reste ~25 lectures figées à migrer (PilierPanel, fond animé,
  lecteur, écrans secondaires).
- **Seuils** : >= 600 pt = grand écran (colonne centrée) ; >= 700 pt utiles =
  « Pour toi » en deux colonnes (`DUO_TWO_COL` dans MonCorps.js).
- **Barre d'onglets** : flottante en bas (apparaît et disparaît au défilement)
  partout en portrait : iPhone classique, iPad, Duo fermé, Duo ouvert en
  portrait. En PAYSAGE seulement, quand iOS réserve une colonne à droite pour
  l'heure, elle devient un rail fin d'icônes sans texte logé dans cette colonne.
  Décisions d'Yvan après tests sur le vrai Duo (06.12) : pas de rail téléphone
  fermé ; pas de rail large avec libellés (refusé le 05.12).
- **Onglet Séances** : icône « teaser » (pas la méduse, refusée par Yvan).
- **Accueil épuré** : la séance du jour d'abord, en grande image sans cadre ;
  cartes de rangées sans contour avec texte sous l'image ; Matériel et promo
  après la séance. Pas de flou temps réel dans ce qui défile (règle du 07.07).
- **Ne pas cloner l'app Forme d'Apple** : s'inspirer de la sensation, garder
  l'identité FluidBody+.
- **Xcode 27 / iOS 27** : `plugins/withXcode27.js` applique 3 correctifs à chaque
  prebuild (cibles de déploiement des pods, RevenueCat PaywallColor.swift,
  cycle de vie UIScene). Ce sont des pansements : à retirer en passant à
  react-native-purchases v10 et à un SDK Expo qui gère Device Hub et les scènes.
- **`expo run:ios` ne marche pas avec Xcode 27** (Simulator.app remplacé par
  Device Hub, non géré par Expo 54). Utiliser `./scripts/duo-sim.sh` (iPhone Duo,
  Debug, nécessite `npx expo start`) et `./scripts/tv-sim.sh` (Apple TV, Release).
  Les deux projets natifs ne cohabitent pas dans `ios/` : les scripts les
  échangent (`ios-duo/`, `ios-tv/`, marqueur `ios/.fluidbody-platform`).
- **Catalogue** : p5 (Eldoa) retiré de `PILIERS_BASE`, clé NON réutilisée.
  p10 = Wall Pilates, p11 = Chair Pilates (plans de Sabrina du 04.12.2026,
  15 séances chacun, vidéos à tourner, visibles des admins seulement).
  Matériel par séance : `SEANCE_MATERIEL` / `getSeanceMateriel` (data.js).
  Zone « Respiration » et intention « calme » redirigées vers p7.
- **Non vérifié à l'écran au 05.12** : Activité, Progrès, Profil, lecteur vidéo
  sur le Duo ; iPhone classique et iPad après ces changements ; l'app TV au-delà
  de l'écran de connexion. Textes des fiches p10/p11 et photos provisoires à
  faire valider par Sabrina.

## Development Commands

```bash
npx expo start          # Start Metro bundler (Expo Go or dev client)
npx expo start --web    # Start web version
npx expo run:ios        # Build and run on iOS
npx expo run:android    # Build and run on Android
eas build --profile development --platform ios   # EAS dev build
eas build --profile production --platform ios    # EAS production build
```

No test runner or linter is configured.

## Architecture

**App.js (~2 950 lignes) est l'orchestrateur racine**, plus l'unique fichier de l'app : la majorité du code vit désormais sous `src/` (~125 fichiers). App.js garde : les safe-requires natifs, l'init Sentry, la navigation (Tab.Navigator + CustomTabBar), MainApp (état global : abonnement RevenueCat, streak, done, paywall), l'enchaînement des overlays de premier lancement (WelcomeAnimation → MedicalDisclaimer → CoachWelcome), l'auth Supabase (getSession + onAuthStateChange — ATTENTION : ne jamais `await` un appel réseau directement dans le callback onAuthStateChange, deadlock du verrou auth ; le travail est différé via setTimeout(0)) et le root (onboarding, profil).

### Arborescence src/

```
src/
├── components/       # ~30 composants (VideoPlayer, PaywallModal, Meduse,
│   │                 #  StreakCelebration, ElementQuiz, DownloadManager…)
│   ├── ui/           # primitives verre : GlassView, GlassCard, GlassPressable,
│   │                 #  glassTokens (durées/easings) — GlassCard accepte onPress
│   ├── tv/           # variantes Apple TV (GlassCardTV, PilierPanelTV…)
│   └── charts/       # LineChart, MiniRingsRow, CountUpNumber…
├── screens/          # ~20 écrans (MonCorps, Profil, Resume, Bibliotheque,
│                     #  Activity, Statistics, SignIn, ProfileOnboarding…)
├── constants/        # data.js (traductions T fr/en/es/it + séances + piliers),
│                     #  pilierContent, sabrinaQuotes (citation du jour), iap, legal
├── utils.js          # helpers transverses (haptics, piliers, accès séances)
├── utils/            # ~28 modules : healthkit, healthConnect, notifications,
│                     #  downloadsCache, withTimeout, accountDeletion, statistics…
├── theme/            # ThemeProvider (SOMBRE uniquement, décision produit)
├── hooks/            # useLiveHeartRate…
└── lib/              # supabase.js (client + AsyncStorage)
```

### Règles de performance (leçons du 2026-07-07)

- **Jamais plusieurs BlurView dans un ScrollView** : l'écran Profil utilise
  GlassCard `intensity={0}` (verre léger sans blur temps réel) pour tout ce qui
  défile ; seuls les modals gardent un vrai blur.
- **Pas d'ombre animée frame par frame** : les blobs de LivingBackground sont
  rasterisés (`shouldRasterizeIOS` / `renderToHardwareTextureAndroid`).

### Wording

- **Tutoiement partout** (unifié le 2026-07-07). Les italiques font partie du
  design et sont voulus par Yvan — ne pas les retirer.

## Backend & Services

- **Supabase**: Auth (magic link email), user profiles table (`profiles`), session persistence via AsyncStorage
- **RevenueCat**: In-app purchases (monthly/yearly subscription), entitlement `Fluidbody Pilates Pro`
- **Bunny CDN**: Video hosting (HLS `.m3u8` streams)
- **EAS**: Build and submit pipeline (see `eas.json`)

## Key Patterns

- **Safe optional imports**: Native-only modules use `try { require(...) } catch(e) {}` so the app works in Expo Go where native modules aren't available
- **iPad scaling**: `IS_IPAD` flag and `SCALE` factor (relative to 390px iPhone width) used throughout for responsive layout
- **AsyncStorage keys**: `fluid_sub` (subscription status), `fluid_video_resume_v1_*` (video positions), `fluid_onboarding_done`, `fluid_prenom`, `fluid_lang`, `fluid_tension_idxs`, `fluid_done_*` (exercise completion)
- **Translations**: All UI strings go through `const tr = T[lang] || T['fr']` — always access via `tr.key_name`
- **Piliers**: 10 modules actifs (p1-p4, p6-p11 ; p5 retiré le 05.12.2026), jusqu'à 20 séances chacun. Gratuité : voir « Vidéos sécurisées »

## Vidéos sécurisées

Premium Bunny CDN URLs are **never** bundled. Flow:

1. `src/constants/data.js` flags sessions that have a video with `true` at
   index 3 of the séance tuple (e.g. `['Le dos expliqué', "1'59''", 'Comprendre', true]`).
   The Bunny GUID lives only in the Supabase table `video_assets`.
2. `src/utils/videoUrl.js#getSignedVideoUrl(sessionId, kind, lang?)` calls the
   `sign-video-url` Supabase edge function with the user's JWT.
3. The edge function (`supabase/functions/sign-video-url/index.ts`) verifies
   the JWT, looks up `video_assets.bunny_path`, checks entitlement
   (admin allowlist → `profiles.is_subscriber` → live RevenueCat fallback),
   then mints a Bunny Token-Auth URL with a 30-min TTL.
4. `VideoPlayer` and `DownloadManager` consume signed URLs only; the client
   has an in-memory cache that re-signs ~1 min before expiry.

Session id convention: `${pilierKey}_${seanceIndex}` — matches the existing
`DownloadManager` key. Same id is used for HLS, MP4 download, and VTT
subtitles; the edge function picks the asset suffix from `kind`.

Gratuité (26/07/2026, client `canAccessSeanceIndex` et serveur alignés) :
index 0 de chaque pilier + sélection du mois (`FREE_MONTHLY_SELECTION`,
2 vidéos : p9_5 et p7_5 depuis le 13.11.2026, miroir serveur `FREE_MONTHLY_IDS`) + toute la théorie
Comprendre/Ressentir (indices 0-4 de chaque pilier, miroir serveur
`FREE_THEORY_IDS`). Toute modif doit être faite des DEUX côtés.

Visibilité catalogue (26/07/2026) : `src/utils/catalogVisibility.js` est la
source de vérité « cette séance a-t-elle une vidéo / faut-il la montrer ».
Fusionne les flags bundle (s[3]) avec la table `video_assets` (colonne
session_id lisible par le client, refresh au boot, cache AsyncStorage) : une
vidéo liée en DB apparaît sans OTA. Interrupteur `HIDE_UNFILMED` = true depuis
le 13.11.2026 (séances sans vidéo masquées, piliers vides retirés), SAUF
pour les comptes admin qui gardent tout le catalogue comme plan de tournage
(`setCatalogAdminMode`, badge « À filmer », compteur « filmées sur total »). Ne JAMAIS renuméroter les index de séances.

Vidéo « Le matériel » (14.11.2026) : vidéo d'information hors piliers, id
`materiel_0` (ligne `video_assets`, migration 20261114000000). Gratuite pour
tout compte connecté grâce à la règle serveur « index 0 gratuit » : ne pas
changer l'id. Carte `src/components/MaterielCard.js`, en tête de « Pour toi »
tant qu'elle n'a pas été ouverte (`fluid_materiel_seen_v1`) et toujours en
tête d'« Explorer » (iPhone/iPad, pas Apple TV). Lecteur en mode `isInfo` :
rien n'est compté (ni Santé, ni minutes, ni effort, ni « séance faite »).
Le fichier Bunny dure 3'40 : le lecteur coupe à 1'45 (`MATERIEL_END_SEC`,
prop `endAtSec` de VideoPlayer) ; remettre à 0 si le fichier est remplacé.

Début de lecture par vidéo (07.12.2026) : `video_assets.start_sec` (migration
20261207103500, lisible par le client) = secondes à sauter au début du fichier
(logo d'intro des anciens montages de Maëlle, Yvan n'en veut plus : Sabrina doit
apparaître dès la fin du 3, 2, 1). `getVideoStartSec` (catalogVisibility.js),
appliqué dans VideoPlayer : statut réécrit comme pour `endAtSec`, tout seek passe
par `seekTo`. Les nouvelles vidéos sont montées sans logo (start_sec = 0).
Montage : les originaux sont dans `~/Downloads/Fluidbody-Videos/<pilier>/`, Claude
coupe début et fin sans recompresser l'image (ffmpeg `-c:v copy`) et remonte le son.

Lecture adaptative HLS, jusqu'au 1080p (08.12.2026, branche iphone-duo, à
valider sur le Duo avant la production) : Bunny a une version 1080p de toutes
les vidéos (vérifié par sync-thumbnails). `sign-video-url` signe `kind: 'hls'`
par jeton DOSSIER (HMAC-SHA256, `token_path`, jeton dans le chemin) ; format
vérifié avec `scripts/test-jeton-hls.js`. VideoPlayer demande le HLS d'abord
(`HLS_ENABLED`), repasse seul sur le MP4 720p si le flux ne se lit pas ou si la
préférence de qualité est Éco ou Standard. Téléchargements hors ligne : MP4
720p inchangé. Vignettes : `sync-thumbnails.js` tire l'image de la variante HLS
la plus haute ; ne pas régénérer celle de p8_12 (Office), Yvan tient à la photo.

Publier une vidéo sur une séance existante (22.11.2026) :
`node scripts/publier-video.js p6_5 <GUID Bunny> [--push]` vérifie la séance,
contrôle la vidéo chez Bunny si `BUNNY_KEY` est défini, écrit la migration, et
avec `--push` enchaîne `supabase db push` + `fin.sh`. Pas d'OTA nécessaire.

Rangée « Nouveautés » (Pour toi) : vidéos dont `video_assets.created_at` a
moins de 14 jours (`recentVideoIds` dans catalogVisibility.js ; colonne lisible
par le client depuis la migration 20261122020000).

Admins (22.11.2026) : la liste vit dans la table `app_admins` (migration
20261122030000), lue par sign-video-url et par la RPC `is_admin()` que le
client appelle (`src/utils/admin.js`, hook `useIsAdmin`). Ajouter un admin =
une ligne dans la table. `FALLBACK_ADMIN_EMAILS` ne sert que si la RPC ne
répond pas.

Arrivée et notifications (22.11.2026) : première arrivée = compte, prénom,
objectifs, Santé, avertissement médical. L'autorisation des notifications est
demandée après la première séance (ou au 2e lancement), jamais à l'arrivée ;
pause active et phrase du jour sont désactivées par défaut.

Pour toi (22.11.2026, 2e lot) : carte « Reprendre » (`ReprendreCard`, dernière
vidéo interrompue), chips « 5 / 10 / 20 min » sur la séance du jour
(`TEMPS` dans seanceDuJour.js), rangées « Tourné à <lieu> » dès 2 vidéos
(`video_assets.location`, option `--lieu` de publier-video.js), carte admin
« Plan de tournage » (`PlanTournage`, `utils/shootingPlan.js`). Le défi 7 jours
s'affiche tout seul dès que ses 7 vidéos sont en ligne (`challengeLive`).

Setup:
- Bunny dashboard: enable Token Authentication on the pull zone (see
  `supabase/README.md` for the exact clicks).
- Supabase env vars (function secrets, never `EXPO_PUBLIC_*`):
  `BUNNY_TOKEN_KEY`, `BUNNY_PULL_ZONE_HOST`,
  `REVENUECAT_SECRET_API_KEY` (optional), `ADMIN_EMAILS` (optional).
- Run `supabase db push` to create `video_assets` + add `profiles.is_subscriber`,
  then `supabase functions deploy sign-video-url`.

Téléchargements hors-ligne (2026-07-24) : format **v3 = AES-256-CTR natif**
(`react-native-quick-crypto`) avec clé aléatoire par appareil dans le
Keychain (`expo-secure-store`, `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`) —
voir `src/utils/downloadCrypto.js`. Fichier : magic `FBV3` + IV(16) +
ciphertext, I/O en flux (chunks 4 MB) via la nouvelle API `File` d'expo-
file-system. Les fichiers v2 (XOR legacy) restent lisibles et sont migrés
vers v3 à la première lecture ; Expo Go (natif absent) retombe sur v2.
Limite résiduelle : MP4 déchiffré temporaire dans le cache pendant la
lecture (seul un vrai DRM FairPlay ferait mieux — hors scope). NB :
`react-native-quick-base64` est patché pour tvOS par
`scripts/patch-quick-base64-tvos.js` (postinstall) sinon `pod install`
de la cible TV échoue.

## Interblocage expo-screen-orientation (07.12.2026)

App figée puis tuée (0x8BADF00D) sur l'iPhone Duo, build 149 : deux changements
d'orientation rapprochés (plier, déplier, tourner) bloquent le fil principal et
la file `expo.screenorientationregistry` l'un sur l'autre. Correctif natif par
`scripts/patch-screen-orientation-deadlock.js` (postinstall) : demande un BUILD,
un OTA ne suffit pas. Détail dans l'en-tête du script. À retirer quand la lib
est corrigée en amont.

## Metro Config

`metro.config.js` adds Node.js polyfills (`node-libs-react-native`) for Supabase compatibility, with mock `net`/`tls`.

## Crash Monitoring (Sentry)

- DSN injected via `EXPO_PUBLIC_SENTRY_DSN` (see `.env.example`). Empty → Sentry is a no-op.
- Init lives at the top of `App.js` (before any other native module loads). Native iOS/Android crashes are captured automatically.
- `Sentry.setUser({ id })` is wired to the Supabase auth state — only the user ID is sent, no email/PII (`beforeSend` strips email/IP/username).
- `ErrorBoundary` forwards JS render errors to Sentry via `onError`.
- The global `ErrorUtils` handler in prod (`App.js:95`) sends to Sentry and shows a generic alert ("Une erreur est survenue, l'équipe a été notifiée") — no stack trace is exposed.
- All `console.log/warn/error` calls in app code are gated behind `__DEV__` (or routed through `devLog`/`devWarn` helpers) so prod logs stay clean.

**To enable for TestFlight:**
1. Create a "React Native" project on sentry.io.
2. Put the public DSN in your local `.env`: `EXPO_PUBLIC_SENTRY_DSN=https://...@...ingest.sentry.io/...`
3. `eas build --profile production --platform ios` — the env var is bundled at build time.
4. Verify on the Sentry dashboard: trigger a JS error from a dev build, confirm the event arrives. Native crash symbolication needs sourcemap/dSYM upload (wire `sentry-cli` in an EAS post-publish hook later — not done yet).

## HealthKit

The app uses **`@kingstinct/react-native-healthkit` v14** (Nitro Modules).
It replaced the legacy `react-native-health` 1.19 binding in May 2026 after
that lib crashed with NSException on iOS 26.5 + New Arch
(`EXC_BAD_ACCESS` in `TurboModuleConvertUtils::convertNSExceptionToJSError`).
Nitro bypasses the legacy ObjC TurboModule bridge that owns that crash class.

### Call sites
- **`App.js`** — top-level `initHealthKit()` (called once on app mount) and
  `saveHealthKitWorkout(durationMinutes, extras)` (called from `VideoPlayer`
  on session end). Activity type: `HKWorkoutActivityType.pilates = 66`.
- **`src/utils/healthkit.js`** — promise-based helpers used by Activity,
  ProfileOnboarding, Profil and `profileSync.js`. Keeps the legacy export
  shape (`ensureHealthKitInit`, `readActivitySummary`, `readDayDetails`,
  `readDayWorkouts`, `readActivityHistory`, `readLatestWeightKg`,
  `readLatestHeightCm`, `writeWeightKg`, `writeHeightCm`, `readDateOfBirth`,
  `readBiologicalSex`).
- **`src/hooks/useLiveHeartRate.js`** — 4-second polling on
  `queryQuantitySamples('HKQuantityTypeIdentifierHeartRate', ...)` with a 30-s
  lookback. Picks the most recent Apple Watch sample (source-name match
  on `/apple\s*watch/i`).
- **`src/screens/HealthKitConnect.js`** — onboarding permission sheet.
  Uses `requestAuthorization({toShare, toRead})` + `authorizationStatusFor`
  on a WRITE type to probe whether the user actually granted (READ status is
  always reported as `sharingDenied` by HealthKit for privacy).

### Kill switch
`HEALTHKIT_DISABLED` is hoisted at module scope in `App.js`, `healthkit.js`
and `useLiveHeartRate.js`. Set to `false` by default. Flip to `true` if a
future iOS version causes a regression; the JS kill switch avoids needing a
native rebuild. The flag also auto-marks the onboarding HK prompt as done so
the user doesn't see the permission screen while it's disabled.

### Image fix (kept from previous mitigation)
`HealthKitConnect.js` uses `<Image>` from `expo-image` (SDWebImage) instead
of RN's `Image` to avoid the `RCTImageLoader` + `CGImageSourceCreateThumbnailAtIndex`
crash on the 882×806 Display P3 `apple-watch-hero.png`. The PNG was also
re-encoded from Display P3 → sRGB via `sips`.

### Permissions (declared in `app.json` plugin block)
- Read: HeartRate, ActiveEnergyBurned, BasalEnergyBurned, AppleExerciseTime,
  AppleStandTime, BodyMass, Height, StepCount, DistanceWalkingRunning,
  FlightsClimbed, DateOfBirth, BiologicalSex, Workout
- Write: ActiveEnergyBurned, HeartRate, BodyMass, Height, Workout
- Background delivery: enabled (`com.apple.developer.healthkit.background-delivery`)

## Notes

- The `my-app/` directory is an unrelated Expo Router scaffold (not part of the main app)
- The `docs/` directory contains a landing page (`index.html`)
- App language: code comments and variable names are primarily in French
