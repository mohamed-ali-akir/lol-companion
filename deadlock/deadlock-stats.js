/*
 * Mode Deadlock : calculs (fonctions pures, testées dans test/deadlock-stats.test.js)
 * -----------------------------------------------------------------------------------
 * Tourne dans le processus principal (Node). Aucun accès au réseau ni aux fichiers ici : les réponses de
 * deadlock-api.com (deadlock-api.js) et les sessions de jeu (deadlock-donnees.js) arrivent déjà lues.
 *
 * Règle pour toutes les lectures : TOLÉRANTES. L'API est faite par la communauté et Deadlock est en bêta (héros, objets
 * et champs changent souvent) : une ligne abîmée ou un champ manquant est ignoré, jamais une erreur qui casse l'onglet.
 *
 * Formats vérifiés le 27/10/2026 (api.deadlock-api.com) :
 *  - /v1/assets/heroes : [{ id, name, player_selectable, disabled, in_development, ... }] ;
 *  - /v1/assets/items : [{ id, name, type: "upgrade" | "weapon" | "ability", item_slot_type: "weapon" | "vitality" |
 *    "spirit", item_tier, cost, shopable, disabled }] ;
 *  - /v1/assets/ranks : [{ tier, name }] (0 Obscurus ... 11 Eternus) ; « badge » = rang * 10 + sous-rang ;
 *  - /v1/players/{id}/match-history : [{ match_id, hero_id, start_time (s), match_duration_s, player_team,
 *    match_result (équipe gagnante), player_kills, player_deaths, player_assists, net_worth, last_hits, game_mode,
 *    match_mode, abandoned_time_s }] ;
 *  - /v1/players/hero-stats : [{ hero_id, matches_played, wins, kills, deaths, assists, time_played (s),
 *    last_played (s), networth_per_min, accuracy }] ;
 *  - /v1/analytics/hero-stats : [{ hero_id, wins, losses, matches }] ;
 *  - /v1/analytics/item-stats : [{ item_id, wins, losses, matches, players, avg_buy_time_s }] ;
 *  - /v1/analytics/hero-counter-stats : [{ hero_id, enemy_hero_id, wins, matches_played }].
 */
const { DEADLOCK } = require("../lol/donnees-jeu.js");
const { scorePrudent } = require("../appli/statistiques.js");

const entier = (n) => (Number.isFinite(n) ? Math.round(n) : null);
const positif = (n) => (Number.isFinite(n) && n >= 0 ? n : null);
const liste = (brut) => (Array.isArray(brut) ? brut.filter((x) => x && typeof x === "object") : []);
const texte = (s) => (typeof s === "string" && s.trim() ? s.trim() : null);

// --- Référentiels (héros, objets, rangs) -----------------------------------------------------------------------

/**
 * Héros jouables : Map id -> { id, nom } (les héros en développement ou désactivés sont écartés).
 * tous : garde aussi ceux-là, pour mettre un nom sur un héros vu dans une partie (31/10/2026 : Violet, encore marqué
 * « en développement » par le site, est déjà joué).
 */
function normaliserHeros(brut, { tous = false } = {}) {
  const heros = new Map();
  for (const h of liste(brut)) {
    const nom = texte(h.name);
    if (!Number.isInteger(h.id) || h.id <= 0 || !nom) continue;
    if (!tous && (h.player_selectable === false || h.disabled === true || h.in_development === true)) continue;
    heros.set(h.id, { id: h.id, nom });
  }
  return heros;
}

const EMPLACEMENTS = { weapon: "arme", vitality: "vitalite", spirit: "esprit" };

/** Objets de la boutique : Map id -> { id, nom, emplacement ("arme" | "vitalite" | "esprit"), palier, prix }. */
function normaliserObjets(brut) {
  const objets = new Map();
  for (const o of liste(brut)) {
    const nom = texte(o.name);
    if (o.type !== "upgrade" || !Number.isInteger(o.id) || !nom || o.disabled === true || o.shopable === false) continue;
    objets.set(o.id, {
      id: o.id,
      nom,
      emplacement: Object.hasOwn(EMPLACEMENTS, o.item_slot_type) ? EMPLACEMENTS[o.item_slot_type] : null, // hasOwn : « constructor » venu du site n'est pas un emplacement
      palier: Number.isInteger(o.item_tier) ? o.item_tier : null,
      prix: positif(o.cost),
    });
  }
  return objets;
}

/** Rangs : [{ rang, nom }] du plus bas au plus haut (pour le filtre de niveau). */
function normaliserRangs(brut) {
  return liste(brut)
    .filter((r) => Number.isInteger(r.tier) && r.tier >= 0 && texte(r.name))
    .map((r) => ({ rang: r.tier, nom: texte(r.name) }))
    .sort((a, b) => a.rang - b.rang);
}

/** Rang choisi dans l'onglet (0 à 11) -> « badge » minimal de l'API (rang * 10), ou null pour tous les niveaux. */
const badgeMinimal = (rang) => (Number.isInteger(rang) && rang > 0 && rang <= 11 ? rang * 10 : null);

// --- Tes parties --------------------------------------------------------------------------------------------------

/** Type de partie lisible : « Street Brawl », « Classée », « Normale »... */
function typePartie(gameMode, matchMode) {
  if (DEADLOCK.modesJeu[gameMode] === "street_brawl") return "Street Brawl";
  // Object.hasOwn : match_mode vient du site, « constructor » ne doit pas rendre la fonction héritée d'Object.
  return Object.hasOwn(DEADLOCK.typesPartie, matchMode) ? DEADLOCK.typesPartie[matchMode] : "Autre";
}

/** Une ligne de l'historique de l'API -> partie, ou null si elle est inutilisable. */
function partieDepuisApi(e) {
  if (!e || typeof e !== "object") return null;
  if (!Number.isFinite(e.match_id) || !Number.isInteger(e.hero_id) || !Number.isFinite(e.start_time)) return null;
  const equipe = entier(e.player_team);
  const gagnante = entier(e.match_result);
  return {
    id: e.match_id,
    heroId: e.hero_id,
    debut: e.start_time * 1000, // millisecondes, comme les dates de l'appli
    dureeS: positif(e.match_duration_s),
    victoire: equipe !== null && gagnante !== null ? equipe === gagnante : null,
    eliminations: positif(e.player_kills),
    morts: positif(e.player_deaths),
    assistances: positif(e.player_assists),
    ames: positif(e.net_worth), // « âmes » : l'argent de Deadlock
    derniersCoups: positif(e.last_hits),
    type: typePartie(e.game_mode, e.match_mode),
    abandon: Number.isFinite(e.abandoned_time_s) && e.abandoned_time_s > 0,
  };
}

/** Historique de l'API -> parties lisibles, de la plus récente à la plus ancienne, sans doublons. */
function partiesDepuisApi(brut) {
  const vues = new Set();
  const parties = [];
  for (const p of liste(brut).map(partieDepuisApi)) {
    if (!p || vues.has(p.id)) continue;
    vues.add(p.id);
    parties.push(p);
  }
  return parties.sort((a, b) => b.debut - a.debut);
}

const ratio = (a, b) => (b > 0 ? a / b : null);

/**
 * Résumé pour l'Accueil Deadlock : { nombre, victoires, tauxVictoire, kda, dernieres, parHeros }.
 *  - kda : (éliminations + assistances) / morts, sur les parties où ces chiffres sont connus (morts 0 -> compté 1) ;
 *  - parHeros : [{ heroId, nom, parties, victoires, tauxVictoire }] du plus joué au moins joué ;
 *  - dernieres : les `combien` dernières parties, avec le nom du héros.
 */
function resumeParties(parties, heros = new Map(), { combien = 20 } = {}) {
  const toutes = Array.isArray(parties) ? parties.filter(Boolean) : [];
  const nom = (id) => (heros.get(id) || {}).nom || `Héros n° ${id}`;
  const connues = toutes.filter((p) => p.victoire !== null);
  const victoires = connues.filter((p) => p.victoire).length;
  const avecKda = toutes.filter((p) => p.eliminations !== null && p.morts !== null && p.assistances !== null);
  const somme = (cle) => avecKda.reduce((s, p) => s + p[cle], 0);
  const morts = avecKda.reduce((s, p) => s + Math.max(1, p.morts), 0);
  const parHeros = new Map();
  for (const p of connues) {
    const h = parHeros.get(p.heroId) || { heroId: p.heroId, nom: nom(p.heroId), parties: 0, victoires: 0 };
    h.parties++;
    if (p.victoire) h.victoires++;
    parHeros.set(p.heroId, h);
  }
  return {
    nombre: toutes.length,
    victoires,
    tauxVictoire: ratio(victoires, connues.length),
    kda: avecKda.length > 0 ? (somme("eliminations") + somme("assistances")) / morts : null,
    dernieres: toutes.slice(0, combien).map((p) => ({ ...p, nomHeros: nom(p.heroId) })),
    parHeros: [...parHeros.values()]
      .map((h) => ({ ...h, tauxVictoire: ratio(h.victoires, h.parties) }))
      .sort((a, b) => b.parties - a.parties || a.nom.localeCompare(b.nom, "fr")),
  };
}

/** Tes stats par héros (/v1/players/hero-stats) -> [{ heroId, nom, parties, victoires, tauxVictoire, kda, tempsS, derniere }]. */
function mesStatsParHeros(brut, heros = new Map()) {
  return liste(brut)
    .filter((h) => Number.isInteger(h.hero_id) && Number.isFinite(h.matches_played) && h.matches_played > 0)
    .map((h) => {
      const parties = h.matches_played;
      const victoires = Number.isFinite(h.wins) ? Math.min(h.wins, parties) : 0;
      const morts = Number.isFinite(h.deaths) ? Math.max(1, h.deaths) : null;
      return {
        heroId: h.hero_id,
        nom: (heros.get(h.hero_id) || {}).nom || `Héros n° ${h.hero_id}`,
        parties,
        victoires,
        tauxVictoire: victoires / parties,
        kda: morts !== null && Number.isFinite(h.kills) && Number.isFinite(h.assists) ? (h.kills + h.assists) / morts : null,
        tempsS: positif(h.time_played),
        derniere: Number.isFinite(h.last_played) ? h.last_played * 1000 : null,
      };
    })
    .sort((a, b) => b.parties - a.parties || a.nom.localeCompare(b.nom, "fr"));
}

// --- Héros du moment -----------------------------------------------------------------------------------------

const PARTIES_MIN_HEROS = 500; // en dessous, le taux de victoire d'un héros n'est pas assez sûr pour le classer

/**
 * Tier list (/v1/analytics/hero-stats) -> [{ heroId, nom, parties, victoires, tauxVictoire, popularite, prudent }],
 * du meilleur au moins bon au taux de victoire PRUDENT (statistiques.js : un héros peu joué est tiré vers le bas).
 * popularite : part des parties où le héros est joué (12 héros par partie : la somme fait 12, pas 1 ; vérifié le
 * 27/10/2026 : somme des parties des héros / 12 = 1 956 768, total de /v1/analytics/game-stats = 1 964 735). Bornée à 100 %.
 * Seuls les héros jouables (heros) avec au moins partiesMin parties.
 */
function tierListe(brut, heros = new Map(), { partiesMin = PARTIES_MIN_HEROS } = {}) {
  const lignes = liste(brut).filter((h) => Number.isInteger(h.hero_id) && Number.isFinite(h.matches) && h.matches > 0);
  const totalParties = lignes.reduce((s, h) => s + h.matches, 0) / 12; // chaque partie compte 12 héros
  return lignes
    .filter((h) => (heros.size === 0 || heros.has(h.hero_id)) && h.matches >= partiesMin)
    .map((h) => {
      const victoires = Number.isFinite(h.wins) ? Math.min(h.wins, h.matches) : 0;
      return {
        heroId: h.hero_id,
        nom: (heros.get(h.hero_id) || {}).nom || `Héros n° ${h.hero_id}`,
        parties: h.matches,
        victoires,
        tauxVictoire: victoires / h.matches,
        popularite: totalParties > 0 ? Math.min(1, h.matches / totalParties) : null,
        prudent: scorePrudent(victoires, h.matches),
      };
    })
    .sort((a, b) => b.prudent - a.prudent);
}

// --- Build d'un héros ----------------------------------------------------------------------------------------

// Moments de la partie, d'après le temps d'achat MOYEN de l'objet (avg_buy_time_s).
const PHASES = [
  { cle: "debut", titre: "Début de partie", quand: "avant 10 min", jusquA: 10 * 60 },
  { cle: "milieu", titre: "Milieu de partie", quand: "10 à 20 min", jusquA: 20 * 60 },
  { cle: "fin", titre: "Fin de partie", quand: "après 20 min", jusquA: Infinity },
];
const ACHAT_MIN = 0.05; // un objet acheté dans moins de 5 % des parties du héros n'est pas proposé
const PARTIES_MIN_OBJET = 200; // ni sur moins de 200 parties (taux de victoire trop incertain)
const OBJETS_PAR_PHASE = 6;
// « Presque toujours » (27/10/2026) : acheté dans au moins 60 % des parties du héros. Les autres sont « selon la partie ».
const ACHAT_ESSENTIEL = 0.6;

/**
 * Build d'un héros (/v1/analytics/item-stats?hero_id=) -> { parties, phases: [{ cle, titre, objets }] }.
 *  - partiesHeros : parties du héros sur la même période (tier list), pour la part des achats ; sinon le plus grand
 *    nombre de parties d'un objet sert d'estimation ;
 *  - chaque phase garde les OBJETS_PAR_PHASE objets LES PLUS ACHETÉS (comme le build classique de LoL : le chemin de
 *    la majorité des joueurs reste cohérent), chacun avec { id, nom, emplacement, prix, parties, achat, tauxVictoire,
 *    minute, essentiel } ; « conseille » marque le meilleur au taux de victoire prudent de la phase ; « essentiel » : acheté
 *    dans au moins 60 % des parties du héros (à prendre presque toujours), sinon objet de situation ;
 *  - attention, et l'onglet le dit : un objet de fin de partie a souvent un meilleur taux, parce que les gagnants
 *    ont plus d'âmes pour l'acheter. On compare donc les objets d'une même phase, jamais entre phases.
 */
function buildDuHeros(brut, objets = new Map(), { partiesHeros = null } = {}) {
  const lignes = liste(brut).filter((o) => Number.isInteger(o.item_id) && Number.isFinite(o.matches) && o.matches > 0 && objets.has(o.item_id));
  const parties = Number.isFinite(partiesHeros) && partiesHeros > 0 ? partiesHeros : Math.max(0, ...lignes.map((o) => o.matches));
  const candidats = lignes
    .map((o) => {
      const victoires = Number.isFinite(o.wins) ? Math.min(o.wins, o.matches) : 0;
      const fiche = objets.get(o.item_id);
      return {
        id: o.item_id,
        nom: fiche.nom,
        emplacement: fiche.emplacement,
        prix: fiche.prix,
        parties: o.matches,
        achat: parties > 0 ? Math.min(1, o.matches / parties) : null,
        tauxVictoire: victoires / o.matches,
        prudent: scorePrudent(victoires, o.matches),
        minute: Number.isFinite(o.avg_buy_time_s) && o.avg_buy_time_s >= 0 ? o.avg_buy_time_s / 60 : null,
      };
    })
    .filter((o) => o.minute !== null && o.parties >= PARTIES_MIN_OBJET && (o.achat === null || o.achat >= ACHAT_MIN));
  const phases = PHASES.map((phase, i) => {
    const debut = i === 0 ? 0 : PHASES[i - 1].jusquA;
    const dansPhase = candidats
      .filter((o) => o.minute * 60 >= debut && o.minute * 60 < phase.jusquA)
      .sort((a, b) => b.parties - a.parties)
      .slice(0, OBJETS_PAR_PHASE);
    const meilleur = dansPhase.length > 1 ? [...dansPhase].sort((a, b) => b.prudent - a.prudent)[0] : null;
    return {
      cle: phase.cle,
      titre: phase.titre,
      quand: phase.quand,
      // prudent ne sert qu'au classement : il n'est pas envoyé à la page
      objets: dansPhase.sort((a, b) => a.minute - b.minute).map(({ prudent, ...o }) => ({
        ...o,
        conseille: Boolean(meilleur) && o.id === meilleur.id,
        essentiel: Number.isFinite(o.achat) && o.achat >= ACHAT_ESSENTIEL,
      })),
    };
  });
  return { parties, phases };
}

const PARTIES_MIN_CONTRE = 300; // un duel joué moins souvent n'est pas assez sûr
const CONTRES_AFFICHES = 5;

/**
 * Contres d'un héros (/v1/analytics/hero-counter-stats) -> { difficiles, faciles } : les héros contre lesquels il gagne
 * le moins / le plus (taux prudent), [{ heroId, nom, parties, tauxVictoire }]. Un « difficile » est sous 50 % de
 * victoires, un « facile » au-dessus : un même héros n'est jamais dans les deux listes.
 */
function contresDuHeros(brut, heroId, heros = new Map(), { partiesMin = PARTIES_MIN_CONTRE } = {}) {
  const duels = liste(brut)
    .filter((d) => d.hero_id === heroId && Number.isInteger(d.enemy_hero_id) && d.enemy_hero_id !== heroId)
    .filter((d) => (heros.size === 0 || heros.has(d.enemy_hero_id)) && Number.isFinite(d.matches_played) && d.matches_played >= partiesMin)
    .map((d) => {
      const victoires = Number.isFinite(d.wins) ? Math.min(d.wins, d.matches_played) : 0;
      return {
        heroId: d.enemy_hero_id,
        nom: (heros.get(d.enemy_hero_id) || {}).nom || `Héros n° ${d.enemy_hero_id}`,
        parties: d.matches_played,
        tauxVictoire: victoires / d.matches_played,
        prudentPour: scorePrudent(victoires, d.matches_played), // ce héros gagne contre lui
        prudentContre: scorePrudent(d.matches_played - victoires, d.matches_played), // ce héros perd contre lui
      };
    });
  const sans = ({ prudentPour, prudentContre, ...d }) => d;
  return {
    difficiles: duels.filter((d) => d.tauxVictoire < 0.5).sort((a, b) => b.prudentContre - a.prudentContre).slice(0, CONTRES_AFFICHES).map(sans),
    faciles: duels.filter((d) => d.tauxVictoire > 0.5).sort((a, b) => b.prudentPour - a.prudentPour).slice(0, CONTRES_AFFICHES).map(sans),
  };
}

// --- Temps de jeu (sessions mesurées par l'appli) -----------------------------------------------------------

const JOUR_MS = 24 * 60 * 60 * 1000;

/**
 * Temps passé sur Deadlock : { aujourdhui, septJours, total } en millisecondes.
 * sessions : [{ debut, fin }] (ms) ; enCours : début de la session en cours (jeu lancé) ou null.
 * « Aujourd'hui » commence à minuit (heure du PC) ; une session à cheval sur minuit est coupée.
 */
function tempsDeJeu(sessions, enCours = null, maintenant = Date.now()) {
  const toutes = (Array.isArray(sessions) ? sessions : [])
    .filter((s) => s && Number.isFinite(s.debut) && Number.isFinite(s.fin) && s.fin > s.debut)
    .map((s) => ({ debut: s.debut, fin: Math.min(s.fin, maintenant) }));
  if (Number.isFinite(enCours) && enCours < maintenant) toutes.push({ debut: enCours, fin: maintenant });
  const minuit = new Date(maintenant);
  minuit.setHours(0, 0, 0, 0);
  const depuis = (limite) => toutes.reduce((s, x) => s + Math.max(0, x.fin - Math.max(x.debut, limite)), 0);
  return {
    aujourdhui: depuis(minuit.getTime()),
    septJours: depuis(maintenant - 7 * JOUR_MS),
    total: depuis(-Infinity),
  };
}

// --- Gagnants et perdants de la mise à jour (31/10/2026) ---------------------------------------------------------

/**
 * Date de la dernière grosse mise à jour (/v1/patches/big-days : ["2026-09-29T20:25:11Z", ...], tenue à la main par
 * le site, environ toutes les 2 à 8 semaines) -> millisecondes, ou null. Les dates futures ou illisibles sont ignorées.
 */
function dernierGrosPatch(brut, maintenant = Date.now()) {
  const dates = (Array.isArray(brut) ? brut : [])
    .map((d) => (typeof d === "string" ? Date.parse(d) : NaN))
    .filter((d) => Number.isFinite(d) && d <= maintenant);
  return dates.length > 0 ? Math.max(...dates) : null;
}

const PARTIES_MIN_EVOLUTION_HEROS = 500; // sur CHAQUE période (avant et après la mise à jour)
const PARTIES_MIN_EVOLUTION_OBJET = 1000; // tous héros confondus : un objet peu acheté bouge beaucoup par hasard
const EVOLUTIONS_AFFICHEES = 5;

/**
 * Ce qui a le plus monté et le plus baissé entre deux périodes (/v1/analytics/hero-stats ou item-stats sans héros).
 *  - cle : "hero_id" ou "item_id" ; fiches : Map id -> { nom, ... } (héros jouables ou objets de la boutique) ;
 *  - seuls les héros ou objets avec au moins partiesMin parties AVANT et APRÈS sont comparés ;
 *  - ecart : taux de victoire après - avant (0,021 = +2,1 points). Renvoie { montent, baissent } :
 *    [{ id, nom, avant, apres, ecart, parties (après) }], les plus grands changements d'abord, 5 au plus chacun.
 */
function evolution(avantBrut, apresBrut, cle, fiches = new Map(), { partiesMin = PARTIES_MIN_EVOLUTION_HEROS } = {}) {
  const taux = (brut) => {
    const parId = new Map();
    for (const l of liste(brut)) {
      if (!Number.isInteger(l[cle]) || !Number.isFinite(l.matches) || l.matches < partiesMin || !fiches.has(l[cle])) continue;
      const victoires = Number.isFinite(l.wins) ? Math.min(l.wins, l.matches) : 0;
      parId.set(l[cle], { parties: l.matches, taux: victoires / l.matches });
    }
    return parId;
  };
  const avant = taux(avantBrut);
  const changements = [];
  for (const [id, apres] of taux(apresBrut)) {
    const a = avant.get(id);
    if (!a) continue;
    changements.push({ id, nom: fiches.get(id).nom, avant: a.taux, apres: apres.taux, ecart: apres.taux - a.taux, parties: apres.parties });
  }
  return {
    montent: changements.filter((c) => c.ecart > 0).sort((a, b) => b.ecart - a.ecart).slice(0, EVOLUTIONS_AFFICHEES),
    baissent: changements.filter((c) => c.ecart < 0).sort((a, b) => a.ecart - b.ecart).slice(0, EVOLUTIONS_AFFICHEES),
  };
}

// --- Détail d'une partie (31/10/2026) -------------------------------------------------------------------------------

/**
 * /v1/matches/{id}/metadata (environ 1 Mo : positions, pings, dégâts seconde par seconde...) -> l'essentiel, quelques
 * Ko, gardé en cache : { id, debut, dureeS, gagnante, joueurs: [{ accountId, heroId, equipe, eliminations, morts,
 * assistances, ames, derniersCoups, degats, soins, objets: [ids] }] }, ou null si la partie est illisible.
 * Format vérifié le 31/10/2026 : { match_info: { match_id, start_time, duration_s, winning_team, players: [{ account_id,
 * team, hero_id, kills, deaths, assists, net_worth, last_hits, items: [{ item_id, game_time_s, sold_time_s }],
 * stats: [{ player_damage, player_healing, ... }] (instantanés, le dernier est la fin de partie) }] } }.
 * Objets gardés : ceux encore en main à la fin (sold_time_s = 0), dans l'ordre d'achat. Les sorts du héros sont aussi
 * dans items : ils sont écartés plus tard (detailPartie ne garde que les objets de la boutique).
 */
function extrairePartie(brut) {
  const m = brut && typeof brut === "object" ? brut.match_info : null;
  if (!m || typeof m !== "object" || !Number.isSafeInteger(m.match_id) || !Array.isArray(m.players)) return null;
  const joueurs = liste(m.players)
    .filter((p) => Number.isInteger(p.hero_id) && (p.team === 0 || p.team === 1))
    .map((p) => {
      const fin = liste(p.stats).at(-1) || {};
      return {
        accountId: Number.isInteger(p.account_id) ? p.account_id : null,
        heroId: p.hero_id,
        equipe: p.team,
        eliminations: positif(p.kills),
        morts: positif(p.deaths),
        assistances: positif(p.assists),
        ames: positif(p.net_worth),
        derniersCoups: positif(p.last_hits),
        degats: positif(fin.player_damage),
        soins: positif(fin.player_healing),
        objets: liste(p.items)
          .filter((o) => Number.isInteger(o.item_id) && !(Number.isFinite(o.sold_time_s) && o.sold_time_s > 0))
          .sort((a, b) => (a.game_time_s || 0) - (b.game_time_s || 0))
          .map((o) => o.item_id),
      };
    });
  if (joueurs.length === 0) return null;
  return {
    id: m.match_id,
    debut: Number.isFinite(m.start_time) ? m.start_time * 1000 : null,
    dureeS: positif(m.duration_s),
    gagnante: m.winning_team === 0 || m.winning_team === 1 ? m.winning_team : null,
    joueurs,
  };
}

/**
 * Partie extraite -> ce que la page affiche : { id, debut, dureeS, victoire, equipes: [{ titre, gagnante, joueurs }] }.
 * Ton équipe d'abord (« Ton équipe », « Adversaires ») si ton compte est dans la partie, sinon « Équipe 1 / 2 ».
 * Chaque joueur : { nom (héros), toi, eliminations, morts, assistances, ames, derniersCoups, degats, soins,
 * objets: [{ nom, emplacement }] } ; dans chaque équipe, le plus riche en âmes d'abord.
 */
function detailPartie(partie, heros = new Map(), objets = new Map(), accountId = null) {
  if (!partie) return null;
  const moi = partie.joueurs.find((j) => accountId !== null && j.accountId === accountId);
  const equipeA = moi ? moi.equipe : 0;
  const joueursDe = (equipe) =>
    partie.joueurs
      .filter((j) => j.equipe === equipe)
      .map((j) => ({
        nom: (heros.get(j.heroId) || {}).nom || `Héros n° ${j.heroId}`,
        toi: Boolean(moi) && j.accountId === moi.accountId,
        eliminations: j.eliminations,
        morts: j.morts,
        assistances: j.assistances,
        ames: j.ames,
        derniersCoups: j.derniersCoups,
        degats: j.degats,
        soins: j.soins,
        objets: j.objets.filter((o) => objets.has(o)).map((o) => ({ nom: objets.get(o).nom, emplacement: objets.get(o).emplacement })),
      }))
      .sort((a, b) => (b.ames || 0) - (a.ames || 0));
  const equipe = (numero, titre) => ({ titre, gagnante: partie.gagnante === null ? null : partie.gagnante === numero, joueurs: joueursDe(numero) });
  return {
    id: partie.id,
    debut: partie.debut,
    dureeS: partie.dureeS,
    victoire: moi && partie.gagnante !== null ? partie.gagnante === moi.equipe : null,
    equipes: moi
      ? [equipe(equipeA, "Ton équipe"), equipe(1 - equipeA, "Adversaires")]
      : [equipe(0, "Équipe 1"), equipe(1, "Équipe 2")],
  };
}

// --- En partie : ta partie en direct et objets contre l'équipe adverse (31/10/2026) ------------------------------

/**
 * Ta partie en cours dans /v1/matches/active?account_id= (format vérifié le 31/10/2026 : [{ match_id, start_time,
 * game_mode, match_mode, players: [{ account_id, team, hero_id }] }]) -> { matchId, debut, heroId, allies, ennemis }
 * (allies et ennemis : numéros de héros, toi non compris), ou null. Attention : le site ne voit que les parties de
 * l'onglet « Regarder » du jeu (les 200 mieux classées du moment) ; les autres ne sont jamais trouvées.
 */
function partieEnCours(brut, accountId) {
  for (const m of liste(brut)) {
    const joueurs = liste(m.players).filter((p) => Number.isInteger(p.hero_id) && (p.team === 0 || p.team === 1));
    const moi = joueurs.find((p) => p.account_id === accountId);
    if (!moi || !Number.isSafeInteger(m.match_id)) continue;
    return {
      matchId: m.match_id,
      debut: Number.isFinite(m.start_time) ? m.start_time * 1000 : null,
      heroId: moi.hero_id,
      allies: joueurs.filter((p) => p.team === moi.team && p !== moi).map((p) => p.hero_id),
      ennemis: joueurs.filter((p) => p.team !== moi.team).map((p) => p.hero_id),
    };
  }
  return null;
}

const ENCAISSE_TANK = 1.15; // tank : encaisse au moins 15 % de dégâts de plus par partie que le héros médian

/**
 * Profil de chaque héros (/v1/assets/heroes brut, /v1/analytics/hero-stats brut) : Map id -> { esprit, balles, tank,
 * soins, controles } (booléens). Règles et listes de mots dans donnees-jeu.js (DEADLOCK) ; « tank » vient aussi des
 * stats : dégâts encaissés par partie (total_player_damage_taken / matches) bien au-dessus de la médiane.
 */
function profilsHeros(herosBrut, statsBrut) {
  const encaisse = new Map(
    liste(statsBrut)
      .filter((h) => Number.isInteger(h.hero_id) && Number.isFinite(h.total_player_damage_taken) && Number.isFinite(h.matches) && h.matches >= 100)
      .map((h) => [h.hero_id, h.total_player_damage_taken / h.matches]),
  );
  const valeurs = [...encaisse.values()].sort((a, b) => a - b);
  const mediane = valeurs.length > 0 ? valeurs[Math.floor(valeurs.length / 2)] : null;
  const profils = new Map();
  for (const h of liste(herosBrut)) {
    if (!Number.isInteger(h.id)) continue;
    const tags = Array.isArray(h.tags) ? h.tags.filter((t) => typeof t === "string") : [];
    const a = (mots) => tags.some((t) => mots.includes(t));
    profils.set(h.id, {
      esprit: DEADLOCK.typesEsprit.includes(h.hero_type),
      balles: DEADLOCK.typesBalles.includes(h.hero_type),
      tank: a(DEADLOCK.tagsTank) || (mediane !== null && encaisse.has(h.id) && encaisse.get(h.id) >= mediane * ENCAISSE_TANK),
      soins: a(DEADLOCK.tagsSoins),
      controles: a(DEADLOCK.tagsControles),
    });
  }
  return profils;
}

/**
 * Familles de chaque objet (/v1/assets/items brut) : Map id -> ["esprit", "antisoin"...], d'après ses effets
 * (DEADLOCK.famillesObjets). Seuls les objets de la boutique à 6 400 âmes au plus (les objets à 9 999 sont spéciaux).
 */
function famillesObjets(brut) {
  const familles = new Map();
  for (const o of liste(brut)) {
    if (o.type !== "upgrade" || !Number.isInteger(o.id) || o.disabled === true || o.shopable === false) continue;
    if (!(Number.isFinite(o.cost) && o.cost <= 6400)) continue;
    const effets = o.properties && typeof o.properties === "object" ? o.properties : {};
    const valeur = (nom) => (effets[nom] && typeof effets[nom] === "object" ? Number.parseFloat(effets[nom].value) : NaN);
    const respecte = ([nom, seuil]) => {
      const v = valeur(nom);
      return Number.isFinite(v) && (seuil > 0 ? v >= seuil : v <= seuil);
    };
    const offensif = DEADLOCK.objetsOffensifs.some(respecte); // son « TechResist » est un malus pour l'ennemi
    const siennes = Object.entries(DEADLOCK.famillesObjets)
      .filter(([famille, regles]) => !(famille === "esprit" && offensif) && regles.some(respecte))
      .map(([famille]) => famille);
    if (siennes.length > 0) familles.set(o.id, siennes);
  }
  return familles;
}

// Chaque menace : combien d'ennemis il faut (sur 6 au plus) pour conseiller sa famille d'objets.
const MENACES = [
  { cle: "esprit", famille: "esprit", min: 3, menace: "à dégâts d'esprit", titre: "Résistance à l'esprit" },
  { cle: "balles", famille: "balles", min: 3, menace: "à dégâts de balles", titre: "Résistance aux balles" },
  { cle: "soins", famille: "antisoin", min: 2, menace: "qui soignent", titre: "Anti-soin" },
  { cle: "tank", famille: "antitank", min: 2, menace: "tanks", titre: "Contre les tanks" },
  { cle: "controles", famille: "controles", min: 2, menace: "qui contrôlent", titre: "Contre les contrôles" },
];
const ENNEMIS_MIN = 3;
const OBJETS_PAR_CONSEIL = 3;
const PARTIES_MIN_CONSEIL = 200; // objet acheté au moins 200 fois avec ton héros (30 jours) : vraiment utilisé

/**
 * Objets conseillés contre une équipe (même idée que le build de LoL adapté à l'équipe adverse, adversaires.js).
 *  - ennemis : numéros de héros (3 au moins, sinon { conseils: [], manque }) ; profils : profilsHeros ;
 *  - familles : famillesObjets ; objets : normaliserObjets (noms, emplacements, prix) ; heros : noms ;
 *  - statsObjets : /v1/analytics/item-stats?hero_id= de TON héros (30 jours) : dans chaque famille, les objets que ton
 *    héros achète le plus (et pas un objet que personne ne prend avec lui) ; partiesHeros : pour la part des achats.
 * Renvoie { menaces: [{ cle, texte, heros: [noms] }], conseils: [{ cle, titre, raison, objets: [{ id, nom, emplacement,
 * prix, parties, achat, minute }] }], manque } ; manque : nombre d'ennemis à choisir encore (0 si assez).
 */
function conseilsContreEquipe({ ennemis, profils = new Map(), familles = new Map(), objets = new Map(), heros = new Map(), statsObjets = [], partiesHeros = null }) {
  const ids = [...new Set((Array.isArray(ennemis) ? ennemis : []).filter((id) => Number.isInteger(id)))].slice(0, 6);
  const nom = (id) => (heros.get(id) || {}).nom || `Héros n° ${id}`;
  const menaces = MENACES.map((m) => ({ ...m, heros: ids.filter((id) => (profils.get(id) || {})[m.cle]).map(nom) }));
  if (ids.length < ENNEMIS_MIN) return { menaces: [], conseils: [], manque: ENNEMIS_MIN - ids.length };
  const lignes = liste(statsObjets).filter((o) => Number.isInteger(o.item_id) && Number.isFinite(o.matches) && o.matches >= PARTIES_MIN_CONSEIL && objets.has(o.item_id));
  const total = Number.isFinite(partiesHeros) && partiesHeros > 0 ? partiesHeros : Math.max(0, ...lignes.map((o) => o.matches));
  const conseils = [];
  for (const m of menaces.filter((x) => x.heros.length >= x.min)) {
    const choix = lignes
      .filter((o) => (familles.get(o.item_id) || []).includes(m.famille))
      .sort((a, b) => b.matches - a.matches)
      .slice(0, OBJETS_PAR_CONSEIL)
      .map((o) => {
        const fiche = objets.get(o.item_id);
        return {
          id: o.item_id,
          nom: fiche.nom,
          emplacement: fiche.emplacement,
          prix: fiche.prix,
          parties: o.matches,
          achat: total > 0 ? Math.min(1, o.matches / total) : null,
          minute: Number.isFinite(o.avg_buy_time_s) && o.avg_buy_time_s >= 0 ? o.avg_buy_time_s / 60 : null,
        };
      });
    if (choix.length === 0) continue;
    conseils.push({ cle: m.cle, titre: m.titre, raison: `${m.heros.length} ennemis ${m.menace} : ${m.heros.join(", ")}`, objets: choix });
  }
  return {
    menaces: menaces.filter((m) => m.heros.length > 0).map((m) => ({ cle: m.cle, texte: m.menace, heros: m.heros })),
    conseils,
    manque: 0,
  };
}

module.exports = {
  PHASES,
  PARTIES_MIN_HEROS,
  PARTIES_MIN_OBJET,
  ACHAT_MIN,
  ACHAT_ESSENTIEL,
  normaliserHeros,
  normaliserObjets,
  normaliserRangs,
  badgeMinimal,
  typePartie,
  partieDepuisApi,
  partiesDepuisApi,
  resumeParties,
  mesStatsParHeros,
  tierListe,
  buildDuHeros,
  contresDuHeros,
  tempsDeJeu,
  PARTIES_MIN_EVOLUTION_HEROS,
  PARTIES_MIN_EVOLUTION_OBJET,
  dernierGrosPatch,
  evolution,
  extrairePartie,
  detailPartie,
  ENNEMIS_MIN,
  partieEnCours,
  profilsHeros,
  famillesObjets,
  conseilsContreEquipe,
};
