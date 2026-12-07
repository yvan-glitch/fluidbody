-- Vidéo « Softball · Libérer le dos » (p10_1, Wall Pilates, Préparer) : 2026-12-07
-- Montée sans logo d'intro (start_sec = 0). Le pilier p10 n'existe pour
-- l'instant que sur la branche iphone-duo : l'app de production l'ignore.
insert into public.video_assets (session_id, bunny_path) values
  ('p10_1', 'b6fcf5f5-51af-40d2-934a-e1b3c702d74d')
on conflict (session_id) do update set bunny_path = excluded.bunny_path;
