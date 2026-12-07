/*
 * Sonde des sites lus par l'appli (Lolalytics, OP.GG, arammayhem.com, deadlock-api.com) : node outils/sonde.js
 * -----------------------------------------------------------------------------------------
 * Pourquoi (17/10/2026) : les tests utilisent des copies enregistrées des pages ; ils restent verts même quand le vrai
 * site change. C'est arrivé deux fois en une semaine (arammayhem.com a changé de format, puis retiré ses taux de
 * victoire) et on ne l'a vu qu'en jeu. Cette sonde lit les VRAIS sites avec le code de l'appli et vérifie que les
 * données sont toujours là et plausibles. Lancée chaque jour par GitHub Actions (.github/workflows/sonde.yml), qui
 * ouvre une issue si quelque chose ne va plus.
 * Mêmes règles que l'appli (internet.js : User-Agent honnête) ; seulement des noms de champions publics (Deadlock :
 * l'historique d'un joueur PUBLIC du classement européen, lu puis oublié, jamais celui du propriétaire).
 * Pas livrée dans l'appli (absente de build.files). Code de sortie : 0 si tout va bien, 1 sinon.
 */
const { creerLecteurLolalytics } = require("../sites/lolalytics.js");
const { profilBlind, ROLES } = require("../lol/blindabilite.js");
const { creerLecteurOpgg } = require("../sites/opgg.js");
const { creerLecteurArammayhem } = require("../sites/arammayhem.js");
const { creerLecteurDeadlock } = require("../deadlock/deadlock-api.js");
const DS = require("../deadlock/deadlock-stats.js");
const { telecharger } = require("../appli/internet.js");

// JSON d'une adresse de deadlock-api.com, lu comme dans l'appli : délai et taille bornés (telecharger).
const lireJsonDeadlock = async (adresse) =>
  JSON.parse(await telecharger({ appeler: (url, options) => fetch(url, options), adresse, site: "deadlock-api.com", Erreur: Error, delaiMs: 30000 }));

// Lecteurs des sites, avec leur cache. Recréés avant un 2e essai (ré-audit, 04/12/2026) : sinon le 2e essai relisait
// en cache la réponse du 1er (un 200 au contenu passager, comme un joueur sans historique ce jour-là) et ne servait à rien.
let lolalytics, opgg, arammayhem, deadlock;
function creerLecteurs() {
  lolalytics = creerLecteurLolalytics();
  opgg = creerLecteurOpgg();
  arammayhem = creerLecteurArammayhem();
  deadlock = creerLecteurDeadlock();
}
creerLecteurs();

/** Joueurs attendus dans le détail d'une partie Deadlock : 6 contre 6, ou 4 contre 4 en Street Brawl. */
const joueursAttendus = (type) => (type === "Street Brawl" ? 8 : 12);

/** Échoue avec un message clair si la condition est fausse. */
function exiger(condition, message) {
  if (!condition) throw new Error(message);
}

const emplacementsRemplis = (a) => a.emplacements.filter((e) => e.length > 0).length;

const VERIFICATIONS = [
  ["Lolalytics : build Ahri Milieu (objets emplacement par emplacement)", async () => {
    const a = await lolalytics.analyser({ alias: "Ahri", role: "middle", mode: "ranked" });
    exiger(a.stats.parties > 10000, `trop peu de parties : ${a.stats.parties}`);
    exiger(a.depart.length > 0 && a.bottes.length > 0, "départ ou bottes vides");
    exiger(emplacementsRemplis(a) === 5, `${emplacementsRemplis(a)} emplacements d'objets remplis sur 5`);
    return `${a.stats.parties} parties, objet 1 : ${a.emplacements[0][0].ids.join("+")}`;
  }],
  ["Lolalytics : meilleurs joueurs Kayle Haut (set Rank 1, filtre 1trick)", async () => {
    const a = await lolalytics.analyser({ alias: "Kayle", role: "top", mode: "ranked", tier: "1trick" });
    exiger(a.stats.parties > 300, `trop peu de parties : ${a.stats.parties}`);
    exiger(emplacementsRemplis(a) >= 4, `${emplacementsRemplis(a)} emplacements remplis`);
    return `${a.stats.parties} parties`;
  }],
  ["Lolalytics : familles de builds (itemSets) de Kai'Sa", async () => {
    const a = await lolalytics.analyser({ alias: "Kaisa", role: "bottom", mode: "ranked", categoriesObjet: () => ["AttackSpeed"] });
    exiger(Array.isArray(a.familles), "champ itemSets illisible");
    return "itemSets lisibles";
  }],
  ["Lolalytics : build ARAM de Hwei (consultation de l'onglet Build)", async () => {
    const a = await lolalytics.analyser({ alias: "Hwei", role: null, mode: "aram" });
    exiger(a.stats.parties > 1000, `trop peu de parties : ${a.stats.parties}`);
    return `${a.stats.parties} parties`;
  }],
  ["Lolalytics : tier list Milieu (conseiller de draft)", async () => {
    const tl = await lolalytics.tierlist("middle");
    exiger(tl.lignes.size > 50, `${tl.lignes.size} champions seulement`);
    exiger(/^\d+\.\d+$/.test(String(tl.patch)), `patch illisible : ${tl.patch}`);
    return `${tl.lignes.size} champions, patch ${tl.patch}`;
  }],
  ["Lolalytics : matchups de Zed (conseiller de draft)", async () => {
    const m = await lolalytics.matchups({ alias: "Zed", role: "middle" });
    exiger(m.size > 20, `${m.size} matchups seulement`);
    return `${m.size} matchups`;
  }],
  ["Lolalytics : matchups d'Ahri Milieu contre les 5 rôles (risque d'être contré)", async () => {
    const tables = await lolalytics.matchupsCandidat({ alias: "Ahri", role: "middle" });
    exiger(tables.size === 5, `${tables.size} rôles adverses seulement`);
    const profil = profilBlind(tables, ROLES);
    exiger(profil && profil.roles === 5, "écart-type illisible pour un rôle");
    exiger(profil.risque > 0 && profil.risque < 0.9, `risque improbable : ${profil.risque}`);
    return `${[...tables.values()].reduce((s, l) => s + l.length, 0)} matchups, risque ${Math.round(profil.risque * 100)} %`;
  }],
  ["Lolalytics : page Arena d'Ahri (augments, objets prismatiques, build)", async () => {
    const r = await lolalytics.arena({ alias: "Ahri" });
    exiger(r.augments.size > 100, `${r.augments.size} augments seulement (format changé ?)`);
    exiger(r.prismatiques.size > 10, `${r.prismatiques.size} objets prismatiques seulement`);
    exiger(Number.isFinite(r.victoireChampion), "taux de victoire moyen du champion absent");
    const b = await lolalytics.analyserArena({ alias: "Ahri" });
    exiger(b.depart.length > 0 && b.prismatique.length > 0 && b.emplacements.every((e) => e.length > 0), "build Arena incomplet");
    return `${r.augments.size} augments, ${r.prismatiques.size} prismatiques, ${b.stats.parties} parties`;
  }],
  ["OP.GG : analyse Ahri Milieu (runes, sorts, objets de secours)", async () => {
    const a = await opgg.analyser({ alias: "Ahri", position: "mid", mode: "ranked" });
    exiger(a.runes && a.sorts, "runes ou sorts absents");
    exiger(a.principaux || a.quatrieme.length > 0, "objets absents");
    return `${a.stats.parties} parties`;
  }],
  ["arammayhem.com : augments d'Ahri et de tous les champions", async () => {
    const r = await arammayhem.augments({ alias: "Ahri" });
    exiger(r.global.length > 100, `${r.global.length} augments seulement (format changé ?)`);
    exiger(r.champion.length >= 6, `${r.champion.length} augments pour Ahri seulement`);
    const sansChoix = r.global.filter((a) => !Number.isFinite(a.apparition)).length;
    exiger(sansChoix === 0, `${sansChoix} augments sans taux de choix`);
    return `${r.champion.length} augments d'Ahri, ${r.global.length} au total`;
  }],
  ["deadlock-api.com : héros, objets et tier list (mode Deadlock, onglet Héros)", async () => {
    const heros = await deadlock.heros();
    exiger(heros.size >= 30, `${heros.size} héros jouables seulement (format changé ?)`);
    exiger([...heros.values()].some((h) => h.nom === "Infernus"), "Infernus absent de la liste des héros");
    const objets = await deadlock.objets();
    exiger(objets.size >= 100 && [...objets.values()].every((o) => o.emplacement), `${objets.size} objets, ou emplacements illisibles`);
    const tl = DS.tierListe(await deadlock.statsHeros(), heros);
    exiger(tl.length >= 30, `${tl.length} héros dans la tier list`);
    return `${heros.size} héros, ${objets.size} objets, meilleur du moment : ${tl[0].nom}`;
  }],
  ["deadlock-api.com : build et contres d'Infernus (onglet Build)", async () => {
    const heros = await deadlock.heros();
    const infernus = [...heros.values()].find((h) => h.nom === "Infernus");
    const b = DS.buildDuHeros(await deadlock.statsObjets(infernus.id), await deadlock.objets());
    exiger(b.phases.every((p) => p.objets.length >= 2), `phases : ${b.phases.map((p) => p.objets.length).join(", ")} objets`);
    const c = DS.contresDuHeros(await deadlock.duels(), infernus.id, heros);
    exiger(c.difficiles.length > 0 && c.faciles.length > 0, "contres vides");
    return `${b.parties} parties, ${b.phases.map((p) => p.objets.length).join("/")} objets par période`;
  }],
  ["deadlock-api.com : historique d'un joueur public du classement (onglet Accueil)", async () => {
    const classement = await lireJsonDeadlock("https://api.deadlock-api.com/v1/leaderboard/Europe");
    const comptes = ((classement && classement.entries) || []).slice(0, 5).flatMap((e) => e.possible_account_ids || []).slice(0, 6);
    for (const id of comptes) {
      const parties = await deadlock.historique(id);
      if (parties.length === 0) continue;
      const r = DS.resumeParties(parties);
      exiger(r.tauxVictoire !== null && r.kda !== null, "victoires ou KDA illisibles");
      // Détail de sa dernière partie (bouton « Détail » de l'Accueil, 31/10/2026)
      const detail = DS.detailPartie(await deadlock.partie(parties[0].id), await deadlock.nomsHeros(), await deadlock.objets(), id);
      const joueurs = detail.equipes.flatMap((e) => e.joueurs);
      // Street Brawl (4 contre 4) : 8 joueurs, pas 12 (la sonde du 04/12/2026 a signalé « 8 joueurs » à tort).
      const attendus = joueursAttendus(parties[0].type);
      exiger(joueurs.length === attendus, `${joueurs.length} joueurs dans le détail de la partie (${attendus} attendus, ${parties[0].type})`);
      exiger(joueurs.some((j) => j.toi) && joueurs.every((j) => j.objets.length > 0 && !j.nom.startsWith("Héros n°")), "détail : joueur, objets ou héros illisibles");
      return `${r.nombre} parties lues pour un joueur du classement, détail de la dernière lisible`;
    }
    throw new Error("aucun historique lisible chez les 5 premiers du classement");
  }],
  ["deadlock-api.com : gagnants et perdants de la dernière mise à jour (onglet Héros)", async () => {
    const date = await deadlock.dernierGrosPatch();
    exiger(date !== null && Date.now() - date < 120 * 86400000, "pas de grosse mise à jour depuis 4 mois (liste du site plus tenue ?)");
    const stats = await deadlock.statsAutourDuPatch(date);
    const heros = DS.evolution(stats.heros.avant, stats.heros.apres, "hero_id", await deadlock.heros(), { partiesMin: DS.PARTIES_MIN_EVOLUTION_HEROS });
    const objets = DS.evolution(stats.objets.avant, stats.objets.apres, "item_id", await deadlock.objets(), { partiesMin: DS.PARTIES_MIN_EVOLUTION_OBJET });
    exiger(heros.montent.length + heros.baissent.length >= 5 && objets.montent.length + objets.baissent.length >= 5, "trop peu de héros ou d'objets comparés");
    return `mise à jour du ${new Date(date).toLocaleDateString("fr-FR")}, en tête : ${(heros.montent[0] || heros.baissent[0]).nom}`;
  }],
  ["deadlock-api.com : partie en direct et objets contre l'équipe adverse (onglet En partie)", async () => {
    const familles = await deadlock.familles();
    const parFamille = (f) => [...familles.values()].filter((l) => l.includes(f)).length;
    for (const f of ["esprit", "balles", "antisoin", "antitank", "controles"]) exiger(parFamille(f) >= 2, `famille « ${f} » : ${parFamille(f)} objet(s) (effets des objets renommés ?)`);
    const profils = [...(await deadlock.profils()).values()];
    for (const cle of ["esprit", "balles", "tank", "soins", "controles"]) exiger(profils.filter((p) => p[cle]).length >= 3, `profil « ${cle} » : moins de 3 héros (types ou mots des héros changés ?)`);
    // Un joueur d'une partie de l'onglet « Regarder » : sa partie doit être retrouvée par son numéro de compte.
    const actives = await lireJsonDeadlock("https://api.deadlock-api.com/v1/matches/active");
    if (!Array.isArray(actives) || actives.length === 0) return "aucune partie en cours en ce moment (profils et familles lisibles)";
    const compte = actives[0].players[0].account_id;
    const partie = await deadlock.partieEnCours(compte);
    exiger(partie && partie.ennemis.length >= 3, "partie en cours d'un joueur pas retrouvée (format changé ?)");
    return `profils et familles lisibles, partie en direct retrouvée (${partie.ennemis.length} ennemis)`;
  }],
];

// Deuxième essai après une pause (audit, 29/11/2026) : la sonde échouait un jour sur deux à cause de pannes
// passagères (codes 500 et 504, site qui ne répond pas, joueur du classement sans historique ce jour-là) et l'issue
// d'alerte ne voulait plus rien dire. Un vrai changement de format échoue deux fois ; un 2e essai réussi est noté.
const PAUSE_AVANT_NOUVEL_ESSAI_MS = Number(process.env.SONDE_PAUSE_MS || 30000);
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** Lance chaque vérification (2e essai après une pause, lecteurs neufs) ; rend le code de sortie (0 si tout va bien). */
async function lancer(verifications, { attendre = () => pause(PAUSE_AVANT_NOUVEL_ESSAI_MS), lecteursNeufs = creerLecteurs, ecrire = console.log } = {}) {
  let echecs = 0;
  for (const [nom, verifier] of verifications) {
    try {
      ecrire(`OK     ${nom} : ${await verifier()}`);
    } catch (premiere) {
      await attendre();
      lecteursNeufs(); // caches vides : le 2e essai relit vraiment les sites
      try {
        ecrire(`OK     ${nom} : ${await verifier()} (2e essai ; 1er : ${premiere.message})`);
      } catch (erreur) {
        echecs++;
        ecrire(`ÉCHEC  ${nom} : ${erreur.message}`);
      }
    }
  }
  ecrire(echecs === 0 ? "\nToutes les sources répondent comme prévu." : `\n${echecs} source(s) à vérifier : l'appli risque d'afficher « indisponible ».`);
  return echecs === 0 ? 0 : 1;
}

// Lancée par « node outils/sonde.js » (workflow sonde.yml) ; chargée par les tests sans rien lire sur Internet.
if (require.main === module) {
  lancer(VERIFICATIONS).then((code) => {
    process.exitCode = code;
  });
}

module.exports = { lancer, joueursAttendus };
