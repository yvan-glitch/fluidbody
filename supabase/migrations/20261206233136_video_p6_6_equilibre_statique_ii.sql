-- Vidéo « Équilibre statique II » (p6_6, Préparer) : 2026-12-06
insert into public.video_assets (session_id, bunny_path) values
  ('p6_6', '176c3e3d-41f4-49b2-9578-257fcea426c2')
on conflict (session_id) do update set bunny_path = excluded.bunny_path;
