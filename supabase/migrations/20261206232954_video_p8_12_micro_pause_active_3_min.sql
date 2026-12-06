-- Vidéo « Micro-pause active : 3 min » (p8_12, Exécuter) : 2026-12-06
insert into public.video_assets (session_id, bunny_path) values
  ('p8_12', '3eb2d90a-9615-4913-8902-af87e144049e')
on conflict (session_id) do update set bunny_path = excluded.bunny_path;
