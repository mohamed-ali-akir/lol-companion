/*
 * Ordre de pick entre alliés (onglet « Sélection », avec le conseiller de draft)
 * -----------------------------------------------------------------------------
 * Fonctions pures. Idée tirée de la vidéo de MachineLoLing « The math behind who should pick first in draft »
 * (13/11/2026) : la règle « jungle et bot d'abord » est fausse, car l'écart de sûreté entre RÔLES est faible (16 %)
 * alors qu'il est énorme entre CHAMPIONS d'un même rôle. Le champion le plus sûr doit verrouiller tôt ; le plus
 * exposé doit attendre que ses adversaires aient choisi.
 *
 * On lit les champions SURVOLÉS par ton équipe (toi compris) qui n'ont pas encore verrouillé, et leur place dans
 * l'ordre de pick restant. Avec le risque d'être contré de chacun (blindabilite.js), on cherche la paire « A pick
 * avant B, mais A est bien plus exposé que B » : si l'écart dépasse SEUIL_ECHANGE, on propose un échange de pick.
 * Aucun pseudo n'est lu : seulement des champions, des postes et des rangs. L'appli ne fait que proposer.
 */
const { ROLES, championsIndisponibles } = require("./selection.js");

const SEUIL_ECHANGE = 0.1; // échange proposé à partir de 10 points de risque en plus (tolérance : 0,24 − 0,14 = 0,0999…)
const TOLERANCE = 1e-9;

/** Clé d'un risque : le même champion n'a pas le même risque à deux postes. */
const cleRisque = (championId, role) => `${championId}|${role}`;

const listeActions = (session) =>
  session && Array.isArray(session.actions) ? session.actions.flatMap((tour) => (Array.isArray(tour) ? tour : [tour])).filter((a) => a && typeof a === "object") : [];

/**
 * Survols de ton équipe pas encore verrouillés, dans l'ordre de pick restant :
 * [{ cellId, role, championId, rang (0 = prochain pick de l'équipe), moi }].
 * Survol = champion de l'action pick en cours (pendant son tour, c'est ce qu'il survole vraiment), sinon son
 * championPickIntent (champion déclaré avant son tour). Un champion banni ou déjà
 * pris est ignoré, comme un poste inconnu.
 */
function survolsAllies(session) {
  if (!session || typeof session !== "object" || !Array.isArray(session.myTeam)) return [];
  const equipe = new Map(session.myTeam.filter((j) => j && Number.isInteger(j.cellId)).map((j) => [j.cellId, j]));
  const indisponibles = championsIndisponibles({ ...session, localPlayerCellId: -1, myTeam: [] }); // bans et picks faits (sans les survols)
  const vus = new Set();
  const survols = [];
  let rang = 0;
  for (const a of listeActions(session)) {
    if (a.type !== "pick" || a.completed === true || !equipe.has(a.actorCellId) || vus.has(a.actorCellId)) continue;
    vus.add(a.actorCellId);
    const joueur = equipe.get(a.actorCellId);
    const intention = Number.isInteger(joueur.championPickIntent) && joueur.championPickIntent > 0 ? joueur.championPickIntent : 0;
    const enCours = Number.isInteger(a.championId) && a.championId > 0 ? a.championId : 0;
    const championId = enCours || intention;
    const role = typeof joueur.assignedPosition === "string" ? joueur.assignedPosition.trim().toLowerCase() : "";
    const place = rang++;
    if (!championId || indisponibles.has(championId) || !ROLES.includes(role)) continue;
    survols.push({ cellId: a.actorCellId, role, championId, rang: place, moi: a.actorCellId === session.localPlayerCellId });
  }
  return survols;
}

/**
 * Conseil d'ordre. survols : survolsAllies ; risques : Map cleRisque(championId, role) -> risque d'être contré (0 à 1).
 * -> { survols: [... avec risque], echange: { avant, apres, ecart } | null, bon: boolean }
 *    avant = celui qui devrait verrouiller d'abord (le plus sûr), apres = celui qui devrait attendre.
 *    bon = au moins 2 survols comparables et aucun échange utile. Sans 2 survols comparables : null.
 */
function conseilOrdre(survols, risques) {
  const comparables = (Array.isArray(survols) ? survols : [])
    .map((s) => ({ ...s, risque: risques instanceof Map ? risques.get(cleRisque(s.championId, s.role)) : undefined }))
    .filter((s) => Number.isFinite(s.risque) && s.risque >= 0 && s.risque <= 1)
    .sort((a, b) => a.rang - b.rang);
  if (comparables.length < 2) return null;
  let echange = null;
  for (let i = 0; i < comparables.length; i++) {
    for (let j = i + 1; j < comparables.length; j++) {
      const tot = comparables[i];
      const tard = comparables[j];
      const ecart = tot.risque - tard.risque;
      if (ecart >= SEUIL_ECHANGE - TOLERANCE && (!echange || ecart > echange.ecart)) echange = { avant: tard, apres: tot, ecart };
    }
  }
  return { survols: comparables, echange, bon: echange === null };
}

module.exports = { SEUIL_ECHANGE, cleRisque, survolsAllies, conseilOrdre };
