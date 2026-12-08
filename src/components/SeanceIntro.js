// SeanceIntro (08.12.2026) : fiche de la séance affichée AVANT la lecture,
// d'après la fiche d'un exercice dans Apple Fitness+ (captures d'Yvan).
// À gauche : image avec bouton vert de lecture, titre, pilier, durée, matériel,
// bouton « C'est parti ! », description. À droite (écran large : Duo ouvert,
// iPad, paysage) : la liste des exercices. Sur iPhone, tout en une colonne.
// Affichée par VideoPlayer tant que `userStarted` est faux : elle sert donc
// toutes les entrées vers le lecteur (Explorer, Pour toi, Reprendre…).
import { View, Text, Pressable, ScrollView, TouchableOpacity, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { GlassView } from './ui';
import { Icon } from './Icons';
import SFIcon from './SFIcon';
import Svg, { Path } from 'react-native-svg';
import { getSeanceMateriel } from '../constants/data';
import { getSeanceDetails } from '../constants/seanceDetails';
import { getSeanceVisual } from '../utils/seanceThumbnail';
import { hapticLight } from '../utils';

const LIME = '#B6F94A';

function PlayGlyph({ size, color }) {
  return (
    <SFIcon name="play.fill" size={size} color={color} weight="bold" fallback={
      <Svg width={size} height={size} viewBox="0 0 40 40"><Path d="M12 8 L12 32 L34 20 Z" fill={color} /></Svg>
    } />
  );
}

export default function SeanceIntro({ titre, duree, etape, pilier, seanceIndex, lang, isInfo, onStart, onClose, insets, topRightReserve }) {
  const { width, height } = useWindowDimensions();
  const en = lang === 'en';
  const hasIdx = pilier && pilier.key && typeof seanceIndex === 'number';
  const details = hasIdx && !isInfo ? getSeanceDetails(pilier.key, seanceIndex, lang) : null;
  const materiel = hasIdx && !isInfo ? (getSeanceMateriel(pilier.key, seanceIndex, lang) || []) : [];
  let visual = null;
  try { visual = hasIdx ? getSeanceVisual(pilier.key, seanceIndex) : null; } catch (e) { visual = null; }
  const exercices = details && details.exercices ? details.exercices : [];
  const wide = width >= 700 && exercices.length > 0;
  const ins = insets || { top: 0, bottom: 0, left: 0, right: 0 };
  const padL = 24 + ins.left;
  const padR = 24 + ins.right + (topRightReserve || 0);
  const colMax = wide ? undefined : Math.min(560, width - padL - padR);
  const start = function() { hapticLight(); if (onStart) onStart(); };
  const meta = [duree, !isInfo && etape ? etape : null].filter(Boolean).join(' · ');

  const left = (
    <View style={wide ? { flex: 1 } : { width: colMax, alignSelf: 'center' }}>
      <Pressable onPress={start} accessibilityRole="button" accessibilityLabel={en ? 'Start the session' : 'Lancer la séance'}>
        <View style={{ aspectRatio: 16 / 9, borderRadius: 22, overflow: 'hidden', backgroundColor: '#15181c', alignItems: 'center', justifyContent: 'center' }}>
          {visual ? <Image source={visual} contentFit="cover" cachePolicy="memory-disk" transition={200} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} /> : null}
          <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.22)' }} />
          <GlassView intensity={40} tint="light" forceDark borderRadius={38} contentStyle={{ width: 76, height: 76, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(150,210,40,0.62)' }}>
            <View style={{ marginLeft: 4 }}><PlayGlyph size={32} color="#DBFF8A" /></View>
          </GlassView>
        </View>
      </Pressable>
      <Text maxFontSizeMultiplier={1.3} style={{ fontSize: 30, lineHeight: 35, fontWeight: '700', color: '#ffffff', letterSpacing: -0.6, marginTop: 20 }}>{titre}</Text>
      {pilier && pilier.label ? <Text style={{ fontSize: 18, fontWeight: '700', color: LIME, marginTop: 6 }}>{pilier.label}</Text> : null}
      {meta ? <Text style={{ fontSize: 15, color: '#ffffff', marginTop: 4 }}>{meta}</Text> : null}
      {materiel.length > 0 ? <Text style={{ fontSize: 15, color: '#ffffff', marginTop: 2 }}>{materiel.join(' · ')}</Text> : null}
      <Pressable onPress={start} accessibilityRole="button" style={function(st) { return { marginTop: 22, height: 58, borderRadius: 29, backgroundColor: LIME, alignItems: 'center', justifyContent: 'center', opacity: st.pressed ? 0.85 : 1 }; }}>
        <Text style={{ fontSize: 19, fontWeight: '700', color: '#0b1400' }}>{en ? "Let's go!" : "C'est parti !"}</Text>
      </Pressable>
      {details && details.desc ? <Text style={{ fontSize: 16, lineHeight: 23, color: 'rgba(255,255,255,0.62)', marginTop: 20 }}>{details.desc}</Text> : null}
    </View>
  );

  const right = exercices.length > 0 ? (
    <View style={wide ? { flex: 1 } : { width: colMax, alignSelf: 'center', marginTop: 30 }}>
      <Text style={{ fontSize: 24, fontWeight: '700', color: '#ffffff', letterSpacing: -0.3, marginBottom: 8 }}>{en ? 'In this session' : 'Au programme'}</Text>
      {exercices.map(function(ex, i) {
        return (
          <View key={i} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 14, borderBottomWidth: i < exercices.length - 1 ? 0.5 : 0, borderBottomColor: 'rgba(255,255,255,0.16)' }}>
            <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(182,249,74,0.14)', alignItems: 'center', justifyContent: 'center', marginRight: 14 }}>
              <Text style={{ fontSize: 15, fontWeight: '700', color: LIME, fontVariant: ['tabular-nums'] }}>{i + 1}</Text>
            </View>
            <Text style={{ flex: 1, fontSize: 17, lineHeight: 23, color: '#ffffff' }}>{ex}</Text>
          </View>
        );
      })}
    </View>
  ) : null;

  return (
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 320, backgroundColor: '#000000' }}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: Math.max(ins.top, 20) + 74, paddingBottom: Math.max(ins.bottom, 20) + 24, paddingLeft: padL, paddingRight: padR, minHeight: height, justifyContent: wide || height > 760 ? 'center' : 'flex-start' }}
      >
        {wide ? (
          <View style={{ flexDirection: 'row', gap: 48, alignItems: 'flex-start', maxWidth: 1100, width: '100%', alignSelf: 'center' }}>{left}{right}</View>
        ) : (
          <>{left}{right}</>
        )}
      </ScrollView>
      <View style={{ position: 'absolute', top: Math.max(ins.top, 20) + 14, left: 16 + ins.left }}>
        <TouchableOpacity onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel={en ? 'Close' : 'Fermer'}>
          <GlassView intensity={45} tint="dark" forceDark borderRadius={22} contentStyle={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.10)' }}>
            <SFIcon name="xmark" size={18} weight="semibold" fallback={<Icon name="close" size={18} color="#FFFFFF" strokeWidth={2} />} />
          </GlassView>
        </TouchableOpacity>
      </View>
    </View>
  );
}
