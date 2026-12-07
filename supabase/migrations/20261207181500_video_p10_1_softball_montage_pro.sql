-- Vidéo « Softball · Libérer le dos » (p10_1, Wall Pilates) : 2026-12-07
-- Montage avec intro, zooms sur les articulations et titres (1080p).
-- Remplace ab97bd1c-ea96-4114-a534-3d979220f593 (version avec intro, sans zooms).
insert into public.video_assets (session_id, bunny_path) values
  ('p10_1', '5169757e-ce95-488e-b7cd-dd15b91bdfaa')
on conflict (session_id) do update set bunny_path = excluded.bunny_path;
