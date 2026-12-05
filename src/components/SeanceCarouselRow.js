// SeanceCarouselRow — rangée horizontale de petites cards séance pour
// iPhone (Pour vous "Mes favoris" et "Cette semaine"). Cards 16:9 ~180×101,
// image full-bleed + gradient bas + titre/sous-titre + badge top-left.
//
// `items` : array de { key, title, subtitle, image, badge: { label, tone } | null,
//                      onPress, pilier, idx }.
// Sur tap → `onPress` de l'item (le caller pré-bind le handler).
//
// iPhone-only — TV utilise HorizontalCarousel + TVCard16x9.

import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';

import SessionBadge from './tv/SessionBadge';

// Refonte « épurée » (05.12.2026) : cartes plus grandes, sans contour,
// titre et sous-titre SOUS l'image (plus lisible, image dégagée).
const CARD_W = 232;
const CARD_H = Math.round((CARD_W * 9) / 16); // 131 px
const TEXT_H = 46;

const TEXT_SHADOW = { textShadowColor: 'rgba(0,0,0,0.5)', textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } };

// `renderItemAction(item)` (optionnel) : overlay rendu en top-right de
// chaque card. Utilisé p.ex. par la section "Hors-ligne" pour afficher
// un DownloadButton (état "done") permettant la suppression rapide.
export default function SeanceCarouselRow({ title, headerRight, items, onItemPress, renderItemAction }) {
  if (!items || items.length === 0) return null;
  return (
    <View style={{ marginTop: 26 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4, marginBottom: 12 }}>
        <Text style={{ fontSize: 22, fontWeight: '700', color: '#ffffff', letterSpacing: -0.4 }}>
          {title}
        </Text>
        {headerRight || null}
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 4, paddingVertical: 4, gap: 14 }}
      >
        {items.map(function (it) {
          return (
            <View key={it.key} style={{ width: CARD_W, height: CARD_H + TEXT_H }}>
              <TouchableOpacity
                activeOpacity={0.88}
                onPress={function () { if (onItemPress) onItemPress(it); }}
                style={{ width: CARD_W, height: CARD_H + TEXT_H }}
              >
                <View style={{ width: CARD_W, height: CARD_H, borderRadius: 18, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.06)' }}>
                {it.image ? (
                  <Image source={it.image} contentFit="cover" transition={200} cachePolicy="memory-disk" style={StyleSheet.absoluteFill} />
                ) : null}
                {it.badge && it.badge.label ? (
                  <View style={{ position: 'absolute', top: 7, left: 7 }}>
                    <SessionBadge label={it.badge.label} tone={it.badge.tone} />
                  </View>
                ) : null}
                </View>
                <View style={{ paddingHorizontal: 2, paddingTop: 8 }}>
                  <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: '600', color: '#ffffff', letterSpacing: -0.2 }}>{it.title}</Text>
                  {it.subtitle ? (
                    <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: '500', color: 'rgba(255,255,255,0.6)', marginTop: 2 }}>{it.subtitle}</Text>
                  ) : null}
                </View>
              </TouchableOpacity>
              {/* Overlay action top-right (hors TouchableOpacity carte pour
                  ne pas déclencher onPress sur tap de l'action). */}
              {renderItemAction ? (
                <View style={{ position: 'absolute', top: 6, right: 6, zIndex: 4 }}>
                  {renderItemAction(it)}
                </View>
              ) : null}
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}
