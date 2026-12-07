/*
 * Blindabilité : risque d'être contré quand on choisit tôt (conseiller de draft, draft.js)
 * -----------------------------------------------------------------------------------------
 * Fonctions pures (aucun appel à Internet). Idée tirée des vidéos de MachineLoLing « The math behind champion
 * blindability » et « … who should pick first in draft » (octobre-novembre 2026), adaptée aux données de Lolalytics.
 *
 * Un champion est « blindable » (sûr à choisir en premier) quand ses résultats varient PEU d'un adversaire à l'autre,
 * quelle que soit sa force moyenne. On mesure donc l'ÉCART-TYPE de ses matchups, rôle adverse par rôle adverse :
 *  - chaque matchup i donne d_i, le « delta 2 » de Lolalytics (effet du duel, déjà corrigé du niveau des deux
 *    champions), p_i (son taux de victoire), n_i (parties) et w_i (popularité de l'adversaire : poids) ;
 *  - σ²_observé = Σ w_i (d_i − μ)² / Σ w_i, avec μ la moyenne pondérée ;
 *  - une partie du σ observé n'est que du hasard : un taux mesuré sur n parties varie de p(1 − p) / n (loi
 *    binomiale). On le retire : σ²_vrai = σ²_observé − Σ w_i p_i (1 − p_i) / n_i / Σ w_i (jamais négatif) ;
 *  - risque d'un rôle = part des matchups sous −2 % si les deltas suivent une loi normale N(μ, σ_vrai) ;
 *    risque total sur les rôles adverses pas encore choisis = 1 − Π (1 − risque du rôle).
 * Effet sur le score : si l'adversaire d'un rôle choisit, parmi 3 champions qu'il joue, celui qui te contre le mieux,
 * il gagne en moyenne σ_vrai × E[max de 3 lois normales] = σ_vrai × 3 / (2 √π) ≈ 0,846 σ_vrai. Seule une partie des
 * joueurs contre-choisit vraiment (PART_CONTREPICK). Le malus est ensuite CENTRÉ (médiane des candidats lus : un champion
 * plus sûr que la plupart gagne des points, un plus exposé en perd) et borné à ± EFFET_MAX.
 * Vérifié sur les vraies pages le 07/12/2026 (milieu contre milieu) : σ_vrai d'Ahri 1,35 %, risque 8 % ; Yasuo
 * 2,53 %, risque 21 % (la vidéo trouvait 1,1 % et 2,2 %).
 */

const ROLES = ["top", "jungle", "middle", "bottom", "utility"]; // rôles du client (comme selection.js)

const SEUIL_COUNTER = -0.02; // un matchup est un « counter » sous −2 points (seuil de la vidéo)
const LIGNES_MIN = 5; // moins de 5 matchups lisibles pour un rôle : écart inconnu
const DELTA_MAX = 0.5; // un delta au-delà de ± 50 points est une donnée abîmée
const ESPERANCE_MAX_3 = 3 / (2 * Math.sqrt(Math.PI)); // E[max de 3 lois N(0, 1)] ≈ 0,846
const PART_CONTREPICK = 0.5; // part des joueurs qui contre-choisissent vraiment
const EFFET_MAX = 0.03; // effet borné à ± 3 points sur le score
const LECTURES_MAX = 10; // pages de candidats lues au plus par draft (accord du propriétaire, 07/12/2026)
const LECTURES_SIMULTANEES = 3;

/** Fonction de répartition de la loi normale centrée réduite (Abramowitz et Stegun 7.1.26, erreur < 2e-7). */
function repartitionNormale(x) {
  if (!Number.isFinite(x)) return x > 0 ? 1 : 0;
  const z = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * z);
  const polynome = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const erf = 1 - polynome * Math.exp(-z * z);
  return x >= 0 ? (1 + erf) / 2 : (1 - erf) / 2;
}

/**
 * Lignes de matchups [{ delta, victoire, parties, poids }] (fractions) -> { moyenne, ecart, lignes } ou null
 * (moins de LIGNES_MIN lignes valides). ecart = σ_vrai, débruité. Les lignes abîmées sont ignorées.
 */
function ecartVrai(lignes) {
  const valides = (Array.isArray(lignes) ? lignes : []).filter(
    (l) =>
      l &&
      Number.isFinite(l.delta) &&
      Math.abs(l.delta) <= DELTA_MAX &&
      Number.isFinite(l.victoire) &&
      l.victoire >= 0 &&
      l.victoire <= 1 &&
      Number.isFinite(l.parties) &&
      l.parties > 0 &&
      Number.isFinite(l.poids) &&
      l.poids >= 0
  );
  if (valides.length < LIGNES_MIN) return null;
  const sansPoids = valides.every((l) => l.poids === 0);
  const poids = (l) => (sansPoids ? 1 : l.poids);
  const total = valides.reduce((s, l) => s + poids(l), 0);
  const moyenne = valides.reduce((s, l) => s + poids(l) * l.delta, 0) / total;
  const observee = valides.reduce((s, l) => s + poids(l) * (l.delta - moyenne) ** 2, 0) / total;
  const bruit = valides.reduce((s, l) => s + (poids(l) * l.victoire * (1 - l.victoire)) / l.parties, 0) / total;
  return { moyenne, ecart: Math.sqrt(Math.max(0, observee - bruit)), lignes: valides.length };
}

/** Risque qu'un matchup de ce rôle soit un counter (sous −2 points) : queue de N(moyenne, ecart). */
function risqueRole({ moyenne, ecart }) {
  if (!Number.isFinite(moyenne)) return 0;
  if (!(ecart > 0)) return moyenne < SEUIL_COUNTER ? 1 : 0;
  return repartitionNormale((SEUIL_COUNTER - moyenne) / ecart);
}

/**
 * Rôles adverses pas encore choisis : les 5 rôles moins ceux des adversaires verrouillés (déduits de leur voie
 * habituelle, null si inconnue). 5 adversaires verrouillés : aucun.
 */
function rolesRestants(rolesAdverses) {
  const liste = Array.isArray(rolesAdverses) ? rolesAdverses : [];
  if (liste.length >= ROLES.length) return [];
  const pris = new Set(liste.filter((r) => ROLES.includes(r)));
  return ROLES.filter((r) => !pris.has(r));
}

/**
 * Profil d'un candidat : tables = Map rôle adverse -> lignes de matchups ; restants = rôles adverses à venir.
 * -> { risque (0 à 1), malus (fraction), roles (rôles lus) }, ou null si aucun rôle restant n'est lisible.
 * Un rôle illisible est remplacé par la moyenne des rôles lus (sinon un candidat aux données trouées serait avantagé) :
 * malus × (rôles à venir / rôles lus), et probabilité de ne pas être contré élevée à la même puissance.
 */
function profilBlind(tables, restants) {
  const roles = Array.isArray(restants) ? restants : [];
  if (roles.length === 0) return { risque: 0, malus: 0, roles: 0 };
  let sur = 1;
  let somme = 0;
  let lus = 0;
  for (const role of roles) {
    const e = tables && typeof tables.get === "function" ? ecartVrai(tables.get(role)) : null;
    if (!e) continue;
    sur *= 1 - risqueRole(e);
    somme += e.ecart;
    lus += 1;
  }
  if (lus === 0) return null;
  const extrapolation = roles.length / lus; // rôles illisibles : comme la moyenne des rôles lus (risque et malus)
  const malus = PART_CONTREPICK * ESPERANCE_MAX_3 * somme * extrapolation;
  return { risque: 1 - sur ** extrapolation, malus, roles: lus };
}

/**
 * Profils (Map id -> profil) -> Map id -> { effet, risque } : malus centré sur la MÉDIANE, borné à ± EFFET_MAX.
 * Médiane et pas moyenne : un seul champion très exposé (Yasuo) ferait sinon monter tous les autres, et un candidat
 * dont la page n'a pas pu être lue (effet 0) serait doublé par des champions ni plus ni moins sûrs que lui.
 */
function effetsBlind(profils) {
  const valeurs = [...(profils instanceof Map ? profils : new Map())].filter(([, p]) => p && Number.isFinite(p.malus) && Number.isFinite(p.risque));
  const effets = new Map();
  if (valeurs.length === 0) return effets;
  const tries = valeurs.map(([, p]) => p.malus).sort((a, b) => a - b);
  const milieu = Math.floor(tries.length / 2);
  const mediane = tries.length % 2 ? tries[milieu] : (tries[milieu - 1] + tries[milieu]) / 2;
  for (const [id, p] of valeurs) {
    effets.set(id, { effet: Math.max(-EFFET_MAX, Math.min(EFFET_MAX, mediane - p.malus)), risque: p.risque });
  }
  return effets;
}

/**
 * Candidats dont il faut lire la page : ceux qui peuvent encore entrer dans les `places` premiers une fois l'effet
 * ajouté. Un candidat gagne au plus EFFET_MAX et le dernier retenu perd au plus EFFET_MAX : on garde les scores
 * ≥ (score du dernier retenu − 2 × EFFET_MAX), au plus `max`. propositions : triées, meilleur d'abord.
 */
function candidatsALire(propositions, { places = 5, max = LECTURES_MAX } = {}) {
  const liste = Array.isArray(propositions) ? propositions.filter((p) => p && Number.isFinite(p.score)) : [];
  if (liste.length === 0) return [];
  const seuil = liste[Math.min(places, liste.length) - 1].score - 2 * EFFET_MAX;
  return liste
    .filter((p) => p.score >= seuil)
    .slice(0, max)
    .map((p) => p.id);
}

/**
 * File d'attente : executer(tache) lance la tâche quand moins de `max` tâches tournent, sinon l'ajoute à la file.
 * Partagée par tout le conseiller (draft.js) : même si la draft change trois fois de suite, jamais plus de `max`
 * pages lues en même temps. Renvoie la promesse du résultat de la tâche.
 */
function creerFile(max = LECTURES_SIMULTANEES) {
  let enCours = 0;
  const attente = [];
  const suivante = () => {
    if (enCours >= max || attente.length === 0) return;
    const { tache, ok, ko } = attente.shift();
    enCours += 1;
    Promise.resolve()
      .then(tache)
      .then(ok, ko)
      .finally(() => {
        enCours -= 1;
        suivante();
      });
  };
  return {
    executer: (tache) =>
      new Promise((ok, ko) => {
        attente.push({ tache, ok, ko });
        suivante();
      }),
  };
}

module.exports = {
  ROLES,
  SEUIL_COUNTER,
  LIGNES_MIN,
  ESPERANCE_MAX_3,
  PART_CONTREPICK,
  EFFET_MAX,
  LECTURES_MAX,
  LECTURES_SIMULTANEES,
  repartitionNormale,
  ecartVrai,
  risqueRole,
  rolesRestants,
  profilBlind,
  effetsBlind,
  candidatsALire,
  creerFile,
};
