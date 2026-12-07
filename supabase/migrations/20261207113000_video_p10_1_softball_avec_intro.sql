-- Vidéo « Softball · Libérer le dos » (p10_1, Wall Pilates) : 2026-12-07
-- Nouvelle version avec l'intro parlée de Sabrina devant la séance.
-- Remplace b6fcf5f5-51af-40d2-934a-e1b3c702d74d (version sans intro).
insert into public.video_assets (session_id, bunny_path) values
  ('p10_1', 'ab97bd1c-ea96-4114-a534-3d979220f593')
on conflict (session_id) do update set bunny_path = excluded.bunny_path;
