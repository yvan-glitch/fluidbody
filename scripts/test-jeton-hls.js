// Test des jetons « dossier » Bunny pour la lecture HLS (1080p). N'affiche que des
// codes HTTP et les résolutions, jamais la clé ni les jetons.
// Usage : node scripts/test-jeton-hls.js [GUID Bunny]
const fs=require('fs'),crypto=require('crypto');
const env={};for(const l of fs.readFileSync(require('path').join(__dirname,'..','.env'),'utf8').split('\n')){const m=l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);if(m)env[m[1]]=m[2].replace(/^['"]|['"]$/g,'');}
const KEY=env.BUNNY_TOKEN_KEY,HOST=env.BUNNY_PULL_ZONE_HOST,guid=(process.argv[2]||'2b1444cd-8a78-4abd-8bd9-0613289efdd5');
const b64=(b)=>b.toString('base64').replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const exp=Math.floor(Date.now()/1000)+900,dir='/'+guid+'/';
const variants={
 legacy_sha256: b64(crypto.createHash('sha256').update(KEY+dir+exp+'token_path='+dir).digest()),
 hs256: 'HS256-'+b64(crypto.createHmac('sha256',KEY).update(dir+exp+'token_path='+dir).digest()),
};
(async()=>{
 for(const [name,tok] of Object.entries(variants)){
  const base=`https://${HOST}/bcdn_token=${tok}&expires=${exp}&token_path=${encodeURIComponent(dir)}`;
  try{
   const r=await fetch(base+dir+'playlist.m3u8');const t=r.ok?await r.text():'';
   const subs=t.split(/\r?\n/).filter(l=>l&&!l.startsWith('#'));
   const res=(t.match(/RESOLUTION=\d+x\d+/g)||[]).map(x=>x.split('=')[1]).join(' ');
   let s2='-',s3='-';
   if(subs[0]){const sub=subs[subs.length-1];const r2=await fetch(base+dir+sub);s2=r2.status;const t2=r2.ok?await r2.text():'';const seg=t2.split(/\r?\n/).filter(l=>l&&!l.startsWith('#'))[0];
     if(seg){const d2=sub.includes('/')?sub.slice(0,sub.lastIndexOf('/')+1):'';const r3=await fetch(base+dir+d2+seg,{method:'HEAD'});s3=r3.status;}}
   console.log(name,'playlist',r.status,'| variantes:',res||'-','| sous-playlist',s2,'| segment',s3);
  }catch(e){console.log(name,'erreur réseau',e.message);}
 }
})();
