/*
 * Réglages de l'appli enregistrés sur l'ordinateur
 * ------------------------------------------------
 * Fichier : <userData>/config.json, par exemple %APPDATA%\lol-level-calculator\config.json.
 * Ce dossier appartient à l'utilisateur Windows : il n'est jamais dans le projet, donc jamais dans Git.
 *
 * On y garde :
 *  - le dossier où League of Legends est installé (pour trouver le lockfile du client) ;
 *  - le dernier compte lu dans le client, pour l'afficher même quand le client est fermé ;
 *  - l'onglet ouvert, pour le rouvrir au prochain lancement ;
 *  - les réglages de l'acceptation automatique (désactivée par défaut) ;
 *  - les réglages du pick et du ban automatiques et tes listes de champions (désactivés par défaut) ;
 *  - les réglages du build automatique : stats OP.GG, runes, set d'objets (désactivés par défaut) ;
 *  - les réglages de l'arrière-plan (fermer = réduire, démarrage avec Windows) ;
 *  - si l'assistant de première ouverture a déjà été vu (assistantVu) ;
 *  - les réglages du mode Deadlock (niveau des stats, héros repérés sur l'écran : deadlock.js, normaliserReglagesDeadlock).
 * L'appli n'utilise plus de clé API Riot.
 */
const path = require("path");
const { lireJson, ecrireJson } = require("./fichiers.js"); // écriture sûre (copie .bak)
const { normaliserReglages } = require("../lol/acceptation.js");
const { normaliserReglagesSelection } = require("../lol/selection.js");
const { normaliserReglagesChallenge } = require("../lol/challenge.js");
const { normaliserReglagesBuild } = require("../lol/build.js");
const { imposerReglagesArrierePlan } = require("./arriere-plan.js");
const { normaliserPositionSorts } = require("../en-jeu/sorts.js");
const { normaliserReglagesDeadlock } = require("../deadlock/deadlock.js");

// Dossier du jeu par défaut selon le système (c'est là que le client écrit son « lockfile »).
// Mac (16/10/2026) : le lockfile est dans l'application, sous Contents/LoL.
const DOSSIERS_JEU_PAR_DEFAUT = {
  win32: "C:\\Riot Games\\League of Legends",
  darwin: "/Applications/League of Legends.app/Contents/LoL",
};
/** Dossier du jeu par défaut pour ce système (celui de Windows si le système est inconnu). */
const dossierJeuParDefaut = (plateforme = process.platform) => DOSSIERS_JEU_PAR_DEFAUT[plateforme] || DOSSIERS_JEU_PAR_DEFAUT.win32;
const DOSSIER_JEU_PAR_DEFAUT = dossierJeuParDefaut();
// Exemple de chemin complet, dans le message d'erreur d'un dossier mal écrit.
const EXEMPLES_DOSSIER_JEU = {
  win32: "D:\\Jeux\\Riot Games\\League of Legends",
  darwin: "/Applications/League of Legends.app/Contents/LoL",
};

// Réglages des anciennes versions (clé API, recherche en ligne) : plus utilisés.
const ANCIENS_REGLAGES = ["cleApi", "cleApiChiffree", "dernierRiotId", "region"];

class ErreurStockage extends Error {}

function creerStockage({ dossier, plateforme = process.platform }) {
  const fichier = path.join(dossier, "config.json");

  function lire() {
    try {
      const config = lireJson(fichier);
      // JSON valide mais pas un objet (« null », une liste) : réglages vides aussi, sinon chaque lecture levait un TypeError.
      return config && typeof config === "object" && !Array.isArray(config) ? config : {};
    } catch {
      return {}; // pas encore de fichier (ou fichier abîmé) : réglages vides
    }
  }

  function ecrire(config) {
    ecrireJson(fichier, config, { espaces: 2 });
  }

  function modifier(changements) {
    const config = { ...lire(), ...changements };
    for (const cle of Object.keys(config)) if (config[cle] === undefined) delete config[cle];
    ecrire(config);
  }

  /**
   * Efface les réglages des anciennes versions, dont la clé API si elle avait été enregistrée.
   * Appelé au démarrage de l'appli : une clé qui ne sert plus n'a rien à faire sur le disque.
   */
  function nettoyerAnciensReglages() {
    const config = lire();
    if (!ANCIENS_REGLAGES.some((cle) => cle in config)) return false;
    for (const cle of ANCIENS_REGLAGES) delete config[cle];
    ecrire(config);
    return true;
  }

  // Chemin réseau (\\serveur\partage, //serveur/partage) ou chemin spécial de Windows (\\?\, \\.\) : refusé
  // (audit, 29/11/2026). L'appli lit le lockfile de ce dossier toutes les secondes ; sous Windows, lire un chemin
  // réseau envoie automatiquement l'identité de la session au serveur visé. League s'installe sur un disque local.
  const estCheminReseau = (texte) => /^[\\/]{2}/.test(texte);

  function dossierJeu() {
    const enregistre = lire().dossierJeu;
    // Un fichier de réglages abîmé peut donner un nombre ou une liste : rendu tel quel, il cassait chaque lecture
    // du lockfile (path.join).
    // Repli selon la plateforme donnée au stockage, comme le message d'exemple (ré-audit, 04/12/2026).
    return typeof enregistre === "string" && enregistre && !estCheminReseau(enregistre) ? enregistre : dossierJeuParDefaut(plateforme);
  }

  function enregistrerDossierJeu(dossierDuJeu) {
    const texte = String(dossierDuJeu || "").trim();
    if (!texte) return modifier({ dossierJeu: undefined }); // vide = revenir au dossier par défaut
    if (estCheminReseau(texte)) {
      throw new ErreurStockage("Le dossier du jeu doit être sur ce PC (un dossier réseau n'est pas accepté).");
    }
    if (!path.win32.isAbsolute(texte) && !path.isAbsolute(texte)) {
      throw new ErreurStockage(`Indique un chemin complet, par exemple ${EXEMPLES_DOSSIER_JEU[plateforme] || EXEMPLES_DOSSIER_JEU.win32}.`);
    }
    modifier({ dossierJeu: texte });
  }

  /**
   * Enregistre le dernier compte lu dans le client (un seul : si le Riot ID change,
   * l'ancien compte est simplement remplacé).
   */
  function enregistrerDernierCompte(compte, date = new Date()) {
    modifier({
      dernierCompte: {
        nom: compte.nom || "",
        tag: compte.tag || "",
        niveau: compte.niveau,
        progression: compte.progression,
        stats: compte.stats || {},
        date: date.toISOString(),
      },
    });
  }

  /** Le dernier compte enregistré, ou null s'il n'y en a pas (ou s'il est abîmé). */
  function dernierCompte() {
    const c = lire().dernierCompte;
    const valide =
      c && Number.isInteger(c.niveau) && c.niveau >= 1 && Number.isFinite(c.progression) && !Number.isNaN(Date.parse(c.date));
    return valide ? c : null;
  }

  /** Onglet ouvert en dernier (juste un nom court en minuscules ; la page vérifie qu'il existe). */
  function ongletActif() {
    const nom = lire().ongletActif;
    return typeof nom === "string" && /^[a-z]{1,20}$/.test(nom) ? nom : null;
  }

  function enregistrerOngletActif(nom) {
    if (typeof nom !== "string" || !/^[a-z]{1,20}$/.test(nom)) throw new ErreurStockage("Nom d'onglet invalide.");
    if (lire().ongletActif !== nom) modifier({ ongletActif: nom }); // pas d'écriture inutile
  }

  /** Réglages de l'acceptation automatique, toujours valides (désactivée par défaut). */
  function reglagesAcceptation() {
    return normaliserReglages(lire().acceptationAuto);
  }

  function enregistrerReglagesAcceptation(reglages) {
    const propres = normaliserReglages(reglages);
    modifier({ acceptationAuto: propres });
    return propres;
  }

  /** Réglages du pick et du ban automatiques (onglet Sélection), toujours valides (désactivés par défaut). */
  function reglagesSelection() {
    return normaliserReglagesSelection(lire().selectionAuto);
  }

  function enregistrerReglagesSelection(reglages) {
    const propres = normaliserReglagesSelection(reglages);
    modifier({ selectionAuto: propres });
    return propres;
  }

  /** Réglages du challenge Arena (onglet Challenge) : pick automatique du prochain champion, désactivé par défaut. */
  function reglagesChallenge() {
    return normaliserReglagesChallenge(lire().challenge);
  }

  function enregistrerReglagesChallenge(reglages) {
    const propres = normaliserReglagesChallenge(reglages);
    modifier({ challenge: propres });
    return propres;
  }

  /**
   * Build automatique (onglet Build) : stats OP.GG, page de runes, set d'objets ; tout désactivé par défaut.
   * L'ancien réglage "runesAuto" (runes seules) est repris puis effacé au premier enregistrement.
   */
  function reglagesBuild() {
    const config = lire();
    return normaliserReglagesBuild(config.buildAuto, config.runesAuto);
  }

  function enregistrerReglagesBuild(reglages) {
    const propres = normaliserReglagesBuild(reglages);
    modifier({ buildAuto: propres, runesAuto: undefined });
    return propres;
  }

  /** Réglages du fonctionnement en arrière-plan (fermer = réduire, démarrage de Windows). */
  function reglagesArrierePlan() {
    return imposerReglagesArrierePlan(lire().arrierePlan);
  }

  function enregistrerReglagesArrierePlan(reglages) {
    const propres = imposerReglagesArrierePlan(reglages);
    modifier({ arrierePlan: propres });
    return propres;
  }

  /** Place du panneau des sorts en jeu ({ x, y } en part de l'écran), ou null pour sa place par défaut. */
  function positionSorts() {
    return normaliserPositionSorts(lire().positionSorts);
  }

  function enregistrerPositionSorts(position) {
    const propre = normaliserPositionSorts(position);
    modifier({ positionSorts: propre || undefined });
    return propre;
  }

  /** A-t-on déjà expliqué que l'appli tourne toujours quand la fenêtre est cachée ? (une seule fois) */
  function dejaPrevenuReduction() {
    return lire().prevenuReduction === true;
  }

  function noterPrevenuReduction() {
    modifier({ prevenuReduction: true });
  }

  /** Identifiant de la dernière page de runes créée par l'appli (runes.js : remplacée la fois suivante), ou null. */
  function pageRunes() {
    const id = lire().pageRunes;
    return Number.isInteger(id) ? id : null;
  }

  function enregistrerPageRunes(id) {
    if (Number.isInteger(id)) modifier({ pageRunes: id });
  }

  /** Réglages du mode Deadlock (deadlock.js) : niveau des stats, héros repérés sur l'écran. */
  function reglagesDeadlock() {
    return normaliserReglagesDeadlock(lire().deadlock);
  }

  function enregistrerReglagesDeadlock(reglages) {
    const propres = normaliserReglagesDeadlock(reglages);
    modifier({ deadlock: propres });
    return propres;
  }

  /** L'assistant de première ouverture a-t-il déjà été vu (fini ou passé) ? */
  function assistantVu() {
    return lire().assistantVu === true;
  }

  function noterAssistantVu() {
    if (!assistantVu()) modifier({ assistantVu: true });
  }

  return {
    lire,
    modifier,
    reglagesAcceptation,
    enregistrerReglagesAcceptation,
    reglagesSelection,
    enregistrerReglagesSelection,
    reglagesChallenge,
    enregistrerReglagesChallenge,
    reglagesBuild,
    enregistrerReglagesBuild,
    reglagesArrierePlan,
    enregistrerReglagesArrierePlan,
    reglagesDeadlock,
    enregistrerReglagesDeadlock,
    dejaPrevenuReduction,
    noterPrevenuReduction,
    assistantVu,
    pageRunes,
    enregistrerPageRunes,
    noterAssistantVu,
    positionSorts,
    enregistrerPositionSorts,
    nettoyerAnciensReglages,
    dossierJeu,
    enregistrerDossierJeu,
    enregistrerDernierCompte,
    dernierCompte,
    ongletActif,
    enregistrerOngletActif,
  };
}

module.exports = { creerStockage, ErreurStockage, DOSSIER_JEU_PAR_DEFAUT, dossierJeuParDefaut };
