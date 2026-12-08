// SFIcon (08.12.2026) : vraies icônes Apple (SF Symbols) via expo-symbols.
// Le module natif n'existe que dans les builds faits après son ajout : sur un
// build plus ancien (mise à jour OTA), sur Android et dans Expo Go, on rend le
// `fallback` (nos dessins SVG d'avant). Aucun plantage possible : le module
// est d'abord cherché avec requireOptionalNativeModule.
import { Platform } from 'react-native';

let SymbolView = null;
try {
  if (Platform.OS === 'ios') {
    const expo = require('expo');
    if (expo && expo.requireOptionalNativeModule && expo.requireOptionalNativeModule('SymbolModule')) {
      SymbolView = require('expo-symbols').SymbolView;
    }
  }
} catch (e) { SymbolView = null; }

export const HAS_SF = !!SymbolView;

export default function SFIcon({ name, size = 22, color = '#FFFFFF', weight = 'semibold', fallback = null, style }) {
  if (!SymbolView) return fallback;
  return (
    <SymbolView name={name} size={size} tintColor={color} weight={weight} resizeMode="scaleAspectFit" style={style} fallback={fallback} />
  );
}
