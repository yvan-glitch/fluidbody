// Patch postinstall : interblocage dans expo-screen-orientation 9.0.x (iOS).
//
// Constaté le 07.12.2026 sur l'iPhone Duo (build 149, rapport de plantage
// 0x8BADF00D, app figée puis tuée par le système) :
//   - fil principal : rotation ou pliage en cours -> viewDidTransition ->
//     ScreenOrientationRegistry.screenOrientationDidChange ->
//     queue.sync(flags: .barrier), qui attend la fin des blocs en cours ;
//   - file « expo.screenorientationregistry » : le bloc de notification du
//     changement PRÉCÉDENT appelle controller.screenOrientationDidChange, qui
//     lit currentOrientationMask via EXUtilities.performSynchronously, donc
//     attend le fil principal.
// Chacun attend l'autre. Deux changements d'orientation rapprochés suffisent,
// ce qui arrive sans cesse sur un pliable (plier, déplier, tourner).
//
// Correctif : les contrôleurs sont prévenus sur le fil principal de façon
// asynchrone. Le bloc de la file ne dépend plus du fil principal, il se
// termine tout de suite et la barrière passe.
//
// Idempotent, non bloquant si la lib change de forme (on loggue). À retirer
// quand une version corrigée d'expo-screen-orientation est installée.
const fs = require('fs');
const path = require('path');

const TAG = '[patch-screen-orientation-deadlock]';
const file = path.join(
  __dirname, '..', 'node_modules', 'expo-screen-orientation', 'ios', 'ScreenOrientationRegistry.swift'
);

try {
  let src = fs.readFileSync(file, 'utf8');
  if (src.includes('FluidBody patch: no deadlock')) {
    console.log(TAG + ' déjà patché, rien à faire.');
    process.exit(0);
  }
  const before = [
    '    queue.async {',
    '      // Read without the barrier:',
    '      for controller in self.orientationControllers {',
    '        controller.screenOrientationDidChange(newScreenOrientation)',
    '      }',
    '    }',
  ].join('\n');
  const after = [
    '    queue.async {',
    '      // Read without the barrier (FluidBody patch: no deadlock with the main thread):',
    '      let controllers = self.orientationControllers',
    '      DispatchQueue.main.async {',
    '        for controller in controllers {',
    '          controller.screenOrientationDidChange(newScreenOrientation)',
    '        }',
    '      }',
    '    }',
  ].join('\n');
  if (!src.includes(before)) {
    console.warn(TAG + ' bloc introuvable : lib modifiée upstream ? Patch ignoré, à revérifier.');
    process.exit(0);
  }
  fs.writeFileSync(file, src.replace(before, after));
  console.log(TAG + ' ScreenOrientationRegistry.swift patché.');
} catch (e) {
  console.warn(TAG + ' échec (non bloquant) : ' + e.message);
}
