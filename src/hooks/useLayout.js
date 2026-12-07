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
import { useWindowDimensions, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export const REGULAR_WIDTH = 600;      // seuil « regular » horizontal
export const RAIL_WIDTH = 50;          // largeur maxi du rail d'icônes en verre
export const RAIL_MARGIN = 16;         // marge entre le bord et le rail
export const NAV_RAIL_ENABLED = true;    // voir computeLayout
export const RAIL_MIN_INSET = 36;       // largeur mini de la colonne système pour y loger le rail
export const READABLE_MAX = 720;       // largeur max d'une colonne de lecture

export function computeLayout(width, height, sideInset) {
  sideInset = sideInset || 0;
  const isRegularWidth = width >= REGULAR_WIDTH;
  const isRegularHeight = height >= REGULAR_WIDTH;
  const isLandscape = width > height;
  // Rail latéral (06.12.2026, demande Yvan d'après ses captures du Duo) : quand
  // iOS réserve une colonne sur le côté droit pour l'heure et le Wi-Fi (écran
  // externe du Duo, écran interne en paysage), la barre d'onglets devient un
  // rail fin d'icônes logé DANS cette colonne, sous l'heure. Il ne prend donc
  // aucune place au contenu. Sans colonne réservée (iPhone classique, iPad, Duo
  // déplié en portrait), la barre flottante reste en bas.
  // Historique : le 05.12 Yvan avait refusé un rail large avec libellés, à
  // gauche puis à droite. Celui-ci est différent : fin, sans texte, dans la
  // colonne système.
  // 06.12.2026 au soir, après test sur le vrai Duo : Yvan ne veut PAS du rail
  // quand le téléphone est fermé (écran externe, portrait). Là, comme sur le
  // Duo ouvert en portrait, la barre reste en bas et apparaît/disparaît au
  // défilement, et le contenu reprend toute la largeur. Le rail ne sert donc
  // qu'en paysage.
  const navRail = NAV_RAIL_ENABLED && isLandscape && sideInset >= RAIL_MIN_INSET;
  // Le contenu s'arrête avant la colonne réservée.
  const railInset = navRail ? sideInset : 0;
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
  const insets = useSafeAreaInsets();
  const side = insets.right;
  return useMemo(function() { return computeLayout(width, height, side); }, [width, height, side]);
}

// Coin haut droit réservé au système (07.12.2026, capture d'Yvan sur le vrai
// Duo). Duo DÉPLIÉ en paysage : iOS dessine l'heure, le Wi-Fi et la batterie
// dans le coin haut droit SANS le déclarer dans la marge de sécurité (inset
// droit = 0), donc tout bouton ancré en haut à droite passait dessous. Ce hook
// renvoie la largeur à laisser libre pour un élément placé en HAUT à droite :
// la marge système quand elle existe, sinon une réserve fixe sur grand écran
// iPhone en paysage. iPad et Apple TV ne sont pas concernés.
export const TOP_RIGHT_RESERVE = 92;
export function topRightReserve(width, height, insetRight) {
  if (insetRight >= RAIL_MIN_INSET) return insetRight;
  const duoLandscape = Platform.OS === 'ios' && !Platform.isPad && !Platform.isTV
    && width >= REGULAR_WIDTH && width > height;
  return duoLandscape ? TOP_RIGHT_RESERVE : (insetRight || 0);
}
export function useTopRightReserve() {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  return topRightReserve(width, height, insets.right);
}
