-- Logo d'intro des anciens montages (07.12.2026). Mesuré sur « Roll up
-- explication » : logo FluidBody plein écran jusqu'à 1,0 s, puis fondu vers la
-- vidéo, image propre à 1,5 s. Le lecteur démarre donc à 1,5 s pour toutes les
-- vidéos montées avec ce logo. Exclues : p10_1 (remontée sans logo) et
-- materiel_0 (vidéo d'information, non concernée par le lecteur).
-- Si une vidéo a une intro de durée différente, corriger sa ligne seule.
update public.video_assets set start_sec = 1.5
where session_id not in ('p10_1', 'materiel_0') and start_sec = 0;
