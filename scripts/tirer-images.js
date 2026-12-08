#!/usr/bin/env node
/**
 * scripts/tirer-images.js  (08.12.2026)
 *
 * Tire des images fixes en pleine qualité (variante HLS la plus haute, 1080p)
 * depuis les vidéos Bunny, pour servir de photos de piliers dans l'app.
 * Rien n'est publié : les fichiers vont dans planches/choix/<id>_<secondes>.jpg.
 *
 * Usage : node scripts/tirer-images.js p3_16=794 p7_7=189 ...
 * Mêmes variables et prérequis que sync-thumbnails.js (.env, ffmpeg).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { createClient } = require('@supabase/supabase-js');

// --- .env minimal ----------------------------------------------------------
for (const f of ['.env', '.env.local']) {
  const p = path.join(__dirname, '..', f);
  if (!fs.existsSync(p)) continue;
  for (const line of fs.readFileSync(p, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
}

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const val = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
const ONLY = (val('--only') || '').split(',').map((s) => s.trim()).filter(Boolean);
const SETS = [];
args.forEach((a, i) => { if (a === '--set' && args[i + 1]) SETS.push(args[i + 1]); });
const FORCE = flag('--force');
const DRY = flag('--dry-run');

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.EXPO_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const TOKEN_KEY = process.env.BUNNY_TOKEN_KEY;
const HOST = process.env.BUNNY_PULL_ZONE_HOST;
const missing = Object.entries({ SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY, BUNNY_TOKEN_KEY: TOKEN_KEY, BUNNY_PULL_ZONE_HOST: HOST })
  .filter(([, v]) => !v).map(([k]) => k);
if (missing.length) {
  console.error('Variables manquantes : ' + missing.join(', '));
  process.exit(1);
}


const supabase = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

// Même algorithme que supabase/functions/sign-video-url (Bunny Token Auth SHA-256).
function signBunny(p, ttl = 900) {
  const expires = Math.floor(Date.now() / 1000) + ttl;
  const token = crypto.createHash('sha256').update(TOKEN_KEY + p + expires).digest('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `https://${HOST}${p}?token=${token}&expires=${expires}`;
}

function grabFrame(url, t, outFile) {
  execFileSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', url, '-frames:v', '1', '-vf', "scale='min(2560,iw)':-2", '-q:v', '2', '-y', outFile]);
}

// Meilleure source : le flux HLS de Bunny contient souvent du 1080p ou plus,
// alors que le MP4 de repli s'arrête à 720p. Le jeton Bunny ne vaut que pour un
// chemin exact, donc on signe chaque fichier : playlist maître, playlist de la
// variante la plus haute, puis le seul segment qui contient l'instant voulu.
// Renvoie { file, offset, height } ou null (on retombe alors sur le MP4 720p).
async function fetchSigned(p, asText) {
  const res = await fetch(signBunny(p));
  if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + p);
  return asText ? res.text() : Buffer.from(await res.arrayBuffer());
}
async function bestHlsSegment(guid, t, tmpDir, id) {
  try {
    const master = await fetchSigned(`/${guid}/playlist.m3u8`, true);
    const lines = master.split(/\r?\n/);
    let best = null;
    for (let i = 0; i < lines.length; i++) {
      const m = /^#EXT-X-STREAM-INF:.*RESOLUTION=(\d+)x(\d+)/.exec(lines[i]);
      if (!m) continue;
      let j = i + 1;
      while (j < lines.length && (!lines[j].trim() || lines[j].startsWith('#'))) j++;
      const uri = (lines[j] || '').trim();
      if (!uri || /^https?:/.test(uri)) continue;
      const h = parseInt(m[2], 10);
      if (!best || h > best.height) best = { height: h, uri: uri.split('?')[0] };
    }
    if (!best || best.height <= 720) return null;
    const dir = best.uri.includes('/') ? best.uri.slice(0, best.uri.lastIndexOf('/') + 1) : '';
    const variant = await fetchSigned(`/${guid}/${best.uri}`, true);
    const vl = variant.split(/\r?\n/);
    if (vl.some((l) => l.startsWith('#EXT-X-KEY') && !/METHOD=NONE/.test(l))) return null; // flux chiffré
    let acc = 0;
    let init = null;
    for (let i = 0; i < vl.length; i++) {
      const mi = /^#EXT-X-MAP:.*URI="([^"]+)"/.exec(vl[i]);
      if (mi) init = mi[1].split('?')[0];
      const m = /^#EXTINF:([\d.]+)/.exec(vl[i]);
      if (!m) continue;
      const dur = parseFloat(m[1]);
      let j = i + 1;
      while (j < vl.length && (!vl[j].trim() || vl[j].startsWith('#'))) j++;
      const seg = (vl[j] || '').trim().split('?')[0];
      if (seg && !/^https?:/.test(seg) && t < acc + dur) {
        let buf = await fetchSigned(`/${guid}/${dir}${seg}`, false);
        if (init) buf = Buffer.concat([await fetchSigned(`/${guid}/${dir}${init}`, false), buf]);
        const file = path.join(tmpDir, id + '-seg' + (path.extname(seg) || '.ts'));
        fs.writeFileSync(file, buf);
        return { file: file, offset: Math.max(0, t - acc), height: best.height };
      }
      acc += dur;
    }
    return null;
  } catch (e) {
    return null;
  }
}


(async () => {
  const wants = process.argv.slice(2).map((a) => a.split('=')).filter((p) => p.length === 2 && isFinite(parseFloat(p[1])));
  if (!wants.length) { console.error('Usage : node scripts/tirer-images.js p3_16=794 p7_7=189'); process.exit(1); }
  const ids = Array.from(new Set(wants.map((w) => w[0])));
  const { data, error } = await supabase.from('video_assets').select('session_id, bunny_path').in('session_id', ids);
  if (error) { console.error(error.message); process.exit(1); }
  const byId = {}; (data || []).forEach((r) => { byId[r.session_id] = r.bunny_path; });
  const outDir = path.join(__dirname, '..', 'planches', 'choix');
  fs.mkdirSync(outDir, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-img-'));
  for (const [id, raw] of wants) {
    const t = parseFloat(raw);
    const bp = byId[id];
    if (!bp) { console.error('  ✗ ' + id + ' : vidéo inconnue'); continue; }
    const guid = String(bp).replace(/^\/+|\/+$/g, '');
    const out = path.join(outDir, id + '_' + Math.round(t) + '.jpg');
    try {
      let src = '720p';
      const hls = await bestHlsSegment(guid, t, tmp, id + '_' + Math.round(t));
      let done = false;
      if (hls) { try { grabFrame(hls.file, hls.offset.toFixed(2), out); done = fs.existsSync(out) && fs.statSync(out).size > 0; if (done) src = hls.height + 'p'; } catch (e) { done = false; } }
      if (!done) grabFrame(signBunny(`/${guid}/play_720p.mp4`), t, out);
      console.log('  ✓ ' + id + ' à ' + t + ' s (' + src + ') → planches/choix/' + path.basename(out));
    } catch (e) { console.error('  ✗ ' + id + ' : ' + (e.message || e)); }
  }
  fs.rmSync(tmp, { recursive: true, force: true });
})();
