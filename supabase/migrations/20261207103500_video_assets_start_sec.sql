-- Début de lecture par vidéo (07.12.2026) : nombre de secondes à sauter au
-- début du fichier (logo d'intro des anciens montages). Le lecteur démarre
-- à cette seconde et affiche durée et progression à partir de là. 0 = rien
-- à sauter (cas des nouvelles vidéos, montées sans logo).
alter table public.video_assets add column if not exists start_sec numeric not null default 0;
grant select (session_id, created_at, location, start_sec) on public.video_assets to anon, authenticated;
