// useLayout — mise en page « vivante » (05.12.2026, chantier iPhone Duo).
//
// Pourquoi : l'app lisait la taille d'écran UNE fois au chargement
// (Dimensions.get('window') au niveau module, ~34 endroits). Sur l'iPhone Duo,
// l'app n'est pas relancée quand on déplie ou replie : la fenêtre change de
// taille en direct (écran externe ~compact, écran interne 7,6" = classes de
// taille « regular » dans les deux sens). Pareil pour Split View en iOS 27 et
// pour l'iPad. Ce hook se met à jour à chaque changement de fenêtre.
//
// Règle Apple (HIG « Designing for iPhone Duo ») : décider de la mise en page
// selon l'espace disponible (classes de taille), jamais selon l'orientation ou
// le modèle d'appareil. RN n'expose pas les size classes : on les approche par
// la largeur en points (seuil 600 pt, l'écran interne du Duo fait ~626 pt de
// large en portrait et l'iPhone le plus large ~440 pt).
//
// Barres : Apple place les barres sur le CÔTÉ quand la fenêtre est plus large
// que haute (Duo ouvert en paysage, iPad paysage) et garde la barre du bas en
// portrait. On suit la même logique : `navRail`.

import { useMemo } from 'react';
import { useWindowDimensions } from 'react-native';

export const REGULAR_WIDTH = 600;      // seuil « regular » horizontal
export const RAIL_WIDTH = 84;          // largeur du rail de navigation en verre
export const RAIL_MARGIN = 16;         // marge entre le bord et le rail
export const NAV_RAIL_ENABLED = false;   // voir computeLayout
export const READABLE_MAX = 720;       // largeur max d'une colonne de lecture

export function computeLayout(width, height) {
  const isRegularWidth = width >= REGULAR_WIDTH;
  const isRegularHeight = height >= REGULAR_WIDTH;
  const isLandscape = width > height;
  // Rail latéral : assez de place ET fenêtre plus large que haute.
  // Décision Yvan (05.12.2026) : PAS de rail latéral. Il a testé le rail à
  // gauche puis à droite sur le Duo et préfère la barre flottante en bas, qui
  // apparaît et disparaît au défilement, dans toutes les positions. Le code du
  // rail reste dans CustomTabBar (App.js) : remettre NAV_RAIL_ENABLED à true
  // pour le réactiver.
  const navRail = NAV_RAIL_ENABLED && isRegularWidth && isLandscape;
  // Place prise par le rail, affiché à DROITE (contenu à réduire d'autant).
  const railInset = navRail ? RAIL_MARGIN + RAIL_WIDTH + 12 : 0;
  const contentWidth = width - railInset;
  // Colonnes : 2 dès que la zone de contenu dépasse ~ 2 cartes confortables.
  const columns = contentWidth >= 1000 ? 3 : contentWidth >= REGULAR_WIDTH ? 2 : 1;
  return {
    width,
    height,
    isRegularWidth,
    isRegularHeight,
    isLandscape,
    navRail,
    railInset,
    contentWidth,
    columns,
    // Largeur à donner à un bloc de texte pour qu'il reste lisible.
    readableWidth: Math.min(contentWidth, READABLE_MAX),
    // Facteur d'échelle historique (référence iPhone 390 pt), plafonné pour
    // que rien ne devienne énorme sur l'écran interne.
    scale: Math.min(contentWidth / 390, 1.25),
  };
}

export default function useLayout() {
  const { width, height } = useWindowDimensions();
  return useMemo(function() { return computeLayout(width, height); }, [width, height]);
}
