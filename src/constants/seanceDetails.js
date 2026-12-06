// Détail des séances (06.12.2026) : description courte et exercices clés,
// repris tels quels des plans de vidéos de Sabrina du 04.12.2026.
// Index = index de la séance dans SEANCES_FR (ne jamais renuméroter).
// En français uniquement pour l'instant : en anglais, rien n'est affiché
// (traduction à faire valider avant de l'ajouter).
//
// Wall Pilates, séance 15 : la fin de la liste d'exercices est coupée dans le
// PDF reçu (page 4 manquante), d'où « retour au calme » sans précision.

const D = {
  p10: [
    ["Prendre contact avec le mur et retrouver son alignement.", ["Dos au mur : talons, sacrum, omoplates, tête", "Respiration latérale", "Glissés de bras en ailes", "Roulé de tête"]],
    ["La balle masse et mobilise le dos contre le mur.", ["Balle entre dos et mur, petits squats pour la rouler le long de la colonne", "Balle sous les omoplates, bras en ailes", "Balle au sacrum, bascule du bassin"]],
    ["Mobiliser la colonne vertèbre par vertèbre, en flexion et en rotation.", ["Roll-down dos au mur", "Chat-vache debout, mains au mur", "Open book debout, de côté au mur"]],
    ["Ouvrir les côtés et la cage thoracique avec la balle au flanc.", ["Balle entre flanc et mur, inclinaison latérale", "Bras au-dessus de la tête glissé au mur", "Respiration dans la côte ouverte"]],
    ["Au sol, fesses près du mur : relâcher et allonger toute la jambe.", ["Jambes au mur, respiration", "Ouverture en V (adducteurs)", "Une jambe au mur, l'autre descend (ischios)", "Flex-pointe, pieds au mur"]],
    ["La chaise au mur, déclinée pour des genoux forts et stables.", ["Chaise au mur (wall sit)", "Chaise avec talons levés", "Chaise avec softball entre les genoux", "Extension d'une jambe en chaise"]],
    ["La balle guide la colonne et active le centre.", ["Balle au bas du dos, petits squats au mur", "Au sol, pont pieds au mur avec balle entre les genoux", "Roll-up assis, balle dans les mains"]],
    ["Au sol, un pied au mur : pousser, tenir, allonger.", ["Pont sur une jambe, pied au mur", "Poussée isométrique du pied dans le mur", "Single leg stretch avec pied d'appui au mur"]],
    ["Au sol, pieds au mur : articuler la colonne dans les deux sens.", ["Pont articulé, pieds au mur", "Pont avec rotation du bassin", "Jambes au mur, roulé du bassin"]],
    ["Le gainage latéral, avec le mur comme appui et comme repère.", ["Planche latérale, pied au mur", "Allongé sur le côté, élévation de jambe le long du mur", "Inclinaison latérale debout avec résistance au mur"]],
    ["Plus de charge et d'endurance pour les cuisses, avec le mur comme appui.", ["Chaise au mur avec pulsations", "Fente bulgare, pied arrière au mur", "Montée sur pointes en chaise"]],
    ["Les 4 directions de la colonne enchaînées au mur.", ["Flexion (roll-down)", "Extension debout, mains au mur", "Inclinaison latérale", "Rotation de côté au mur"]],
    ["Ischios, fessiers et dos travaillent ensemble, au sol.", ["Pont sur une jambe, pieds au mur", "Marche des pieds au mur en pont", "Jambe tendue au mur, élongation active"]],
    ["Un circuit qui alterne debout et au sol, sans pause longue.", ["Chaise", "Planche latérale", "Pont", "Roll-down", "Fente, en 3 tours"]],
    ["La séance signature : tout le programme en un seul flow.", ["Softball au dos", "Latéral", "Quadriceps", "Jambe au mur", "Colonne complète", "Retour au calme"]],
  ],
  p11: [
    ["S'installer sur la chaise et réveiller tout le corps.", ["Assise sur les ischions, pieds parallèles", "Respiration latérale", "Roulés d'épaules", "Flex-pointe et cercles de chevilles"]],
    ["Mobiliser la colonne dans toutes les directions, sans quitter la chaise.", ["Bascule du bassin assis", "Chat-vache assis", "Inclinaison latérale (sirène assise)", "Rotation, main sur le dossier"]],
    ["La balle aide à trouver le plancher pelvien, les adducteurs et le centre.", ["Balle entre les genoux, serrer en expirant", "Balle dans le dos contre le dossier, bascule du bassin", "Passer la balle autour du buste"]],
    ["Debout derrière la chaise, mains sur le dossier : stabilité et alignement.", ["Montées sur pointes", "Équilibre sur une jambe", "Cercles de jambe", "Transfert du poids avant-arrière"]],
    ["La chaise comme support pour allonger les grandes chaînes.", ["Ischios, talon sur l'assise", "Fléchisseurs de hanche en fente, main sur le dossier", "Pectoraux", "Flexion avant, mains sur le dossier"]],
    ["Assise droite : des bras toniques sans tension dans la nuque.", ["Élévations frontales et latérales", "Biceps", "Triceps penché en avant", "Développé au-dessus de la tête", "Ouverture des bras (chest expansion)"]],
    ["Renforcer le haut du dos pour une posture ouverte.", ["Tirage (rowing), élastique autour des pieds", "Écartés de bras (pull apart)", "Y-T-W assis penché", "Extension thoracique"]],
    ["Un centre fort, assis au bord de la chaise.", ["Roll-back assis", "Relevés de genoux alternés", "Rotation des obliques avec balle", "Balle entre les genoux, gainage assis"]],
    ["Des cuisses fortes pour se lever et marcher avec aisance.", ["Assis-debout lent", "Extension de jambe assis avec élastique", "Demi-squat au-dessus de l'assise, tenu", "Squat avec balle entre les genoux"]],
    ["Bras, dos et centre ensemble pour se tenir droite.", ["Rowing + extension", "Développé avec roll-back", "Rotation du buste bras tendus", "Respiration en position haute"]],
    ["L'équilibre sur une jambe, en lâchant peu à peu le dossier.", ["Fente arrière, main légère sur le dossier", "Équilibre sur une jambe sans appui", "Jambe tendue en arrière + bras en avant (arabesque) avec petits poids"]],
    ["Le haut du corps travaille avec les abdominaux en continu.", ["Rowing en roll-back", "Développé avec rotation", "Y-T-W tenus", "Ouverture des bras en extension"]],
    ["Quadriceps, fessiers et ischios au maximum, la chaise contre le mur.", ["Assis-debout sur une jambe, avec aide", "Fente bulgare, pied arrière sur l'assise", "Au sol, pont pieds sur l'assise avec balle entre les genoux"]],
    ["Un circuit qui alterne assis, debout et au sol.", ["Assis-debout", "Rowing", "Roll-back", "Équilibre", "Pont, en 3 tours"]],
    ["La séance signature : tout le programme en un seul flow.", ["Colonne assise", "Bras et dos", "Abdominaux", "Quadriceps", "Équilibre", "Étirements de retour au calme"]],
  ],
};

// Renvoie { desc, exercices } ou null s'il n'y a rien à montrer.
export function getSeanceDetails(pilierKey, idx, lang) {
  if ((lang || 'fr') !== 'fr') return null;
  const row = D[pilierKey] && D[pilierKey][idx];
  if (!row) return null;
  return { desc: row[0], exercices: row[1] };
}
