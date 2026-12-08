import { useEffect, useRef, useState } from 'react';
import { useTopRightReserve } from '../hooks/useLayout';
import { View, Text, TouchableOpacity, Pressable, Animated, Dimensions, StyleSheet, AppState, Alert, Platform, PanResponder, Easing } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Video, ResizeMode, Audio } from 'expo-av';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
// expo-screen-orientation: native module manquant sur tvOS, lazy require avec fallback
let ScreenOrientation = null;
try { ScreenOrientation = require('expo-screen-orientation'); } catch(e) {}
import AsyncStorage from '@react-native-async-storage/async-storage';
import Svg, { Path, Circle, Rect } from 'react-native-svg';
import { T, getSeanceMateriel } from '../constants/data';
import { getSeanceDetails } from '../constants/seanceDetails';
import { VideoPlaceholderMeduse } from './Meduse';
import Skeleton from './Skeleton';
import LiquidGlassCapsule from './LiquidGlassCapsule';
import { Icon } from './Icons';
import SFIcon, { HAS_SF } from './SFIcon';
import SeanceIntro from './SeanceIntro';
// (HeartRatePill remplacée le 25/07 par la ligne BPM du HUD façon Watch —
// composant conservé dans src/components/ si besoin ailleurs.)

// Cœur rouge qui bat au rythme réel du BPM (repris de HeartRatePill).
// Grisé et immobile quand le signal est absent ou stale.
function PulsingHeart({ bpm, isLive, size = 19 }) {
  const pulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!bpm || !isLive) { pulse.setValue(1); return undefined; }
    const cycleMs = Math.max(280, Math.min(1500, Math.round(60000 / bpm)));
    const upMs = Math.max(100, Math.round(cycleMs * 0.35));
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.15, duration: upMs, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1.0, duration: cycleMs - upMs, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => { try { loop.stop(); } catch (e) {} };
  }, [bpm, isLive, pulse]);
  return (
    <Animated.View style={{ transform: [{ scale: pulse }] }}>
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path
          d="M12 21s-7-4.6-9.4-9.1C.8 8.5 2.7 5 6 5c2 0 3.4 1 4 2.4C10.6 6 12 5 14 5c3.3 0 5.2 3.5 3.4 6.9C19 16.4 12 21 12 21Z"
          fill={bpm != null && isLive ? '#FF3B4F' : 'rgba(255,80,90,0.45)'}
        />
      </Svg>
    </Animated.View>
  );
}
import { GlassView, GlassButton, GLASS_RADII, GLASS_EASING, GLASS_DURATIONS } from './ui';
import { getSignedVideoUrl, buildSessionId } from '../utils/videoUrl';
import { hasVideo as hasCatalogVideo, getVideoStartSec } from '../utils/catalogVisibility';
import { breadcrumb } from '../utils/breadcrumb';
import { hapticLight } from '../utils';
import { saveVideoDurationMin } from '../utils/videoDurations';
import useLiveHeartRate from '../hooks/useLiveHeartRate';
import useWatchLiveData from '../hooks/useWatchLiveData';
import { recordSessionHour, cancelPauseActiveNotifications } from '../utils/notifications';
import { IS_TV, tvFocusProps } from '../utils/platformTV';
import { isDownloaded, getLocalVideoUri } from './DownloadManager';
import { getCachedPref } from '../utils/userPreferences';
import { writeWorkoutEffortScore } from '../utils/healthkit';
import PreSeanceModal from './PreSeanceModal';
import WatchConnectSheet from './WatchConnectSheet';
import { isPreSeanceAccepted, isPreSeanceAcceptedSync, acceptPreSeance } from '../utils/preSeance';

// ── Small utilities (local copies to avoid circular deps) ──
// Haptics are fired by GlassButton (FAIT) via `haptic="success"`, so
// VideoPlayer no longer needs its own expo-haptics safe-require.

function devWarn(...args) {
  if (__DEV__) console.warn('[FluidBody]', ...args);
}

/** Truthy flag at `seance[3]` indicates a protected Bunny video is available
 *  for this session. The actual URL is signed on demand via the edge function. */
function hasProtectedVideo(flag) {
  return !!flag;
}

const RATE_OPTIONS = [0.75, 1.0, 1.25, 1.5];

// Garde-fou juridique pré-séance : depuis la Phase 1 (07.10.2026), affiché
// UNE seule fois puis mémorisé (local + Supabase), cf. src/utils/preSeance.js.

// HUD : mode du minuteur (« elapsed » par défaut, « remaining » au tap) et
// pastille « Connecter ta montre » masquée définitivement. Caches module pour
// éviter un flash au montage ; la vérité est dans AsyncStorage.
const TIMER_MODE_KEY = 'fluid_timer_mode';
const WATCH_PILL_DISMISSED_KEY = 'fluid_watch_pill_dismissed';
let _timerModeCache = null;
let _watchPillDismissedCache = false;
// Délai avant d'afficher la pastille montre : laisse le temps à un premier
// échantillon de fréquence cardiaque d'arriver (pas de clignotement).
const WATCH_PILL_GRACE_MS = 8000;

function formatClock(totalSec) {
  const sec = Math.max(0, Math.floor(totalSec || 0));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s2 = sec % 60;
  if (h > 0) return h + ':' + String(m).padStart(2, '0') + ':' + String(s2).padStart(2, '0');
  return String(m).padStart(2, '0') + ':' + String(s2).padStart(2, '0');
}

// ── Étape colors (also kept in App.js for PilierPanel) ──

// ── Video resume persistence ──

export const VIDEO_RESUME_PREFIX = 'fluid_video_resume_v1_';

function videoResumeStorageKey(pilierKey, seanceIndex) {
  return `${VIDEO_RESUME_PREFIX}${pilierKey}_${seanceIndex}`;
}

// Strip query string so signed URLs (which rotate every TTL) don't invalidate
// the resume cache. The path identifies the asset; the token does not.
function normalizeUriForResume(uri) {
  if (!uri) return '';
  const q = uri.indexOf('?');
  const base = q >= 0 ? uri.slice(0, q) : uri;
  // Flux HLS : le jeton est dans le chemin (/bcdn_token=…/guid/playlist.m3u8).
  return base.replace(/\/bcdn_token=[^/]+/, '');
}

async function saveVideoResume(pilierKey, seanceIndex, uri, positionMillis, durationMillis) {
  if (!uri || !durationMillis || positionMillis == null) return;
  if (positionMillis < 2500) return;
  if (durationMillis - positionMillis < 5000) return;
  try {
    await AsyncStorage.setItem(
      videoResumeStorageKey(pilierKey, seanceIndex),
      JSON.stringify({ uri: normalizeUriForResume(uri), positionMillis, durationMillis, t: Date.now() }),
    );
  } catch (e) {}
}

async function clearVideoResume(pilierKey, seanceIndex) {
  try {
    await AsyncStorage.removeItem(videoResumeStorageKey(pilierKey, seanceIndex));
  } catch (e) {}
}

async function loadVideoResume(pilierKey, seanceIndex, currentUri, currentDurationMillis) {
  try {
    const raw = await AsyncStorage.getItem(videoResumeStorageKey(pilierKey, seanceIndex));
    if (!raw) return null;
    const o = JSON.parse(raw);
    if (o.uri !== normalizeUriForResume(currentUri)) return null;
    const d0 = o.durationMillis || 0;
    const d1 = currentDurationMillis || 0;
    if (d0 > 0 && d1 > 0 && Math.abs(d0 - d1) / Math.max(d0, d1) > 0.18) return null;
    if (o.positionMillis < 2000) return null;
    if ((o.durationMillis || 0) - o.positionMillis < 4000) return null;
    return o.positionMillis;
  } catch (e) {
    return null;
  }
}

// ── Subtitles (VTT) ──

const SUBTITLE_LANGS = [
  { code: 'fr', label: 'Français' }, { code: 'en', label: 'English' },
];

function parseVtt(text) {
  if (!text) return [];
  const cues = [];
  const blocks = text.replace(/\r\n/g, '\n').split('\n\n');
  blocks.forEach(function(block) {
    const lines = block.trim().split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].indexOf('-->') !== -1) {
        const times = lines[i].split('-->');
        const start = vttTimeToMs(times[0].trim());
        const end = vttTimeToMs(times[1].trim());
        const txt = lines.slice(i + 1).join('\n').replace(/<[^>]+>/g, '').trim();
        if (txt && !isNaN(start) && !isNaN(end)) cues.push({ start: start, end: end, text: txt });
        break;
      }
    }
  });
  return cues;
}

function vttTimeToMs(t) {
  const parts = t.split(':');
  if (parts.length === 3) return (parseInt(parts[0]) * 3600 + parseInt(parts[1]) * 60 + parseFloat(parts[2])) * 1000;
  if (parts.length === 2) return (parseInt(parts[0]) * 60 + parseFloat(parts[1])) * 1000;
  return parseFloat(t) * 1000;
}

function getCurrentCue(cues, posMs) {
  if (!cues || !cues.length) return null;
  for (let i = 0; i < cues.length; i++) {
    if (posMs >= cues[i].start && posMs <= cues[i].end) return cues[i].text;
  }
  return null;
}

// ── Video icon sub-components ──

/** Saut ±10 s — verre + doubles chevrons + « 10 » (sans arc ni allure +10 / −10). */


function VideoSkip10Icon({ reverse, onPress, bumpTimer }) {
  const a11y = reverse ? 'Revenir de 10 secondes' : 'Avancer de 10 secondes';
  // Apple TV : skip buttons need to be readable from 2-3m, scale them up
  // by ~70 % and bump label/stroke proportionally.
  const SIZE = IS_TV ? 90 : 52;
  const STROKE = IS_TV ? 1.2 : 1.5; // SVG is in a 24-unit viewBox, smaller stroke reads cleaner at scale
  const LABEL = IS_TV ? 20 : 12;
  return (
    <Pressable
      accessibilityLabel={a11y}
      accessibilityRole="button"
      onPress={async () => { bumpTimer(); await onPress?.(); }}
      hitSlop={14}
      {...tvFocusProps(false)}
      style={{ width: SIZE + 12, height: SIZE + 12, alignItems: 'center', justifyContent: 'center' }}
    >
      <GlassView
        intensity={IS_TV ? 60 : 45}
        tint="dark"

        forceDark
        borderRadius={SIZE / 2}
        contentStyle={{
          width: SIZE,
          height: SIZE,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {HAS_SF ? (
          <SFIcon name={reverse ? 'gobackward.10' : 'goforward.10'} size={IS_TV ? 48 : 28} weight="medium" />
        ) : (
        <>
        <Svg width={SIZE} height={SIZE} viewBox="0 0 24 24" fill="none" style={{ position: 'absolute' }}>
          {reverse ? (
            <>
              <Path d="M12 5 A7 7 0 1 0 19 12" stroke="#fff" strokeWidth={STROKE} strokeLinecap="round" fill="none" />
              <Path d="M14.5 3 L12 5 L14.5 7.5" stroke="#fff" strokeWidth={STROKE} strokeLinecap="round" strokeLinejoin="round" fill="none" />
            </>
          ) : (
            <>
              <Path d="M12 5 A7 7 0 1 1 5 12" stroke="#fff" strokeWidth={STROKE} strokeLinecap="round" fill="none" />
              <Path d="M9.5 3 L12 5 L9.5 7.5" stroke="#fff" strokeWidth={STROKE} strokeLinecap="round" strokeLinejoin="round" fill="none" />
            </>
          )}
        </Svg>
        <Text style={{ fontSize: LABEL, fontWeight: '800', color: '#fff', letterSpacing: -0.3, marginTop: IS_TV ? 4 : 1 }}>10</Text>
        </>
        )}
      </GlassView>
    </Pressable>
  );
}

/** Icônes lecture / pause vectorielles (style apps vidéo récentes). */
function VideoPlayPauseIcon({ playing, size = 36, color }) {
  const c = color || '#fff';
  if (HAS_SF) return <SFIcon name={playing ? 'pause.fill' : 'play.fill'} size={size} color={c} weight="bold" />;
  if (playing) {
    return (
      <Svg width={size} height={size} viewBox="0 0 40 40" accessibilityLabel="Pause">
        <Rect x="9" y="8" width="9" height="24" rx="2.5" fill={c} />
        <Rect x="22" y="8" width="9" height="24" rx="2.5" fill={c} />
      </Svg>
    );
  }
  return (
    <View style={{ marginLeft: 4 }}>
      <Svg width={size} height={size} viewBox="0 0 40 40" accessibilityLabel="Lecture">
        <Path d="M12 8 L12 32 L34 20 L12 8 Z" fill={c} />
      </Svg>
    </View>
  );
}

// ── Main VideoPlayer component ──

// `isInfo` (14.11.2026) : vidéo d'information hors catalogue (ex. « Le
// matériel »). Ce n'est pas une séance : ni fréquence cardiaque, ni
// entraînement Santé, ni minutes d'exercice, ni évaluation d'effort.
// Lecture adaptative HLS (jusqu'au 1080p). Interrupteur : false = MP4 720p partout.
const HLS_ENABLED = true;

export default function VideoPlayer({ seance, pilier, onClose, onComplete, lang, seanceIndex, isDemo, onDemoLimit, saveHealthKitWorkout, userBirthDate, showHeartRate, isInfo, endAtSec }) {
  // iPhone Duo (06.12.2026) : sur l'écran externe et en paysage, iOS réserve une
  // colonne à droite pour l'heure et le Wi-Fi. Les éléments du lecteur ancrés à
  // droite (anneau de calories, boutons du haut, commandes du bas) se décalent
  // d'autant pour ne JAMAIS passer sous cette colonne.
  const _vpIns = useSafeAreaInsets();
  const _vpTopRight = useTopRightReserve(); // coin haut droit du Duo déplié en paysage
  const tr = T[lang] || T['fr'];

  // showHeartRate / userBirthDate peuvent venir en prop (override pour tests)
  // ou être lus depuis AsyncStorage. Defaults : toggle=true, DOB=null.
  // Lecture optimiste : pas de blocage du 1er render — quand AsyncStorage
  // répond, un re-render fait apparaître le pill.
  const [showHrPref, setShowHrPref] = useState(showHeartRate !== false);
  const [birthDatePref, setBirthDatePref] = useState(userBirthDate || null);
  useEffect(function() {
    let cancelled = false;
    Promise.all([
      AsyncStorage.getItem('fluid_show_hr').catch(function() { return null; }),
      AsyncStorage.getItem('fluid_birth_date').catch(function() { return null; }),
    ]).then(function(values) {
      if (cancelled) return;
      if (showHeartRate == null) setShowHrPref(values[0] !== 'false');
      if (!userBirthDate && values[1]) setBirthDatePref(values[1]);
    });
    return function() { cancelled = true; };
  }, []);
  // tvOS n'a pas HealthKit → la pill BPM ne peut pas s'allumer. On force OFF.
  const hrEnabled = !IS_TV && !isInfo && ((showHeartRate != null) ? showHeartRate : showHrPref);
  const hr = useLiveHeartRate({ enabled: hrEnabled });
  // Phase 3 : Apple Watch (séance HKWorkoutSession sur la montre). Pause /
  // reprise synchronisées dans les deux sens ; sans montre, tout est no-op.
  const statusRef = useRef({});
  const watch = useWatchLiveData({
    enabled: hrEnabled && !IS_TV,
    onRemotePhase: function(phase) {
      const st = statusRef.current || {};
      try {
        if (phase === 'paused' && st.isPlaying) videoRef.current?.pauseAsync();
        if (phase === 'running' && st.isLoaded && !st.isPlaying) videoRef.current?.playAsync();
      } catch (e) {}
    },
  });
  const effectiveBirthDate = userBirthDate || birthDatePref;
  const videoRef = useRef(null);
  const lastStatusRef = useRef({});
  const hasRestoredRef = useRef(false);
  const completedRef = useRef(false);
  const [status, setStatus] = useState({});
  const [resumeHint, setResumeHint] = useState(null);
  const controlsTimer = useRef(null);
  const [dims, setDims] = useState(Dimensions.get('window'));
  const playScale = useRef(new Animated.Value(1)).current;
  const doneScale = useRef(new Animated.Value(1)).current;
  // Apple-curve opacity for the full controls overlay. Driven by `showControls`,
  // animated separately so we can fade rather than hard-toggle.
  const controlsOpacity = useRef(new Animated.Value(0)).current;
  const [videoLoadFailed, setVideoLoadFailed] = useState(false);
  // Ref pour ne tirer qu'un seul Alert.alert diagnostic si la lecture échoue
  // (expo-av peut spammer onPlaybackStatusUpdate avec l'erreur).
  const alertedOnceRef = useRef(false);
  const [videoResetKey, setVideoResetKey] = useState(0);
  const hlsActiveRef = useRef(false); // l'URL en cours est le flux HLS
  const hlsOffRef = useRef(false);    // HLS abandonné pour cette ouverture du lecteur
  const [titre, duree, etape, videoFlag] = seance;
  const isTheory = etape === 'Comprendre' || etape === 'Ressentir';
  // Pré-séance : on ne gate que les vraies séances de pratique (pas le
  // théorique Comprendre/Ressentir). Confirmé d'office si déjà accepté
  // (une fois pour toutes) ou pour le contenu théorique.
  const [preSeanceConfirmed, setPreSeanceConfirmed] = useState(isTheory || isPreSeanceAcceptedSync());
  const [showPreSeance, setShowPreSeance] = useState(false);
  // HUD (Phase 1) : minuteur écoulé/restant + pastille montre.
  const [timerMode, setTimerMode] = useState(_timerModeCache || 'elapsed');
  const [watchPillDismissed, setWatchPillDismissed] = useState(_watchPillDismissedCache);
  const [watchGraceOver, setWatchGraceOver] = useState(false);
  const [showWatchSheet, setShowWatchSheet] = useState(false);
  const resumeAfterWatchSheetRef = useRef(false);
  // Vidéo liée seulement en base (video_assets) : le lecteur suit la même
  // source de vérité que le catalogue (catalogVisibility), sans attendre d'OTA.
  const hasRealVideo = hasProtectedVideo(videoFlag)
    || (!!pilier?.key && typeof seanceIndex === 'number' && hasCatalogVideo(pilier.key, seanceIndex));
  const sessionId = hasRealVideo ? buildSessionId(pilier?.key, seanceIndex) : null;
  const [showControls, setShowControls] = useState(!hasRealVideo);
  const [uri, setUri] = useState('');
  const uriRef = useRef(uri);
  uriRef.current = uri;
  const lastPersistAtRef = useRef(0);
  const [ccEnabled, setCcEnabled] = useState(false);
  const [volume, setVolume] = useState(1);
  const [ccLang, setCcLang] = useState(lang || 'fr');
  const [ccCues, setCcCues] = useState([]);
  const [ccText, setCcText] = useState(null);
  const [showCcPicker, setShowCcPicker] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1.0);

  // ── Scrubbing de la barre de progression (retour Yvan 25/07) ──
  // On remplace le simple onPress par un PanResponder : le doigt peut
  // glisser le long de la barre, l'UI suit en direct (scrubRatio) et le
  // seek réel (setPositionAsync) n'est fait qu'au relâchement — évite de
  // spammer expo-av pendant le drag. Les handlers ne touchent que des refs
  // et des setState (stables), donc la closure du 1er render suffit.
  const seekBarWRef = useRef(1);
  const scrubRatioRef = useRef(null);
  const [scrubRatio, setScrubRatio] = useState(null); // null = pas de scrub

  function updateScrub(x) {
    const w = seekBarWRef.current || 1;
    const r = Math.max(0, Math.min(1, x / w));
    scrubRatioRef.current = r;
    setScrubRatio(r);
  }
  function commitScrub() {
    const r = scrubRatioRef.current;
    scrubRatioRef.current = null;
    setScrubRatio(null);
    const dur = lastStatusRef.current && lastStatusRef.current.durationMillis;
    if (r != null && dur) {
      try { seekTo(r * dur); } catch (e) {}
    }
  }
  // ── Double-tap → vidéo plein écran (retour Yvan 25/07) ──
  // CONTAIN (par défaut, bandes noires) ⇄ COVER (remplit l'écran, léger
  // crop). Détection maison : 2 taps < 300 ms. Le 1er tap déclenche
  // quand même l'affichage/masquage des contrôles (comme YouTube) —
  // acceptable et évite de retarder chaque tap simple de 300 ms.
  const [videoFill, setVideoFill] = useState(false);
  const lastTapAtRef = useRef(0);
  function handleScreenTap(singleTapAction) {
    const now = Date.now();
    if (now - lastTapAtRef.current < 300) {
      lastTapAtRef.current = 0;
      hapticLight();
      setVideoFill(function (v) { return !v; });
      return;
    }
    lastTapAtRef.current = now;
    if (singleTapAction) singleTapAction();
  }

  const seekPan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: function () { return true; },
    onMoveShouldSetPanResponder: function () { return true; },
    onPanResponderTerminationRequest: function () { return false; },
    onPanResponderGrant: function (e) { bumpTimer(); updateScrub(e.nativeEvent.locationX); },
    onPanResponderMove: function (e) { bumpTimer(); updateScrub(e.nativeEvent.locationX); },
    onPanResponderRelease: function () { commitScrub(); },
    onPanResponderTerminate: function () { commitScrub(); },
  })).current;

  // Fetch a fresh signed MP4 URL whenever we need one (initial mount or after
  // a forced reset). If the session is downloaded locally, decrypt-to-temp
  // first and play from disk — no Bunny round-trip, works offline.
  // Sinon : signed Bunny URL via l'edge function (token court).
  //
  // INSTRUMENTATION (diagnostic round) — Alert.alert visible en cas
  // d'échec offline ; à retirer une fois le bug confirmé/fixé.
  useEffect(function() {
    if (!hasRealVideo || !sessionId || !pilier?.key || typeof seanceIndex !== 'number') return;
    breadcrumb('Started session', { pilier: pilier.key, seanceIndex }, { category: 'video' });
    let cancelled = false;
    setUri('');
    hasRestoredRef.current = false;
    alertedOnceRef.current = false;

    (async function() {
      const trace = []; // accumulator pour Alert si erreur
      try {
        // Étape 1 — fichier local (iPhone download). Sur TV `isDownloaded`
        // renvoie false (rien n'est jamais téléchargé sur tvOS).
        if (!IS_TV) {
          trace.push('check local p=' + pilier.key + ' i=' + seanceIndex);
          let local = false;
          try {
            local = await isDownloaded(pilier.key, seanceIndex);
          } catch (e) {
            trace.push('isDownloaded threw: ' + (e?.message || e));
          }
          trace.push('isDownloaded=' + local);
          if (local) {
            let localUri = null;
            try {
              localUri = await getLocalVideoUri(pilier.key, seanceIndex);
            } catch (e) {
              trace.push('getLocalVideoUri threw: ' + (e?.message || e));
            }
            trace.push('localUri=' + (localUri || 'null'));
            if (!cancelled && localUri) { setUri(localUri); return; }
            // Marqué "downloaded" mais le décrypte fail → erreur explicite
            // plutôt que fallback Bunny (qui ne marchera pas offline non plus).
            if (!cancelled && !localUri) {
              Alert.alert(
                'Téléchargement corrompu',
                'Le fichier hors ligne est illisible. Télécharge à nouveau la séance.'
                  + (__DEV__ ? '\n\nDébug : ' + trace.join(' | ') : '')
              );
              setVideoLoadFailed(true);
              return;
            }
          }
        }
        // Étape 2 — fallback Bunny signé.
        trace.push('try Bunny');
        // Lecture adaptative (08.12.2026) : on demande d'abord le flux HLS,
        // qui monte jusqu'au 1080p selon l'écran et la connexion (toutes les
        // vidéos l'ont chez Bunny). Qualité « Éco » ou « Standard » choisie
        // dans les préférences, ou flux refusé une fois : MP4 720p, comme avant.
        let signed = null;
        const qPref = getCachedPref('streamQuality');
        const wantHls = HLS_ENABLED && !hlsOffRef.current && qPref !== 'eco' && qPref !== 'standard';
        hlsActiveRef.current = false;
        if (wantHls) {
          try {
            signed = await getSignedVideoUrl(sessionId, 'hls');
            if (signed && signed.indexOf('/bcdn_token=') === -1) signed = null; // serveur pas encore à jour
            if (signed) hlsActiveRef.current = true;
          } catch (e) { signed = null; }
          trace.push('HLS=' + (signed ? 'ok' : 'non'));
        }
        if (!signed) signed = await getSignedVideoUrl(sessionId, 'mp4');
        trace.push('Bunny=' + (signed ? 'ok' : 'empty'));
        if (!cancelled) setUri(signed);
      } catch (err) {
        if (cancelled) return;
        const msg = err?.message || String(err);
        trace.push('CATCH: ' + msg);
        breadcrumb('Bunny URL fetch error', { pilier: pilier?.key, seanceIndex, msg }, { category: 'video', level: 'error' });
        if (__DEV__) devWarn('VideoPlayer.urlResolve.ERR', msg);
        Alert.alert(
          msg === 'not-signed-in' ? 'Compte gratuit requis' : 'Vidéo indisponible',
          (msg === 'not-signed-in'
            ? 'Crée ton compte gratuit (onglet Profil) pour lire cette séance. Ça prend moins d\'une minute.'
            : 'Impossible de charger la séance. Vérifie ta connexion puis réessaie.')
            + (__DEV__ ? '\n\nDébug : ' + trace.join(' | ') : '')
        );
        setVideoLoadFailed(true);
      }
    })();

    return function() {
      cancelled = true;
      // NOTE — on NE supprime PAS le fichier décrypté au unmount. expo-av
      // peut être en train de le lire encore et le delete race avec la
      // lecture. Le cache OS le nettoie de toute façon, et la place est
      // négligeable (taille du MP4 décrypté).
    };
  }, [hasRealVideo, sessionId, pilier?.key, seanceIndex, videoResetKey]);

  useEffect(function() {
    if (!ccEnabled || !hasRealVideo || !sessionId) { setCcCues([]); return; }
    let cancelled = false;
    getSignedVideoUrl(sessionId, 'vtt', ccLang)
      .then(function(url) {
        if (cancelled) return;
        return fetch(url).then(function(r) { if (r.ok) return r.text(); throw new Error('no vtt'); });
      })
      .then(function(txt) { if (!cancelled && txt) setCcCues(parseVtt(txt)); })
      .catch(function() { if (!cancelled) setCcCues([]); });
    return function() { cancelled = true; };
  }, [ccEnabled, ccLang, hasRealVideo, sessionId]);

  useEffect(function() {
    if (ccEnabled && ccCues.length > 0 && status.positionMillis != null) {
      setCcText(getCurrentCue(ccCues, status.positionMillis + startMs));
    } else { setCcText(null); }
  }, [status.positionMillis, ccEnabled, ccCues]);

  function maybePersistProgress(s) {
    if (!hasRealVideo) return;
    if (completedRef.current || pilier?.key == null || seanceIndex == null) return;
    if (!s?.isLoaded || !s.durationMillis || s.positionMillis == null) return;
    if (s.positionMillis < 2500 || s.durationMillis - s.positionMillis < 5000) return;
    const now = Date.now();
    if (now - lastPersistAtRef.current < 2800) return;
    lastPersistAtRef.current = now;
    saveVideoResume(pilier.key, seanceIndex, uriRef.current, s.positionMillis, s.durationMillis);
  }

  async function handleCloseVideo() {
    try {
      await deactivateKeepAwake();
    } catch (e) {
      if (__DEV__) devWarn('deactivateKeepAwake', e);
    }
    bumpTimer();
    if (!completedRef.current && elapsedSec >= 30) {
      saveExerciseTime(getElapsedMinutes());
    }
    const s = lastStatusRef.current;
    if (
      hasRealVideo &&
      !completedRef.current &&
      pilier?.key != null &&
      seanceIndex != null &&
      s?.durationMillis &&
      s.positionMillis != null
    ) {
      await saveVideoResume(pilier.key, seanceIndex, uriRef.current, s.positionMillis, s.durationMillis);
    }
    onClose();
  }

  function retryVideoLoad() {
    setVideoLoadFailed(false);
    hasRestoredRef.current = false;
    setVideoResetKey((k) => k + 1);
  }

  function scheduleHide() {
    if (!hasRealVideo) return;
    if (controlsTimer.current) clearTimeout(controlsTimer.current);
    controlsTimer.current = setTimeout(() => setShowControls(false), 4500);
  }

  function revealControls() {
    setShowControls(true);
    scheduleHide();
  }

  function hideControls() {
    if (controlsTimer.current) clearTimeout(controlsTimer.current);
    setShowControls(false);
  }

  // Drive the controls overlay opacity with the Apple symmetric easing curve.
  // We keep the mount-state `showControls` separate from the opacity so that
  // taps on the dim layer still register during the fade.
  useEffect(function() {
    Animated.timing(controlsOpacity, {
      toValue: showControls ? 1 : 0,
      duration: GLASS_DURATIONS.fast,
      easing: GLASS_EASING,
      useNativeDriver: true,
    }).start();
  }, [showControls]);

  function bumpTimer() {
    if (hasRealVideo) scheduleHide();
  }

  useEffect(() => {
    (async () => {
      // staysActiveInBackground piloté par la préférence utilisateur
      // (Profil > Préférences > "Lecture audio en arrière-plan").
      // Default false — l'utilisateur doit explicitement opt-in.
      const bgAudio = !!getCachedPref('backgroundAudio');
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: false,
        staysActiveInBackground: bgAudio,
        playsInSilentModeIOS: true,
        shouldDuckAndroid: true,
        playThroughEarpieceAndroid: false,
      });
    })();
    // tvOS n'a pas de notion d'orientation ; ScreenOrientation lèverait
    // une UnavailabilityError au runtime, donc on saute. ScreenOrientation peut être null sur tvOS (lazy require).
    if (!IS_TV && ScreenOrientation) ScreenOrientation.unlockAsync();
    const sub = Dimensions.addEventListener('change', ({ window }) => setDims(window));
    return () => {
      void deactivateKeepAwake().catch(() => {});
      // FIX audit iPad 2026-06-11 : ne re-locker en portrait que sur iPhone.
      // Sur iPad (4 orientations autorisées dans Info.plist), ce lock forçait
      // l'app en portrait après chaque vidéo fermée, même pour un utilisateur
      // en paysage. + .catch() : lockAsync peut rejeter en multitâche iPad.
      if (!IS_TV && !Platform.isPad && ScreenOrientation) {
        ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
      }
      if (controlsTimer.current) clearTimeout(controlsTimer.current);
      sub?.remove();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (!hasRealVideo) return;
      if (completedRef.current || pilier?.key == null || seanceIndex == null) return;
      const s = lastStatusRef.current;
      if (!s?.durationMillis || s.positionMillis == null) return;
      void saveVideoResume(pilier.key, seanceIndex, uriRef.current, s.positionMillis, s.durationMillis);
    };
  }, [hasRealVideo, pilier?.key, seanceIndex]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (!hasRealVideo) return;
      if (next !== 'background' && next !== 'inactive') return;
      if (completedRef.current || pilier?.key == null || seanceIndex == null) return;
      const s = lastStatusRef.current;
      if (!s?.durationMillis || s.positionMillis == null) return;
      void saveVideoResume(pilier.key, seanceIndex, uriRef.current, s.positionMillis, s.durationMillis);
    });
    return () => sub.remove();
  }, [hasRealVideo, pilier?.key, seanceIndex]);

  function syncKeepAwake(s) {
    if (!hasRealVideo) return;
    if (s?.isLoaded && s.isPlaying) {
      void activateKeepAwakeAsync().catch((e) => { if (__DEV__) devWarn('activateKeepAwakeAsync', e); });
    } else {
      void deactivateKeepAwake().catch((e) => { if (__DEV__) devWarn('deactivateKeepAwake', e); });
    }
  }

  // `endAtSec` (14.11.2026) : coupe la vidéo à cette seconde sans toucher au
  // fichier Bunny. Le statut est réécrit (durée = point de coupe) : barre de
  // progression, minuteur, scrubbing et reprise suivent donc la durée coupée.
  // Début de lecture (07.12.2026) : `video_assets.start_sec` = secondes à
  // sauter au début du fichier (logo d'intro des anciens montages, demande
  // d'Yvan : Sabrina doit apparaître dès la fin du 3, 2, 1). Même principe
  // que la coupe de fin : le statut est réécrit (position et durée comptées
  // à partir du point de départ), donc barre, minuteur, reprise et effort
  // suivent sans rien savoir du décalage. Tout seek passe par `seekTo`, qui
  // rajoute le décalage. Figé au montage pour ne pas bouger en cours de lecture.
  const startMsRef = useRef(null);
  if (startMsRef.current === null) {
    let st = 0;
    try { if (!isInfo && pilier && pilier.key != null && seanceIndex != null) st = Math.round(getVideoStartSec(pilier.key, seanceIndex) * 1000); } catch (e) { st = 0; }
    startMsRef.current = st > 0 ? st : 0;
  }
  const startMs = startMsRef.current;
  const startSeekRef = useRef(0); // horodatage du dernier saut initial demandé
  const startTriesRef = useRef(0);
  const [startReady, setStartReady] = useState(startMs === 0);
  // Filet de sécurité : la vidéo ne reste jamais masquée plus de 2,5 s.
  useEffect(function () {
    if (startReady) return undefined;
    const t = setTimeout(function () { setStartReady(true); }, 2500);
    return function () { clearTimeout(t); };
  }, [startReady]);
  function seekTo(ms) {
    const v = videoRef.current;
    if (!v) return Promise.resolve();
    return v.setPositionAsync(Math.max(0, ms || 0) + startMs, startMs ? { toleranceMillisBefore: 0, toleranceMillisAfter: 0 } : undefined);
  }
  const endAtMs = endAtSec > 0 ? Math.round(endAtSec * 1000) : 0;
  const cutPausedRef = useRef(false);
  function onPlaybackStatusUpdate(s) {
    if (startMs && s && s.isLoaded && s.durationMillis > startMs + 5000) {
      const rawPos = s.positionMillis || 0;
      if (rawPos < startMs - 400 && startTriesRef.current < 8) {
        // Avant le point de départ (chargement, ou retour au tout début) :
        // on saute le logo. Saut exact (tolérance 0), une demande au plus
        // toutes les 800 ms et 8 essais au maximum : si le lecteur refuse,
        // on montre la vidéo telle quelle plutôt que de la faire bégayer.
        const now = Date.now();
        if (now - startSeekRef.current > 800) {
          startSeekRef.current = now;
          startTriesRef.current += 1;
          try { videoRef.current?.setPositionAsync(startMs, { toleranceMillisBefore: 0, toleranceMillisAfter: 0 }); } catch (e) {}
        }
      } else if (!startReady) {
        setStartReady(true);
      }
      s = Object.assign({}, s, {
        durationMillis: s.durationMillis - startMs,
        positionMillis: Math.max(0, rawPos - startMs),
        playableDurationMillis: s.playableDurationMillis != null ? Math.max(0, s.playableDurationMillis - startMs) : s.playableDurationMillis,
      });
    } else if (startMs && s && s.isLoaded && !startReady) {
      setStartReady(true); // vidéo trop courte pour le décalage : on l'ignore
    }
    if (endAtMs && s && s.isLoaded && s.durationMillis > endAtMs) {
      const reached = (s.positionMillis || 0) >= endAtMs;
      const rawPlaying = !!s.isPlaying;
      s = Object.assign({}, s, {
        durationMillis: endAtMs,
        positionMillis: Math.min(s.positionMillis || 0, endAtMs),
        isPlaying: reached ? false : s.isPlaying,
      });
      if (reached) {
        // Tant que la lecture tourne au-delà de la coupe, on la stoppe.
        if (rawPlaying) { try { videoRef.current?.pauseAsync(); } catch (e) {} }
        if (!cutPausedRef.current) {
          cutPausedRef.current = true;
          try { revealControls(); } catch (e) {}
        }
      } else {
        cutPausedRef.current = false;
      }
    }
    lastStatusRef.current = s;
    statusRef.current = s;
    if (!s.isLoaded && s.error && hlsActiveRef.current && !hlsOffRef.current) {
      // Le flux HLS ne se lit pas : on repasse sans bruit sur le MP4 720p.
      hlsOffRef.current = true;
      hlsActiveRef.current = false;
      breadcrumb('HLS fallback', { pilier: pilier?.key, seanceIndex, error: String(s.error) }, { category: 'video', level: 'warning' });
      hasRestoredRef.current = false;
      setVideoResetKey((k) => k + 1);
      return;
    }
    if (!s.isLoaded && s.error) {
      setStatus(s);
      syncKeepAwake(s);
      breadcrumb('Video error', { pilier: pilier?.key, seanceIndex, error: String(s.error) }, { category: 'video', level: 'error' });
      if (__DEV__) console.log('Video playback error:', { uri: uriRef.current, error: s.error });
      if (__DEV__) devWarn('Video playback error', s.error);
      setVideoLoadFailed(true);
      // Diagnostic round (à retirer une fois confirmé) : remonter l'erreur
      // expo-av à l'utilisateur. Useful pour distinguer "fichier local
      // corrompu" vs "URL Bunny inaccessible".
      const u = uriRef.current || '';
      const isLocal = u.indexOf('file://') === 0 || u.indexOf('/var/') === 0 || u.indexOf('Caches') !== -1;
      if (!alertedOnceRef.current) {
        alertedOnceRef.current = true;
        // Jamais d'URI signée ni d'erreur brute en prod (audit 10.10, B4).
        Alert.alert(
          'Vidéo indisponible',
          (isLocal
            ? 'Le fichier hors ligne est illisible. Supprime le téléchargement puis relance la séance.'
            : 'La lecture a échoué. Vérifie ta connexion puis réessaie.')
          + (__DEV__ ? '\n\nURI : ' + (u ? u.slice(0, 120) : '(vide)') + '\nErreur : ' + (s.error || 'inconnue') : '')
        );
      }
      return;
    }
    if (s.isLoaded) setVideoLoadFailed(false);
    // Demo limit: stop at 120 seconds
    if (isDemo && s.isLoaded && s.positionMillis >= 120000) {
      if (videoRef.current) videoRef.current.pauseAsync();
      if (onDemoLimit) onDemoLimit();
      return;
    }
    setStatus(s);
    syncKeepAwake(s);
    maybePersistProgress(s);
    if (hasRealVideo && !hasRestoredRef.current && s.isLoaded && s.durationMillis && pilier?.key != null && seanceIndex != null) {
      hasRestoredRef.current = true;
      // Mémorise la durée réelle pour corriger le libellé des cards
      // (les durées de data.js sont saisies à la main et peuvent dériver).
      try { saveVideoDurationMin(pilier.key, seanceIndex, s.durationMillis); } catch (e) {}
      loadVideoResume(pilier.key, seanceIndex, uriRef.current, s.durationMillis).then((pos) => {
        if (pos != null && videoRef.current) {
          seekTo(pos).then(() => {
            setResumeHint(pos);
            revealControls();
            setTimeout(() => setResumeHint(null), 2800);
          });
        }
      });
    }
  }

  function togglePlay() {
    hapticLight();
    Animated.sequence([
      Animated.timing(playScale, { toValue: 0.94, duration: 70, useNativeDriver: true }),
      Animated.spring(playScale, { toValue: 1, friction: 4, tension: 280, useNativeDriver: true }),
    ]).start();
    if (status.isPlaying) { videoRef.current?.pauseAsync(); }
    else if (endAtMs && (status.positionMillis || 0) >= endAtMs - 250) {
      // Arrivé à la coupe : « lecture » relance depuis le début.
      try { seekTo(0).then(function () { videoRef.current?.playAsync(); }); } catch (e) {}
    }
    else { videoRef.current?.playAsync(); }
    bumpTimer();
  }

  async function cyclePlaybackRate() {
    const idx = RATE_OPTIONS.indexOf(playbackRate);
    const next = RATE_OPTIONS[(idx + 1) % RATE_OPTIONS.length];
    setPlaybackRate(next);
    if (videoRef.current) {
      try { await videoRef.current.setRateAsync(next, true); } catch(e) {}
    }
    bumpTimer();
  }

  function formatTimeCode(ms) {
    if (ms == null || !Number.isFinite(ms)) return '00:00';
    const s = Math.floor(ms / 1000);
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  }

  function formatRemaining(msPos, msDur) {
    if (!msDur) return '\u221200:00';
    const rem = Math.max(0, msDur - (msPos || 0));
    const s = Math.floor(rem / 1000);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    if (h > 0) return `\u2212${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
    return `\u2212${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  }

  const playingRef = useRef(false);
  const elapsedRef = useRef(0);
  const lastTickRef = useRef(Date.now());
  var [elapsedSec, setElapsedSec] = useState(0);

  useEffect(function() {
    playingRef.current = !!status.isPlaying;
    if (status.isPlaying) lastTickRef.current = Date.now();
  }, [status.isPlaying]);

  useEffect(function() {
    const interval = setInterval(function() {
      if (playingRef.current) {
        const now = Date.now();
        const delta = Math.floor((now - lastTickRef.current) / 1000);
        if (delta > 0) {
          elapsedRef.current += delta;
          lastTickRef.current = now;
          setElapsedSec(elapsedRef.current);
        }
      } else {
        lastTickRef.current = Date.now();
      }
    }, 1000);
    return function() { clearInterval(interval); };
  }, []);

  // ── Confirmation pré-séance (garde-fou juridique) ──
  // Modale maison (PreSeanceModal) affichée une seule fois : à la 1re séance
  // pratique, jamais à la reprise d'une séance (position sauvegardée), jamais
  // pour la théorie. Tant que ce n'est pas confirmé, le compte à rebours et
  // la lecture sont retenus (cf. shouldPlay). « Annuler » referme le lecteur.
  useEffect(function() {
    if (preSeanceConfirmed) return undefined;
    let cancelled = false;
    (async function() {
      const accepted = await isPreSeanceAccepted();
      if (cancelled) return;
      if (accepted) { setPreSeanceConfirmed(true); return; }
      let isResume = false;
      try {
        if (pilier && pilier.key != null) {
          const raw = await AsyncStorage.getItem(videoResumeStorageKey(pilier.key, seanceIndex));
          const o = raw ? JSON.parse(raw) : null;
          isResume = !!(o && o.positionMillis > 2000);
        }
      } catch (e) {}
      if (cancelled) return;
      if (isResume) { setPreSeanceConfirmed(true); return; }
      setShowPreSeance(true);
    })();
    return function() { cancelled = true; };
  }, []);

  function handlePreSeanceAccept() {
    setShowPreSeance(false);
    setPreSeanceConfirmed(true);
    acceptPreSeance().catch(function() {});
  }

  function handlePreSeanceCancel() {
    setShowPreSeance(false);
    if (onClose) onClose();
  }

  // ── HUD : préférences mémorisées ──
  useEffect(function() {
    let cancelled = false;
    Promise.all([
      AsyncStorage.getItem(TIMER_MODE_KEY).catch(function() { return null; }),
      AsyncStorage.getItem(WATCH_PILL_DISMISSED_KEY).catch(function() { return null; }),
    ]).then(function(v) {
      if (cancelled) return;
      if (v[0] === 'elapsed' || v[0] === 'remaining') { _timerModeCache = v[0]; setTimerMode(v[0]); }
      if (v[1] === '1') { _watchPillDismissedCache = true; setWatchPillDismissed(true); }
    });
    return function() { cancelled = true; };
  }, []);

  function toggleTimerMode() {
    hapticLight();
    setTimerMode(function(m) {
      const next = m === 'remaining' ? 'elapsed' : 'remaining';
      _timerModeCache = next;
      AsyncStorage.setItem(TIMER_MODE_KEY, next).catch(function() {});
      return next;
    });
  }

  function dismissWatchPill() {
    _watchPillDismissedCache = true;
    setWatchPillDismissed(true);
    AsyncStorage.setItem(WATCH_PILL_DISMISSED_KEY, '1').catch(function() {});
  }

  function openWatchSheet() {
    resumeAfterWatchSheetRef.current = !!status.isPlaying;
    try { videoRef.current?.pauseAsync(); } catch (e) {}
    setShowWatchSheet(true);
  }

  function closeWatchSheet() {
    setShowWatchSheet(false);
    if (resumeAfterWatchSheetRef.current) {
      resumeAfterWatchSheetRef.current = false;
      try { videoRef.current?.playAsync(); } catch (e) {}
    }
  }

  // ── Compte à rebours d'intro (façon FitOn) ──
  // Petit « 3·2·1 » plein écran avant le début. Il retient aussi la lecture
  // vidéo (cf. shouldPlay={introN <= 0}) pour que la séance démarre pile à 0.
  // Sauté pour les contenus théoriques (Comprendre / Ressentir).
  const [introN, setIntroN] = useState(isTheory ? 0 : 3);
  // Bouton vert de départ (08.12.2026, façon Fitness+) : la séance n'est plus
  // lancée toute seule, le 3·2·1 part quand on touche le bouton. Pas sur
  // Apple TV (télécommande), ni pour la théorie, ni sans vraie vidéo.
  const [userStarted, setUserStarted] = useState(isTheory || IS_TV || !hasRealVideo);
  useEffect(function() {
    if (!preSeanceConfirmed) return;
    if (!userStarted) return;
    if (introN <= 0) return;
    const t = setTimeout(function() { setIntroN(function(n) { return n - 1; }); }, 900);
    return function() { clearTimeout(t); };
  }, [introN, preSeanceConfirmed, userStarted]);

  // Pastille montre : n'apparaît qu'après un délai sans aucune donnée réelle.
  useEffect(function() {
    if (!preSeanceConfirmed || introN > 0) return undefined;
    const t = setTimeout(function() { setWatchGraceOver(true); }, WATCH_PILL_GRACE_MS);
    return function() { clearTimeout(t); };
  }, [introN, preSeanceConfirmed]);

  function getElapsedMinutes() { return Math.max(1, Math.round(elapsedSec / 60)); }

  // ── Évaluation d'effort post-séance (2026-07-25) ──
  // Affichée après « Terminé » (iPhone uniquement). 4 niveaux façon Apple
  // Fitness (échelle 1-10 sous-jacente) : le score part vers HealthKit
  // (WorkoutEffortScore, iOS 18+ — nourrit la charge d'entraînement) et vers
  // un log local AsyncStorage pour Statistics / le générateur de programmes.
  const [showEffort, setShowEffort] = useState(false);
  const effortWindowRef = useRef(null);

  async function logEffortLocally(score) {
    try {
      const raw = await AsyncStorage.getItem('fluid_efforts_v1');
      let list = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(list)) list = [];
      list.push({
        d: new Date().toISOString(),
        s: pilier?.key != null && seanceIndex != null ? pilier.key + '_' + seanceIndex : null,
        e: score,
        m: effortWindowRef.current ? effortWindowRef.current.minutes : null,
      });
      if (list.length > 300) list = list.slice(list.length - 300);
      await AsyncStorage.setItem('fluid_efforts_v1', JSON.stringify(list));
    } catch (e) {}
  }

  function chooseEffort(score) {
    hapticLight();
    const w = effortWindowRef.current;
    // Fire-and-forget : ni l'échec HealthKit ni le log local ne doivent
    // retarder la fermeture du player.
    try { writeWorkoutEffortScore(score, w && w.start, w && w.end).catch(function () {}); } catch (e) {}
    logEffortLocally(score);
    breadcrumb('Effort rated', { score: score, pilier: pilier?.key, seanceIndex }, { category: 'video' });
    setShowEffort(false);
    onComplete();
  }

  function skipEffort() {
    setShowEffort(false);
    onComplete();
  }

  // Start the live-HR polling session the FIRST time the video actually
  // reaches a playing state — not on mount. Otherwise we'd open a HealthKit
  // observer just for users scrolling through previews.
  const hrStartedRef = useRef(false);
  useEffect(function() {
    if (!hrEnabled) return;
    if (hrStartedRef.current) return;
    if (!status?.isPlaying) return;
    hrStartedRef.current = true;
    try { hr.start(); } catch (e) { if (__DEV__) devWarn('hr.start', e); }
  }, [hrEnabled, status?.isPlaying]);

  // ── Apple Watch (Phase 3) ──
  // Lancement de la séance montre à la 1re vraie lecture (après décompte et
  // avertissement), jamais pour la théorie.
  const watchStartedRef = useRef(false);
  useEffect(function() {
    if (watchStartedRef.current || isTheory || IS_TV) return;
    if (!status?.isPlaying) return;
    watchStartedRef.current = true;
    try { watch.start(titre); } catch (e) {}
  }, [status?.isPlaying]);
  // Vidéo en pause = séance montre en pause, et inversement (idempotent :
  // la montre ignore une pause si elle est déjà en pause, pas de boucle).
  const prevPlayingRef = useRef(null);
  useEffect(function() {
    if (!status?.isLoaded) return;
    const playing = !!status.isPlaying;
    if (prevPlayingRef.current === playing) return;
    const wasKnown = prevPlayingRef.current !== null;
    prevPlayingRef.current = playing;
    if (!wasKnown || !watch.isActiveNow()) return;
    if (playing) watch.resume(); else watch.pause();
  }, [status?.isLoaded, status?.isPlaying]);
  // Lecteur fermé avant la fin (< 30 s, sinon saveExerciseTime a déjà
  // arrêté la montre) : séance montre abandonnée, rien dans Santé.
  useEffect(function() {
    return function() {
      try { if (watch.isActiveNow()) watch.cancel(); } catch (e) {}
    };
  }, []);

  // Make sure the polling interval is shut down whatever the exit path
  // (back press, complete, swipe-down on the modal). The hook also cleans
  // on unmount but stopping here means we keep the HR summary in scope
  // for saveExerciseTime below.
  useEffect(function() {
    return function() {
      if (hrStartedRef.current) {
        try { hr.stop(); } catch (e) {}
      }
    };
  }, []);

  // Save exercise time locally for activity rings
  async function saveExerciseTime(minutes) {
    breadcrumb('Completed session', { pilier: pilier?.key, seanceIndex, minutes }, { category: 'video' });
    try {
      const key = 'fluid_exercise_' + new Date().toISOString().slice(0, 10);
      const raw = await AsyncStorage.getItem(key);
      const total = raw ? parseInt(raw) : 0;
      await AsyncStorage.setItem(key, String(total + minutes));
    } catch(e) {}
    // Feed the smart-notification preferred-hour learner so future reminders
    // land near the user's actual training time.
    try { recordSessionHour(new Date()); } catch (e) {}
    // Stop HR session first, capture summary, then forward to the workout save.
    let summary = null;
    if (hrStartedRef.current) {
      try { summary = hr.stop(); } catch (e) {}
      hrStartedRef.current = false;
    }
    // Phase 3 : si la montre a suivi la séance, c'est ELLE qui enregistre
    // l'entraînement dans Santé (Pilates, durée, kcal réelles) → pas de
    // second workout côté iPhone (doublon dans les anneaux).
    let watchSaves = false;
    try {
      watchSaves = watch.usedWatch();
      if (watch.isActiveNow()) watch.stop();
    } catch (e) {}
    if (saveHealthKitWorkout && !watchSaves) {
      // Si on a une avgBpm valable, on remonte une estimation kcal un peu plus
      // honnête : Pilates oscille entre 4 et 7 kcal/min selon l'intensité.
      // 0.06 * avgBpm × min reste un proxy grossier mais corrige les sessions
      // intenses (Pilates avancé sur reformer ≈ 6 kcal/min, vs 3 kcal/min en
      // séance Comprendre).
      let extras = null;
      if (summary && Number.isFinite(summary.avgBpm) && summary.avgBpm > 0) {
        extras = { energyBurned: Math.round(minutes * Math.max(3, summary.avgBpm * 0.06)) };
      }
      try { saveHealthKitWorkout(minutes, extras); } catch (e) {
        // Backward compat : si l'ancienne signature 1-arg est appelée par mistake
        if (__DEV__) devWarn('saveHealthKitWorkout extras', e);
      }
    }
  }

  const progress = status.durationMillis ? status.positionMillis / status.durationMillis : 0;
  const barW = Math.max(40, dims.width - 40);
  const thumbSize = 16;
  const thumbLeft = Math.max(0, Math.min(barW - thumbSize, progress * barW - thumbSize / 2));

  // Minuteur en DÉCOMPTE (retour Yvan 25/07) : on affiche le temps restant.
  // Source de vérité = position réelle de la vidéo quand elle est chargée
  // (suit les seeks / vitesses de lecture) ; sinon fallback sur la durée
  // annoncée de la séance moins le temps écoulé.
  const timerTotalSec = status.durationMillis
    ? Math.round(status.durationMillis / 1000)
    : (parseInt(duree) || 15) * 60;
  const timerPosSec = (status.durationMillis && status.positionMillis != null)
    ? Math.floor(status.positionMillis / 1000)
    : elapsedSec;
  const timerRemainSec = Math.max(0, timerTotalSec - timerPosSec);
  const timerMin = Math.floor(timerRemainSec / 60);
  const timerSec = timerRemainSec % 60;
  const timerStr = String(timerMin).padStart(2, '0') + ':' + String(timerSec).padStart(2, '0');
  // Phase 1 : temps écoulé par défaut, temps restant (« −01:22 ») au tap.
  const timerDisplay = timerMode === 'remaining' ? '\u2212' + formatClock(timerRemainSec) : formatClock(timerPosSec);
  const timerA11ySec = timerMode === 'remaining' ? timerRemainSec : timerPosSec;
  const timerA11y = (timerMode === 'remaining' ? tr.hud_remaining_a11y : tr.hud_elapsed_a11y)(Math.floor(timerA11ySec / 60), timerA11ySec % 60);
  const timerProgress = status.durationMillis ? progress : Math.min(elapsedSec / ((parseInt(duree) || 15) * 60), 1);
  // Données vitales : UNIQUEMENT des valeurs réelles. Phase 3 branchera ici
  // useWatchLiveData() { heartRate, activeKcal, isConnected } (Apple Watch).
  // Priorité à la montre (FC ~1/s + kcal réelles) ; perte de connexion =
  // dernière valeur conservée, grisée (isStale). Sinon FC HealthKit iPhone.
  const watchHasData = watch.isConnected || watch.isStale;
  const liveData = watchHasData
    ? { heartRate: watch.heartRate, activeKcal: watch.activeKcal, isConnected: watch.isConnected, isStale: watch.isStale }
    : {
        heartRate: (hrEnabled && hr.isLive && hr.bpm != null) ? hr.bpm : null,
        activeKcal: null,
        isConnected: !!(hrEnabled && hr.isLive && hr.bpm != null),
        isStale: false,
      };
  const showWatchPill = !IS_TV && Platform.OS === 'ios' && hrEnabled && !liveData.isConnected && !liveData.isStale && !watch.isActive && !watchPillDismissed && watchGraceOver;
  const hudValueColor = liveData.isStale ? 'rgba(255,255,255,0.45)' : '#ffffff';

  // Lecteur en deux moitiés (06.12.2026, demande Yvan) : sur le grand écran du
  // Duo tenu en portrait, la pliure traverse l'écran à mi-hauteur. Au lieu de
  // centrer la vidéo À CHEVAL sur le pli, on la place dans la moitié du haut et
  // on réserve la moitié du bas aux commandes et au détail de la séance. Idéal
  // Duo à moitié plié, posé sur le tapis. La vidéo n'y perd rien : en 16:9 elle
  // tient entièrement dans la moitié haute.
  const VP_SPLIT = !IS_TV && dims.width >= 600 && dims.height > dims.width;
  const vpHalf = Math.round(dims.height / 2);
  const vpDetails = VP_SPLIT && !isInfo && pilier && pilier.key && typeof seanceIndex === 'number' ? getSeanceDetails(pilier.key, seanceIndex, lang) : null;
  const vpMateriel = VP_SPLIT && !isInfo && pilier && pilier.key && typeof seanceIndex === 'number' ? getSeanceMateriel(pilier.key, seanceIndex, lang) : [];

  return (
    <View
      // FIX 25/07 : plus de width/height figés — au lancement (rotation
      // portrait→paysage), Dimensions pouvait livrer les dims portrait
      // avec un écran déjà paysage → bande noire à gauche + zone blanche
      // à droite. absoluteFill suit toujours l'écran ; onLayout resynchronise
      // dims (utilisé par la méduse placeholder et le fallback barW).
      onLayout={(e) => {
        const l = e.nativeEvent.layout;
        if (l && l.width && (Math.abs(l.width - dims.width) > 1 || Math.abs(l.height - dims.height) > 1)) {
          setDims({ width: l.width, height: l.height });
        }
      }}
      style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 200, backgroundColor: '#000' }}
    >
      {hasRealVideo && !uri && !videoLoadFailed ? (
        <Skeleton style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} radius={0} />
      ) : null}
      {hasRealVideo && uri ? (
        <Video
          key={videoResetKey}
          ref={videoRef}
          source={{ uri }}
          style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: VP_SPLIT ? vpHalf : 0, opacity: startReady ? 1 : 0 }}
          resizeMode={videoFill ? ResizeMode.COVER : ResizeMode.CONTAIN}
          shouldPlay={introN <= 0 && preSeanceConfirmed}
          rate={playbackRate}
          shouldCorrectPitch={true}
          onPlaybackStatusUpdate={onPlaybackStatusUpdate}
        />
      ) : hasRealVideo ? (
        <View
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: '#000',
          }}
        />
      ) : (
        <View
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: '#000',
            alignItems: 'center',
            justifyContent: 'center',
            paddingBottom: 48,
          }}
        >
          <VideoPlaceholderMeduse size={Math.min(dims.width, dims.height) * 0.58} />
          <Text
            style={{
              marginTop: 28,
              fontSize: 17,
              fontWeight: '500',
              color: '#ffffff',
              textAlign: 'center',
              paddingHorizontal: 32,
              lineHeight: 24,
              letterSpacing: 0.3,
            }}
          >
            Vidéo bientôt disponible
          </Text>
        </View>
      )}

      {/* Compte à rebours d'intro façon FitOn — retient la vidéo jusqu'à 0 */}
      {!userStarted && preSeanceConfirmed && !videoLoadFailed ? (
        <SeanceIntro
          titre={titre}
          duree={duree}
          etape={etape}
          pilier={pilier}
          seanceIndex={seanceIndex}
          lang={lang}
          isInfo={isInfo}
          insets={_vpIns}
          topRightReserve={_vpTopRight}
          onStart={function() { setUserStarted(true); }}
          onClose={function() { void handleCloseVideo(); }}
        />
      ) : null}
      {introN > 0 && userStarted ? (
        <View pointerEvents="auto" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 320, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,8,16,0.85)' }}>
          <Text style={{ fontSize: 13, fontWeight: '600', letterSpacing: 2, textTransform: 'uppercase', color: 'rgba(255,255,255,0.65)', marginBottom: 12 }}>{tr.video_get_ready || 'Prépare-toi'}</Text>
          <Text style={{ fontSize: 112, fontWeight: '800', color: '#AEEF4D', fontVariant: ['tabular-nums'], textShadowColor: 'rgba(0,0,0,0.4)', textShadowOffset: { width: 0, height: 4 }, textShadowRadius: 18 }}>{introN}</Text>
          <Text style={{ fontSize: 13, color: 'rgba(255,255,255,0.5)', marginTop: 10 }}>Respire… on commence.</Text>
        </View>
      ) : null}

      {/* ── HUD séance (Phase 1, 07.10.2026) ──
          Minuteur toujours visible (temps écoulé par défaut, tap = temps
          restant, choix mémorisé) + mini anneau de progression réelle.
          BPM et kcal UNIQUEMENT si des données réelles arrivent : jamais de
          « -- » ni de « 0 KCAL ». Sans donnée : pastille discrète
          « Connecter ta montre » (masquable définitivement). Sous la capsule
          de contrôles quand celle-ci est affichée. */}
      {!videoLoadFailed && !isTheory && preSeanceConfirmed && introN <= 0 && !showEffort && (
        <>
        <View pointerEvents="box-none" style={{ position: 'absolute', top: showControls ? 104 : 50, left: 16, zIndex: 210, maxWidth: '72%' }}>
          <Pressable
            onPress={toggleTimerMode}
            focusable={!IS_TV}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={timerA11y}
            style={{ alignSelf: 'flex-start' }}
          >
            {/* Cadre Liquid Glass (25/07) : un seul blur monté pendant la
                lecture, hors ScrollView (règle perf respectée). */}
            <GlassView
              intensity={70}
              tint="dark"
              forceDark
              borderRadius={18}
              highlight
              bevel
              elevated
              contentStyle={{ paddingHorizontal: 14, paddingVertical: 10, minWidth: 122 }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text maxFontSizeMultiplier={1.4} style={{ fontSize: 27, fontWeight: '700', color: '#ffffff', fontVariant: ['tabular-nums'], letterSpacing: -0.5 }}>{timerDisplay}</Text>
                {/* Petit anneau du temps : lime fluo (choix d'Yvan, 08.12.2026 : pas le
                    jaune de Fitness+), un peu agrandi (22 px au lieu de 17). */}
                <Svg width={22} height={22} viewBox="0 0 20 20">
                  <Circle cx="10" cy="10" r="8" stroke="rgba(174,239,77,0.25)" strokeWidth={3} fill="none" />
                  <Circle
                    cx="10" cy="10" r="8"
                    stroke="#AEEF4D" strokeWidth={3} fill="none" strokeLinecap="round"
                    strokeDasharray={2 * Math.PI * 8}
                    strokeDashoffset={2 * Math.PI * 8 * (1 - timerProgress)}
                    transform="rotate(-90 10 10)"
                  />
                </Svg>
              </View>
              {liveData.heartRate != null && (
                <View accessible accessibilityLabel={tr.hud_bpm_a11y(liveData.heartRate)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
                  <Text maxFontSizeMultiplier={1.4} style={{ fontSize: 27, fontWeight: '700', color: hudValueColor, fontVariant: ['tabular-nums'], letterSpacing: -0.5 }}>{String(liveData.heartRate)}</Text>
                  <PulsingHeart bpm={liveData.heartRate} isLive={liveData.isConnected} size={19} />
                </View>
              )}
              {liveData.activeKcal != null && liveData.activeKcal > 0 && (
                <Text accessibilityLabel={tr.hud_kcal_a11y(Math.round(liveData.activeKcal))} maxFontSizeMultiplier={1.4} style={{ fontSize: 24, fontWeight: '700', color: hudValueColor, fontVariant: ['tabular-nums'], letterSpacing: -0.5, marginTop: 2 }}>
                  {Math.round(liveData.activeKcal)}
                  <Text style={{ fontSize: 15, fontWeight: '800', color: '#FF3B30' }}>KCAL</Text>
                </Text>
              )}
            </GlassView>
          </Pressable>
          {showWatchPill && (
            <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', marginTop: 8, borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.55)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)' }}>
              <TouchableOpacity
                onPress={openWatchSheet}
                accessibilityRole="button"
                accessibilityLabel={tr.watch_pill_a11y}
                activeOpacity={0.75}
                style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', paddingLeft: 14, paddingRight: 4 }}
              >
                <Text maxFontSizeMultiplier={1.6} style={{ fontSize: 13, fontWeight: '600', color: '#ffffff' }}>{'\u231A ' + tr.watch_pill}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={dismissWatchPill}
                accessibilityRole="button"
                accessibilityLabel={tr.watch_pill_hide_a11y}
                style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
              >
                <Icon name="close" size={13} color="rgba(255,255,255,0.8)" strokeWidth={2} />
              </TouchableOpacity>
            </View>
          )}
        </View>
        {/* Anneaux en HAUT à droite, à la hauteur du minuteur de gauche (demande
            d'Yvan, 08.12.2026 ; le 07.12 ils étaient passés en bas à droite). La
            Sur le Duo ouvert en paysage (_vpTopRight > 0), ils vont dans la colonne
            de droite, SOUS l'heure et le Wi-Fi (top 150) : dans Fitness+ ils
            chevauchent le Wi-Fi, Yvan ne veut pas de ça. seulement avec des kcal réelles (Phase 3,
            Apple Watch). Rouge = kcal actives / objectif Bouger, lime =
            progression de la séance. */}
        {liveData.activeKcal != null && liveData.activeKcal > 0 && !showControls && (
          <View pointerEvents="none" style={_vpTopRight > 0 ? { position: 'absolute', top: 150, right: 9 + _vpIns.right, zIndex: 210 } : { position: 'absolute', top: 50, right: 16 + _vpIns.right, zIndex: 210 }}>
            <GlassView intensity={70} tint="dark" forceDark borderRadius={18} highlight bevel elevated contentStyle={{ padding: 9, alignItems: 'center', justifyContent: 'center' }}>
              <Svg width={56} height={56} viewBox="0 0 44 44">
                <Circle cx="22" cy="22" r="19" stroke="rgba(255,59,48,0.3)" strokeWidth={3.5} fill="none" />
                <Circle cx="22" cy="22" r="19" stroke="#FF3B30" strokeWidth={3.5} fill="none" strokeLinecap="round" strokeDasharray={2 * Math.PI * 19} strokeDashoffset={2 * Math.PI * 19 * (1 - Math.min(liveData.activeKcal / 400, 1))} transform="rotate(-90 22 22)" />
                <Circle cx="22" cy="22" r="13.5" stroke="rgba(174,239,77,0.3)" strokeWidth={3.5} fill="none" />
                <Circle cx="22" cy="22" r="13.5" stroke="#AEEF4D" strokeWidth={3.5} fill="none" strokeLinecap="round" strokeDasharray={2 * Math.PI * 13.5} strokeDashoffset={2 * Math.PI * 13.5 * (1 - timerProgress)} transform="rotate(-90 22 22)" />
              </Svg>
            </GlassView>
          </View>
        )}
        </>
      )}

      {hasRealVideo && !videoLoadFailed && !showControls && (
        <View pointerEvents="none" style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 3, zIndex: 210 }}>
          <View style={{ height: 3, width: (progress * 100) + '%', backgroundColor: '#AEEF4D' }} />
        </View>
      )}

      {ccEnabled && ccText && (
        <View pointerEvents="none" style={{ position: 'absolute', bottom: showControls ? 140 : 60, left: 20 + _vpIns.left, right: 20 + _vpIns.right, zIndex: 220, alignItems: 'center' }}>
          <View style={{ backgroundColor: 'rgba(0,0,0,0.7)', borderRadius: 8, paddingHorizontal: 16, paddingVertical: 8, maxWidth: '90%' }}>
            <Text style={{ fontSize: 16, fontWeight: '500', color: '#ffffff', textAlign: 'center', lineHeight: 22 }}>{ccText}</Text>
          </View>
        </View>
      )}

      {showCcPicker && (
        <Pressable onPress={function() { setShowCcPicker(false); }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 230, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'flex-end', paddingTop: 100, paddingRight: 20 }}>
          <View style={{ backgroundColor: 'rgba(28,28,30,0.95)', borderRadius: 14, padding: 8, width: 160 }}>
            {SUBTITLE_LANGS.map(function(sl) {
              const active = ccLang === sl.code;
              return (
                <TouchableOpacity key={sl.code} onPress={function() { setCcLang(sl.code); setShowCcPicker(false); bumpTimer(); }} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, paddingHorizontal: 12, borderRadius: 8, backgroundColor: active ? 'rgba(174,239,77,0.15)' : 'transparent' }}>
                  <Text style={{ fontSize: 14, color: active ? '#AEEF4D' : '#ffffff' }}>{sl.label}</Text>
                  {active ? <Icon name="check" size={14} color="#AEEF4D" strokeWidth={2.2} /> : null}
                </TouchableOpacity>
              );
            })}
          </View>
        </Pressable>
      )}

      {videoLoadFailed && (
        <View
          style={{
            ...StyleSheet.absoluteFillObject,
            backgroundColor: 'rgba(0,0,0,0.94)',
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: 28,
            zIndex: 400,
          }}
          pointerEvents="box-none"
        >
          <Text style={{ fontSize: 16, fontWeight: '500', color: 'rgba(230,248,255,0.92)', textAlign: 'center', marginBottom: 20, lineHeight: 24 }}>
            {tr.video_load_error}
          </Text>
          <TouchableOpacity
            onPress={retryVideoLoad}
            {...tvFocusProps(true)}
            style={{ paddingVertical: 14, paddingHorizontal: 28, borderRadius: 24, borderWidth: 1, borderColor: 'rgba(0,235,255,0.55)', backgroundColor: 'rgba(0,100,140,0.35)' }}
            accessibilityRole="button"
            accessibilityLabel={tr.video_retry}
          >
            <Text style={{ fontSize: 15, fontWeight: '600', color: 'rgba(230,250,255,0.95)', letterSpacing: 0.5 }}>{tr.video_retry}</Text>
          </TouchableOpacity>
        </View>
      )}

      {VP_SPLIT ? (
        <View pointerEvents="none" style={{ position: 'absolute', top: vpHalf, left: 0, right: 0, bottom: 0, zIndex: 205, backgroundColor: '#04101a', paddingTop: 22, paddingLeft: 26 + _vpIns.left, paddingRight: 26 + _vpIns.right, opacity: showControls ? 0.35 : 1 }}>
          {pilier && pilier.label ? (
            <Text style={{ fontSize: 12, fontWeight: '800', color: '#AEEF4D', letterSpacing: 1.4, textTransform: 'uppercase' }}>{pilier.label}</Text>
          ) : null}
          {seance && seance[0] ? (
            <Text numberOfLines={2} style={{ fontSize: 28, lineHeight: 32, fontWeight: '700', color: '#ffffff', letterSpacing: -0.5, marginTop: 4 }}>{seance[0]}</Text>
          ) : null}
          {vpDetails ? <Text numberOfLines={2} style={{ fontSize: 15, lineHeight: 21, color: 'rgba(255,255,255,0.78)', marginTop: 6 }}>{vpDetails.desc}</Text> : null}
          {vpMateriel.length > 0 ? (
            <Text style={{ fontSize: 14, fontWeight: '600', color: '#AEEF4D', marginTop: 12 }}>{vpMateriel.join(' · ')}</Text>
          ) : null}
          {vpDetails && vpDetails.exercices.length > 0 ? (
            <View style={{ marginTop: 14 }}>
              {vpDetails.exercices.slice(0, 5).map(function (ex, k) {
                return (
                  <View key={'vpex-' + k} style={{ flexDirection: 'row', alignItems: 'flex-start', paddingVertical: 6 }}>
                    <Text style={{ width: 24, fontSize: 14, fontWeight: '700', color: '#AEEF4D' }}>{k + 1}</Text>
                    <Text numberOfLines={2} style={{ flex: 1, fontSize: 15, lineHeight: 20, color: 'rgba(255,255,255,0.92)' }}>{ex}</Text>
                  </View>
                );
              })}
            </View>
          ) : (
            <Text style={{ fontSize: 13, color: 'rgba(255,255,255,0.45)', marginTop: 16 }}>{lang === 'fr' ? "Touche l'écran pour afficher les commandes." : 'Tap the screen to show the controls.'}</Text>
          )}
        </View>
      ) : null}
      {!videoLoadFailed && !showControls && (
        <Pressable style={StyleSheet.absoluteFillObject} onPress={() => handleScreenTap(revealControls)} android_ripple={null} />
      )}

      {!videoLoadFailed && showControls && (
        <Animated.View pointerEvents="box-none" style={[StyleSheet.absoluteFillObject, { opacity: controlsOpacity }]}>
          <Pressable style={[StyleSheet.absoluteFillObject, { backgroundColor: 'rgba(0,0,0,0.5)' }]} onPress={() => handleScreenTap(hideControls)} android_ripple={null} />
          <View pointerEvents="box-none" style={StyleSheet.absoluteFillObject}>
            {/* Top-left : X seul dans un rond de verre (façon Fitness+). L'ancien
                bouton « mini-lecteur » ne faisait rien : retiré le 08.12.2026. */}
            <View pointerEvents="box-none" style={{ position: 'absolute', top: 50, left: 16 + _vpIns.left }}>
              <TouchableOpacity onPress={() => { void handleCloseVideo(); }} hitSlop={10} {...tvFocusProps(true)} accessibilityRole="button" accessibilityLabel={lang === 'en' ? 'Close' : 'Fermer'}>
                <GlassView intensity={IS_TV ? 60 : 45} tint="dark" forceDark borderRadius={IS_TV ? 36 : 22} contentStyle={{ width: IS_TV ? 72 : 44, height: IS_TV ? 72 : 44, alignItems: 'center', justifyContent: 'center' }}>
                  <SFIcon name="xmark" size={IS_TV ? 28 : 18} weight="semibold" fallback={<Icon name="close" size={IS_TV ? 28 : 18} color="#FFFFFF" strokeWidth={2} />} />
                </GlassView>
              </TouchableOpacity>
            </View>

            {/* Top-right : volume slider + speaker */}
            <View pointerEvents="box-none" style={{ position: 'absolute', top: 50, right: 16 + _vpTopRight }}>
              <GlassView intensity={45} tint="dark" forceDark borderRadius={22} contentStyle={{ height: 44, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Pressable
                onPress={async (e) => {
                  bumpTimer();
                  const w = 90;
                  const x = e.nativeEvent.locationX;
                  const v = Math.max(0, Math.min(1, x / w));
                  setVolume(v);
                  try { await videoRef.current?.setVolumeAsync(v); } catch(_) {}
                }}
                style={{ width: 90, height: 24, justifyContent: 'center' }}
              >
                <View style={{ height: 5, borderRadius: 2.5, backgroundColor: 'rgba(255,255,255,0.25)', overflow: 'hidden' }}>
                  <View style={{ height: '100%', width: (volume * 100) + '%', backgroundColor: '#ffffff', borderRadius: 2.5 }} />
                </View>
              </Pressable>
              <SFIcon name="speaker.wave.2.fill" size={20} weight="medium" fallback={
              <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
                <Path d="M3 10 v4 h3 l5 4 V6 L6 10 Z" fill="#fff" />
                <Path d="M15 9 c1.5 1.5 1.5 4.5 0 6" stroke="#fff" strokeWidth={1.5} strokeLinecap="round" fill="none" />
                <Path d="M18 6 c3 3 3 9 0 12" stroke="#fff" strokeWidth={1.5} strokeLinecap="round" fill="none" />
              </Svg>} />
              </GlassView>
            </View>

            {hasRealVideo && (
            <View pointerEvents="box-none" style={[StyleSheet.absoluteFillObject, { justifyContent: 'center', alignItems: 'center' }, VP_SPLIT ? { top: vpHalf } : null]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: IS_TV ? 48 : 28 }}>
                <VideoSkip10Icon
                  reverse
                  bumpTimer={bumpTimer}
                  onPress={async () => {
                    const pos = Math.max(0, (status.positionMillis || 0) - 10000);
                    await seekTo(pos);
                  }}
                />
                <Pressable
                  onPress={togglePlay}
                  hitSlop={12}
                  {...tvFocusProps(true)}
                  accessibilityLabel={status.isPlaying ? 'Pause' : 'Lecture'}
                  accessibilityRole="button"
                >
                  <Animated.View style={{ transform: [{ scale: playScale }] }}>
                    <GlassView
                      intensity={IS_TV ? 70 : 55}
                      tint="dark"

                      forceDark
                      borderRadius={IS_TV ? 60 : 44}
                      contentStyle={{
                        width: IS_TV ? 120 : 88,
                        height: IS_TV ? 120 : 88,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <VideoPlayPauseIcon playing={!!status.isPlaying} size={IS_TV ? 54 : 38} />
                    </GlassView>
                  </Animated.View>
                </Pressable>
                <VideoSkip10Icon
                  bumpTimer={bumpTimer}
                  onPress={async () => {
                    const pos = Math.min(status.durationMillis || 0, (status.positionMillis || 0) + 10000);
                    await seekTo(pos);
                  }}
                />
              </View>
            </View>
            )}

            <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingBottom: 32, paddingLeft: 20 + _vpIns.left, paddingRight: 20 + _vpIns.right }} pointerEvents="box-none">
              {hasRealVideo && (
                <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 10, gap: 12 }}>
                  <View style={{ flex: 1 }} pointerEvents="none">
                    {!VP_SPLIT && !IS_TV && pilier && pilier.label ? (
                      <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: '700', color: 'rgba(255,255,255,0.85)', letterSpacing: 0.3 }}>{pilier.label}</Text>
                    ) : null}
                    {!VP_SPLIT && !IS_TV && seance && seance[0] ? (
                      <Text numberOfLines={1} style={{ fontSize: 22, fontWeight: '700', color: '#ffffff', letterSpacing: -0.4, marginTop: 1 }}>{seance[0]}</Text>
                    ) : null}
                  </View>
                  <TouchableOpacity onPress={cyclePlaybackRate} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Vitesse de lecture ${playbackRate}x`}>
                    <GlassView
                      intensity={45}
                      tint="dark"

                      forceDark
                      borderRadius={22}
                      contentStyle={{
                        width: 44,
                        height: 44,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {playbackRate === 1.0 ? (
                        HAS_SF ? <SFIcon name="speedometer" size={20} weight="medium" /> :
                        <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
                          <Path d="M12 3 a9 9 0 1 1 -6.4 2.6" stroke="#FFFFFF" strokeWidth={1.6} strokeLinecap="round" fill="none" />
                          <Path d="M12 12 L7 7" stroke="#FFFFFF" strokeWidth={1.6} strokeLinecap="round" fill="none" />
                        </Svg>
                      ) : (
                        <Text style={{ fontSize: 13, fontWeight: '800', color: '#FFFFFF' }}>{playbackRate}x</Text>
                      )}
                    </GlassView>
                  </TouchableOpacity>
                </View>
              )}
              {hasRealVideo && resumeHint != null && (
                <View
                  style={{
                    alignSelf: 'center',
                    marginBottom: 8,
                    paddingHorizontal: 14,
                    paddingVertical: 5,
                    borderRadius: 14,
                    backgroundColor: 'rgba(0,0,0,0.42)',
                    borderWidth: 1,
                    borderColor: 'rgba(255,255,255,0.14)',
                  }}
                  accessibilityLiveRegion="polite"
                >
                  <Text style={{ fontSize: 11, fontWeight: '600', color: 'rgba(255,255,255,0.92)', letterSpacing: 0.4 }}>
                    {typeof tr.video_resume === 'function' ? tr.video_resume(formatTimeCode(resumeHint)) : ''}
                  </Text>
                </View>
              )}
              {hasRealVideo && (
                <GlassView
                  intensity={IS_TV ? 65 : 50}
                  tint="dark"

                  forceDark
                  borderRadius={IS_TV ? GLASS_RADII.button : 24}
                  style={{ marginBottom: IS_TV ? 28 : 16 }}
                  contentStyle={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: IS_TV ? 18 : 10,
                    paddingHorizontal: IS_TV ? 24 : 18,
                    paddingVertical: IS_TV ? 14 : 10,
                  }}
                >
                  <Text style={{ fontSize: IS_TV ? 18 : 11, fontWeight: '500', color: '#ffffff', minWidth: IS_TV ? 70 : 44, fontVariant: ['tabular-nums'], letterSpacing: IS_TV ? 0.5 : 0 }}>{formatTimeCode(scrubRatio != null && status.durationMillis ? scrubRatio * status.durationMillis : status.positionMillis)}</Text>
                  {/* Barre scrubbable : tap OU glisser (PanResponder). La
                      largeur réelle vient d'onLayout (l'ancien code divisait
                      par dims.width-40 alors que la barre est plus étroite →
                      taps imprécis). Pendant le drag, l'UI suit scrubRatio ;
                      le seek est commité au relâchement. */}
                  <View
                    {...seekPan.panHandlers}
                    accessibilityLabel="Barre de progression de la vidéo"
                    accessibilityRole="adjustable"
                    onLayout={(e) => { seekBarWRef.current = e.nativeEvent.layout.width; }}
                    style={{ flex: 1, height: IS_TV ? 32 : 28, justifyContent: 'center' }}
                  >
                    <View style={{ height: IS_TV ? 6 : 3, borderRadius: IS_TV ? 3 : 1.5, backgroundColor: 'rgba(255,255,255,0.25)', overflow: 'hidden' }}>
                      <View style={{ width: (((scrubRatio != null ? scrubRatio : progress)) * 100) + '%', height: '100%', backgroundColor: '#ffffff' }} />
                    </View>
                    {/* Poignée — affordance visuelle du drag (grossit pendant le scrub) */}
                    {!IS_TV && (
                      <View pointerEvents="none" style={{ position: 'absolute', left: ((scrubRatio != null ? scrubRatio : progress) * 100) + '%', top: '50%', width: scrubRatio != null ? 16 : 11, height: scrubRatio != null ? 16 : 11, marginLeft: scrubRatio != null ? -8 : -5.5, marginTop: scrubRatio != null ? -8 : -5.5, borderRadius: 8, backgroundColor: '#ffffff', shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } }} />
                    )}
                  </View>
                  <Text style={{ fontSize: IS_TV ? 18 : 11, fontWeight: '500', color: '#ffffff', minWidth: IS_TV ? 70 : 44, textAlign: 'right', fontVariant: ['tabular-nums'], letterSpacing: IS_TV ? 0.5 : 0 }}>{formatRemaining(scrubRatio != null && status.durationMillis ? scrubRatio * status.durationMillis : status.positionMillis, status.durationMillis)}</Text>
                </GlassView>
              )}
              {(progress >= 0.8 || !hasRealVideo || elapsedSec >= 60) && (
                <Animated.View style={{ transform: [{ scale: doneScale }] }}>
                  <GlassButton
                    variant="accent"
                    forceDark
                    size="lg"
                    haptic="success"
                    accessibilityLabel={isInfo ? (tr.materiel_close || tr.seance_done) : tr.seance_done}
                    onPress={() => {
                      bumpTimer();
                      Animated.sequence([
                        Animated.timing(doneScale, { toValue: 0.97, duration: 60, useNativeDriver: true }),
                        Animated.spring(doneScale, { toValue: 1, friction: 4, tension: 280, useNativeDriver: true }),
                      ]).start();
                      completedRef.current = true;
                      if (pilier?.key != null && seanceIndex != null) clearVideoResume(pilier.key, seanceIndex);
                      // Vidéo d'information : on ferme, rien n'est compté.
                      if (isInfo) { onComplete(); return; }
                      saveExerciseTime(getElapsedMinutes());
                      // Smart notifications — if the user watched ≥80% of a
                      // real video, treat as an active break and suppress the
                      // next 3h of "pause active" reminders. Theory sessions
                      // (no real video) don't qualify.
                      const lastSt = lastStatusRef.current;
                      const shouldCancel =
                        hasRealVideo
                        && lastSt
                        && lastSt.durationMillis > 0
                        && (lastSt.positionMillis / lastSt.durationMillis) >= 0.8;
                      if (shouldCancel) {
                        cancelPauseActiveNotifications('next3h').catch(function() {});
                      }
                      // Évaluation d'effort post-séance (2026-07-25) : sur
                      // iPhone on intercale l'écran « Comment c'était ? »
                      // avant onComplete — le score nourrit la charge
                      // d'entraînement Apple (iOS 18+) + nos stats locales.
                      if (!IS_TV) {
                        const effEnd = new Date();
                        effortWindowRef.current = {
                          start: new Date(effEnd.getTime() - getElapsedMinutes() * 60000),
                          end: effEnd,
                          minutes: getElapsedMinutes(),
                        };
                        setShowEffort(true);
                      } else {
                        onComplete();
                      }
                    }}
                    textStyle={{
                      fontSize: 14,
                      letterSpacing: 2,
                      textTransform: 'uppercase',
                      fontWeight: '700',
                    }}
                  >
                    {isInfo ? (tr.materiel_close || tr.seance_done) : tr.seance_done}
                  </GlassButton>
                </Animated.View>
              )}
            </View>
          </View>
        </Animated.View>
      )}

      {/* Overlay « Comment c'était ? » — évaluation d'effort post-séance.
          Scrim opaque au-dessus de tout (la vidéo est terminée) ; le blur du
          GlassView est OK ici (équivalent modal, pas de scroll). */}
      {showEffort && (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 100, backgroundColor: 'rgba(0,8,20,0.94)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 }}>
          <GlassView intensity={70} borderRadius={22} elevated contentStyle={{ width: '100%', maxWidth: 360, paddingHorizontal: 22, paddingVertical: 24 }}>
            <Text style={{ fontSize: 22, fontWeight: '800', color: '#ffffff', textAlign: 'center', letterSpacing: -0.3 }}>
              {tr.effort_title || 'Comment c\'était ?'}
            </Text>
            <Text style={{ fontSize: 13, color: 'rgba(255,255,255,0.65)', textAlign: 'center', lineHeight: 19, marginTop: 8, marginBottom: 18 }}>
              {tr.effort_sub || 'Évalue ton effort : il compte dans ta charge d\'entraînement Apple Santé.'}
            </Text>
            {[
              { score: 2, color: '#64D2FF', label: tr.effort_l1 || 'Tout en douceur' },
              { score: 5, color: '#30D158', label: tr.effort_l2 || 'Modéré' },
              { score: 7, color: '#FF9F0A', label: tr.effort_l3 || 'Soutenu' },
              { score: 9, color: '#FF453A', label: tr.effort_l4 || 'Intense' },
            ].map(function (lvl) {
              return (
                <TouchableOpacity
                  key={lvl.score}
                  onPress={function () { chooseEffort(lvl.score); }}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel={lvl.label}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 12,
                    paddingVertical: 13,
                    paddingHorizontal: 16,
                    borderRadius: 14,
                    marginBottom: 8,
                    backgroundColor: 'rgba(255,255,255,0.06)',
                    borderWidth: 1,
                    borderColor: 'rgba(255,255,255,0.14)',
                  }}
                >
                  <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: lvl.color }} />
                  <Text style={{ fontSize: 15, fontWeight: '600', color: '#ffffff', flex: 1 }}>{lvl.label}</Text>
                  {/* Jauge 1-10 discrète — repère l'échelle Apple sans la crier */}
                  <View style={{ flexDirection: 'row', gap: 3 }}>
                    {[0, 1, 2, 3].map(function (i) {
                      const lit = i < Math.ceil(lvl.score / 2.5);
                      return <View key={i} style={{ width: 4, height: 12 + i * 2, borderRadius: 2, alignSelf: 'flex-end', backgroundColor: lit ? lvl.color : 'rgba(255,255,255,0.18)' }} />;
                    })}
                  </View>
                </TouchableOpacity>
              );
            })}
            <TouchableOpacity onPress={skipEffort} activeOpacity={0.7} style={{ paddingVertical: 12, alignItems: 'center' }} accessibilityRole="button">
              <Text style={{ fontSize: 13, fontWeight: '600', color: 'rgba(255,255,255,0.5)', letterSpacing: 0.3 }}>{tr.effort_skip || 'Passer'}</Text>
            </TouchableOpacity>
          </GlassView>
        </View>
      )}
      <PreSeanceModal
        visible={showPreSeance}
        lang={lang}
        onAccept={handlePreSeanceAccept}
        onCancel={handlePreSeanceCancel}
      />
      {showWatchSheet && (
        <WatchConnectSheet
          visible
          lang={lang}
          onClose={closeWatchSheet}
          onNeverAgain={function() { dismissWatchPill(); closeWatchSheet(); }}
        />
      )}
    </View>
  );
}
