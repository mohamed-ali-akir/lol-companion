/*
 * Fonctionnement en arrière-plan : réglages et décisions (fonctions pures, testées)
 * ------------------------------------------------------------------------------
 * main.js s'occupe de la partie Electron (icône dans la zone de notification, fenêtre, démarrage
 * avec Windows) ; ici, on décide seulement QUOI faire, sans toucher à Electron :
 *  - fermer la fenêtre : la cacher (l'appli continue de surveiller le client) ou quitter ;
 *  - lancement au démarrage de Windows : quoi passer à app.setLoginItemSettings ;
 *  - démarrage "réduit" : l'appli a-t-elle été lancée avec --reduit ?
 *  - League détecté : ouvrir la fenêtre, ou notification « LoL Companion est prêt » (quand, et quel texte) ;
 *  - le menu de l'icône (Ouvrir, Acceptation auto, Quitter) ;
 *  - sur Mac, le menu de l'appli en haut de l'écran (sans lui, pas de Cmd+C / Cmd+V / Cmd+Q).
 */

const ARGUMENT_REDUIT = "--reduit";
// « LoL Companion.exe --quitter » : demande à l'appli déjà ouverte de se fermer PROPREMENT (comme « Quitter » dans le
// menu de l'icône), au lieu de la tuer : une mise à jour téléchargée s'installe alors à la fermeture (17/10/2026 :
// une fermeture forcée avait fait perdre une mise à jour prête).
const ARGUMENT_QUITTER = "--quitter";

const REGLAGES_ARRIERE_PLAN_PAR_DEFAUT = {
  fermerReduit: true, // la croix cache la fenêtre au lieu de quitter (activé par défaut)
  lancerAuDemarrage: false, // lancer l'appli au démarrage de Windows
  demarrerReduit: false, // au démarrage de Windows : sans ouvrir la fenêtre
  prevenirClientDetecte: true, // notification « LoL Companion est prêt » quand League est détecté (fenêtre cachée)
  ouvrirAvecLeague: false, // ouvrir la fenêtre quand League se lance (fenêtre cachée ; désactivé par défaut)
  majAuto: true, // chercher les mises à jour de l'appli sur GitHub (mise-a-jour.js ; activé par défaut, décidé le 11/10/2026)
};

// Ces réglages n'apparaissent plus dans l'appli (décidé le 17/10/2026) : l'appli se lance toujours avec Windows,
// réduite dans la zone de notification ; la croix la cache ; « LoL Companion est prêt » quand League est détecté.
// stockage.js les impose (même un ancien choix enregistré est ignoré). Seule la mise à jour automatique se règle.
const REGLAGES_ARRIERE_PLAN_IMPOSES = {
  fermerReduit: true,
  lancerAuDemarrage: true,
  demarrerReduit: true,
  prevenirClientDetecte: true,
  ouvrirAvecLeague: false,
};

/** Réglages enregistrés, avec les valeurs imposées par-dessus (seul majAuto vient de ton choix). */
function imposerReglagesArrierePlan(r) {
  return { ...normaliserReglagesArrierePlan(r), ...REGLAGES_ARRIERE_PLAN_IMPOSES };
}

/** Réglages toujours valides : une valeur absente ou abîmée prend la valeur par défaut. */
function normaliserReglagesArrierePlan(r) {
  const s = r && typeof r === "object" ? r : {};
  const d = REGLAGES_ARRIERE_PLAN_PAR_DEFAUT;
  const booleen = (valeur, defaut) => (typeof valeur === "boolean" ? valeur : defaut);
  const lancerAuDemarrage = booleen(s.lancerAuDemarrage, d.lancerAuDemarrage);
  return {
    fermerReduit: booleen(s.fermerReduit, d.fermerReduit),
    lancerAuDemarrage,
    // "Démarrer réduit" n'a de sens que si l'appli se lance avec Windows.
    demarrerReduit: lancerAuDemarrage && booleen(s.demarrerReduit, d.demarrerReduit),
    prevenirClientDetecte: booleen(s.prevenirClientDetecte, d.prevenirClientDetecte),
    ouvrirAvecLeague: booleen(s.ouvrirAvecLeague, d.ouvrirAvecLeague),
    majAuto: booleen(s.majAuto, d.majAuto),
  };
}

/**
 * League vient d'être détecté : que faire ? "ouvrir" la fenêtre (option cochée), "notifier"
 * (« LoL Companion est prêt »), ou null. Rien si la fenêtre est déjà visible ou si c'est déjà fait
 * pour ce lancement de League.
 */
function actionClientDetecte({ reglages, fenetreVisible, dejaPrevenu }) {
  const r = normaliserReglagesArrierePlan(reglages);
  if (fenetreVisible || dejaPrevenu) return null;
  if (r.ouvrirAvecLeague) return "ouvrir";
  return r.prevenirClientDetecte ? "notifier" : null;
}

/** Texte de la notification : ce qui est actif (acceptation, pick/ban, build), ou une phrase simple. */
function texteClientDetecte({ acceptation = false, pick = false, ban = false, build = false } = {}) {
  const actifs = [];
  if (acceptation) actifs.push("acceptation auto");
  if (pick && ban) actifs.push("pick et ban auto");
  else if (pick) actifs.push("pick auto");
  else if (ban) actifs.push("ban auto");
  if (build) actifs.push("build auto");
  if (actifs.length === 0) return "League est détecté : l'appli suit ton compte en arrière-plan.";
  const liste = actifs.length === 1 ? actifs[0] : `${actifs.slice(0, -1).join(", ")} et ${actifs.at(-1)}`;
  return `League est détecté. Actif : ${liste}.`;
}

/**
 * Que faire quand on clique sur la croix de la fenêtre ?
 *  - "quitter" si tu as choisi "Quitter" (menu de l'icône), si le réglage est désactivé,
 *    ou si l'icône n'a pas pu être créée (sinon plus aucun moyen de rouvrir l'appli) ;
 *  - "cacher" sinon.
 */
function actionFermeture(reglages, { quitteEnCours = false, iconeDisponible = true } = {}) {
  if (quitteEnCours || !iconeDisponible) return "quitter";
  return normaliserReglagesArrierePlan(reglages).fermerReduit ? "cacher" : "quitter";
}

/**
 * Paramètres pour app.setLoginItemSettings (démarrage de Windows).
 *  - appli installée : on lance l'exécutable de l'appli ;
 *  - pendant le développement (npm start) : l'exécutable est electron.exe, il faut lui donner
 *    le dossier du projet en premier argument.
 * "--reduit" est ajouté si l'option "démarrer réduit" est cochée.
 */
function parametresDemarrageWindows(reglages, { executable, dossierAppli, emballee }) {
  const r = normaliserReglagesArrierePlan(reglages);
  const args = [];
  if (!emballee && dossierAppli) args.push(dossierAppli);
  if (r.demarrerReduit) args.push(ARGUMENT_REDUIT);
  return { openAtLogin: r.lancerAuDemarrage, path: executable, args };
}

/** Lancée avec --quitter (voir ARGUMENT_QUITTER) ? */
function estDemandeQuitter(argv) {
  return Array.isArray(argv) && argv.includes(ARGUMENT_QUITTER);
}

/** L'appli a-t-elle été lancée réduite (par le démarrage de Windows) ? */
function estDemarrageReduit(argv) {
  return Array.isArray(argv) && argv.includes(ARGUMENT_REDUIT);
}

const DEMARRAGE_RECENT_S = 3 * 60; // Mac allumé depuis moins de 3 min : lancement à l'ouverture de session

/**
 * Mac : l'appli a-t-elle été lancée réduite à l'ouverture de session ? Sur Mac, le système ne passe PAS les
 * arguments (--reduit) aux applis lancées à l'ouverture de session : on regarde donc le réglage, plus
 *  - ouvertAuDemarrage : app.getLoginItemSettings().wasOpenedAtLogin (pas toujours fourni sur les macOS récents) ;
 *  - ou uptimeS : depuis combien de secondes le Mac est allumé (os.uptime()).
 * En cas de doute : false (la fenêtre s'ouvre normalement, on ne perd jamais l'appli).
 */
function estDemarrageReduitMac({ reglages, ouvertAuDemarrage = false, uptimeS = Infinity }) {
  const r = normaliserReglagesArrierePlan(reglages);
  if (!r.lancerAuDemarrage || !r.demarrerReduit) return false;
  return ouvertAuDemarrage === true || (Number.isFinite(uptimeS) && uptimeS >= 0 && uptimeS < DEMARRAGE_RECENT_S);
}

/** Faut-il expliquer (une seule fois) que l'appli tourne toujours après avoir caché la fenêtre ? */
function doitPrevenirReduction({ action, dejaPrevenu }) {
  return action === "cacher" && !dejaPrevenu;
}

/**
 * Modèle du menu de l'icône. main.js y branche les actions (clic) par "id".
 * La case "Acceptation auto" reflète le réglage actuel.
 */
function modeleMenuIcone({ acceptationActive }) {
  return [
    { id: "ouvrir", label: "Ouvrir LoL Companion" },
    { type: "separator" },
    { id: "acceptation", label: "Acceptation auto des parties", type: "checkbox", checked: Boolean(acceptationActive) },
    { type: "separator" },
    { id: "quitter", label: "Quitter" },
  ];
}

/**
 * Menu de l'appli en haut de l'écran, SUR MAC SEULEMENT (Windows n'en a pas besoin : pas de barre de menu).
 * Sur Mac, ce sont ces menus qui font marcher les raccourcis : sans menu « Édition », Cmd+C, Cmd+V, Cmd+X, Cmd+A
 * et Cmd+Z ne font rien dans les champs de texte ; sans menu de l'appli, pas de Cmd+Q ni de Cmd+H.
 * Chaque ligne a un « role » d'Electron : il fait l'action et ajoute le raccourci habituel tout seul.
 */
function modeleMenuMac(nomAppli = "LoL Companion") {
  return [
    {
      label: nomAppli,
      submenu: [
        { role: "about", label: `À propos de ${nomAppli}` },
        { type: "separator" },
        { role: "hide", label: `Masquer ${nomAppli}` },
        { role: "hideOthers", label: "Masquer les autres" },
        { role: "unhide", label: "Tout afficher" },
        { type: "separator" },
        { role: "quit", label: `Quitter ${nomAppli}` },
      ],
    },
    {
      label: "Édition",
      submenu: [
        { role: "undo", label: "Annuler" },
        { role: "redo", label: "Rétablir" },
        { type: "separator" },
        { role: "cut", label: "Couper" },
        { role: "copy", label: "Copier" },
        { role: "paste", label: "Coller" },
        { role: "selectAll", label: "Tout sélectionner" },
      ],
    },
    {
      label: "Fenêtre",
      submenu: [
        { role: "minimize", label: "Réduire" },
        { role: "close", label: "Fermer" },
      ],
    },
  ];
}

/**
 * Nom du dossier des réglages et des données (%APPDATA%\<nom> sous Windows, ~/Library/Application Support/<nom> sur Mac).
 * Electron le déduit du « name » de package.json, qui s'appelait « lol-level-calculator » jusqu'à la 1.5.3. Le name
 * est devenu « lol-companion » (audit, 29/11/2026) : main.js fixe ce dossier pour que les installations existantes
 * gardent leurs réglages, leurs parties et leur progression (et que la protection « une seule copie » reste la même).
 * Ne JAMAIS le changer sans migrer les fichiers.
 */
const DOSSIER_DONNEES = "lol-level-calculator";

/**
 * Identifiant de l'appli pour Windows (AppUserModelId) : nom et icône dans les notifications. Il doit être le même que
 * « build.appId » de package.json, que l'installateur donne au raccourci. On ne peut pas le lire là-bas pendant que
 * l'appli tourne : electron-builder retire « build » du package.json qu'il met dans l'appli installée. Un test
 * (test/arriere-plan.test.js) vérifie que les deux restent identiques.
 */
const ID_APPLI_WINDOWS = "com.lolcalculator.app";

/**
 * Dossier des données à imposer à Electron, ou null s'il ne faut rien changer.
 * actuel = app.getPath("userData"), appData = app.getPath("appData"), nomAppli = app.getName().
 * On ne remplace que le dossier PAR DÉFAUT d'Electron (appData + nom de l'appli) : un dossier déjà choisi ailleurs
 * (outils/essai-complet.js prend un dossier temporaire) est respecté. joindre = path.join (modifiable pour les tests).
 */
function dossierDonneesImpose({ actuel, appData, nomAppli, joindre }) {
  if (actuel !== joindre(appData, nomAppli)) return null;
  const voulu = joindre(appData, DOSSIER_DONNEES);
  return voulu === actuel ? null : voulu;
}

module.exports = {
  DOSSIER_DONNEES,
  ID_APPLI_WINDOWS,
  dossierDonneesImpose,
  ARGUMENT_REDUIT,
  ARGUMENT_QUITTER,
  estDemandeQuitter,
  REGLAGES_ARRIERE_PLAN_PAR_DEFAUT,
  normaliserReglagesArrierePlan,
  imposerReglagesArrierePlan,
  REGLAGES_ARRIERE_PLAN_IMPOSES,
  actionFermeture,
  parametresDemarrageWindows,
  estDemarrageReduit,
  estDemarrageReduitMac,
  doitPrevenirReduction,
  actionClientDetecte,
  texteClientDetecte,
  modeleMenuIcone,
  modeleMenuMac,
};
