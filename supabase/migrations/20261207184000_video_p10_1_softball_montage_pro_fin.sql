-- Vidéo « Softball · Libérer le dos » (p10_1, Wall Pilates) : 2026-12-07
-- Montage avec zooms et titres, fin corrigée (le fondu ne coupe plus la
-- dernière phrase). Remplace 5169757e-ce95-488e-b7cd-dd15b91bdfaa.
insert into public.video_assets (session_id, bunny_path) values
  ('p10_1', '2b1444cd-8a78-4abd-8bd9-0613289efdd5')
on conflict (session_id) do update set bunny_path = excluded.bunny_path;
