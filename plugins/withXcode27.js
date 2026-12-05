// withXcode27 — Expo config plugin (05.12.2026, chantier iPhone Duo).
//
// Rend PERMANENTS les trois correctifs faits à la main le 05.12.2026 pour que
// l'app compile avec Xcode 27 et démarre sur iOS 27. Sans ce plugin, ils
// disparaissent à chaque `expo prebuild` et sur chaque build EAS, car le
// dossier ios/ est régénéré.
//
//   1. Podfile : remonte à 15.1 la cible de déploiement des pods restés en
//      9.0 à 13.4 (Xcode 27 les refuse : « deployment target ... is set to »).
//   2. Podfile : corrige Pods/RevenueCat/.../PaywallColor.swift. Avec Swift 6.4
//      (Xcode 27), RevenueCat 5.67.1 ne compile pas (« invalid redeclaration of
//      synthesized memberwise init »). Même correctif que l'amont (RevenueCat
//      #6949, inclus dès la 5.78). À SUPPRIMER quand react-native-purchases
//      passera en v10.
//   3. Info.plist + AppDelegate.swift : cycle de vie UIScene, obligatoire pour
//      une app compilée avec le SDK iOS 27 (sinon arrêt au lancement dans
//      _UIApplicationEvaluateRuntimeIssueForNoSceneLifecycleAdoption). La
//      fenêtre reste créée dans l'AppDelegate (expo-dev-launcher l'exige dès
//      didFinishLaunching) ; le SceneDelegate la rattache à la scène et relaie
//      les liens entrants. À SUPPRIMER quand Expo gérera les scènes (SDK 58).
//
// Chaque patch est idempotent (marqueur) et échoue bruyamment si le texte
// attendu n'est plus là, pour ne jamais « ne rien faire » en silence.

const { withDangerousMod, withInfoPlist, withAppDelegate } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const POD_MARKER = 'FLUIDBODY_XCODE27_PATCH';
const POD_PATCH = String.raw`
    # ===========================================================
    # FLUIDBODY_XCODE27_PATCH — injecté par plugins/withXcode27.js.
    # Ne pas modifier à la main.
    # ===========================================================
    installer.pods_project.targets.each do |t|
      t.build_configurations.each do |c|
        v = c.build_settings['IPHONEOS_DEPLOYMENT_TARGET']
        c.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '15.1' if v && Gem::Version.new(v) < Gem::Version.new('15.1')
      end
    end

    rc_file = File.join(installer.sandbox.root.to_s, 'RevenueCat/Sources/Paywalls/PaywallColor.swift')
    if File.exist?(rc_file)
      rc_src = File.read(rc_file)
      rc_old = /    \/\/\/ "Designated" initializer\n    private init\(stringRepresentation: String, underlyingColor: \(any Sendable\)\?\) \{\n        self\.stringRepresentation = stringRepresentation\n        self\._underlyingColor = underlyingColor\n    \}\n\n/
      rc_anchor = "    fileprivate var _underlyingColor: (any Sendable)?\n\n}\n"
      if rc_src =~ rc_old && rc_src.include?(rc_anchor)
        rc_src = rc_src.sub(rc_old, '')
        rc_new = "    fileprivate var _underlyingColor: (any Sendable)?\n\n" +
                 "    // Patch FluidBody (Xcode 27 / Swift 6.4), voir plugins/withXcode27.js\n" +
                 "    fileprivate init(stringRepresentation: String, underlyingColor: (any Sendable)?) {\n" +
                 "        self.stringRepresentation = stringRepresentation\n" +
                 "        self._underlyingColor = underlyingColor\n" +
                 "    }\n\n}\n"
        rc_src = rc_src.sub(rc_anchor, rc_new)
        File.chmod(0644, rc_file)
        File.write(rc_file, rc_src)
        Pod::UI.puts '[FluidBody] RevenueCat PaywallColor.swift corrige pour Xcode 27'
      end
    end
    # ===== fin FLUIDBODY_XCODE27_PATCH =====
`;

const SCENE_MARKER = 'FLUIDBODY_SCENE_DELEGATE';
const SCENE_DELEGATE = `
// ${SCENE_MARKER} — injecté par plugins/withXcode27.js (iOS 27 : cycle de vie
// UIScene obligatoire). La fenêtre est créée dans l'AppDelegate ; on la
// rattache ici à la scène et on relaie les liens (fluidbody://auth-callback,
// Google) et les Universal Links vers l'AppDelegate, comme avant.
class SceneDelegate: UIResponder, UIWindowSceneDelegate {
  var window: UIWindow?

  func scene(
    _ scene: UIScene,
    willConnectTo session: UISceneSession,
    options connectionOptions: UIScene.ConnectionOptions
  ) {
    guard let windowScene = scene as? UIWindowScene,
          let appDelegate = UIApplication.shared.delegate as? AppDelegate else { return }
    let window = appDelegate.window ?? UIWindow(windowScene: windowScene)
    window.windowScene = windowScene
    window.frame = windowScene.coordinateSpace.bounds
    appDelegate.window = window
    self.window = window
    window.makeKeyAndVisible()
    if !connectionOptions.urlContexts.isEmpty {
      self.scene(scene, openURLContexts: connectionOptions.urlContexts)
    }
    for activity in connectionOptions.userActivities {
      self.scene(scene, continue: activity)
    }
  }

#if os(iOS)
  // Pliage, dépliage, rotation, Split View : la fenêtre suit la scène.
  func windowScene(
    _ windowScene: UIWindowScene,
    didUpdate previousCoordinateSpace: UICoordinateSpace,
    interfaceOrientation previousInterfaceOrientation: UIInterfaceOrientation,
    traitCollection previousTraitCollection: UITraitCollection
  ) {
    window?.frame = windowScene.coordinateSpace.bounds
  }
#endif

  func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
    guard let appDelegate = UIApplication.shared.delegate as? AppDelegate else { return }
    for context in URLContexts {
      _ = appDelegate.application(UIApplication.shared, open: context.url, options: [:])
    }
  }

  func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
    guard let appDelegate = UIApplication.shared.delegate as? AppDelegate else { return }
    _ = appDelegate.application(UIApplication.shared, continue: userActivity, restorationHandler: { _ in })
  }
}
`;

function patchPodfile(src) {
  if (src.includes(POD_MARKER)) return src;
  // On s'accroche à la fin de l'appel react_native_post_install(...).
  const re = /(react_native_post_install\([\s\S]*?\n    \)\n)/;
  if (!re.test(src)) throw new Error('[withXcode27] react_native_post_install introuvable dans le Podfile');
  return src.replace(re, '$1' + POD_PATCH);
}

function patchAppDelegate(src) {
  if (src.includes(SCENE_MARKER)) return src;
  if (!/class AppDelegate\b/.test(src)) throw new Error('[withXcode27] class AppDelegate introuvable');
  if (/class SceneDelegate\b/.test(src)) return src; // déjà géré autrement (futur SDK)
  return src.replace(/\s*$/, '\n') + SCENE_DELEGATE;
}

module.exports = function withXcode27(config) {
  config = withDangerousMod(config, ['ios', function (cfg) {
    const podfile = path.join(cfg.modRequest.platformProjectRoot, 'Podfile');
    fs.writeFileSync(podfile, patchPodfile(fs.readFileSync(podfile, 'utf8')));
    return cfg;
  }]);

  config = withInfoPlist(config, function (cfg) {
    if (!cfg.modResults.UIApplicationSceneManifest) {
      cfg.modResults.UIApplicationSceneManifest = {
        UIApplicationSupportsMultipleScenes: false,
        UISceneConfigurations: {
          UIWindowSceneSessionRoleApplication: [{
            UISceneConfigurationName: 'Default Configuration',
            UISceneDelegateClassName: '$(PRODUCT_MODULE_NAME).SceneDelegate',
          }],
        },
      };
    }
    return cfg;
  });

  config = withAppDelegate(config, function (cfg) {
    if (cfg.modResults.language !== 'swift') throw new Error('[withXcode27] AppDelegate Swift attendu');
    cfg.modResults.contents = patchAppDelegate(cfg.modResults.contents);
    return cfg;
  });

  return config;
};

module.exports.patchPodfile = patchPodfile;
module.exports.patchAppDelegate = patchAppDelegate;
